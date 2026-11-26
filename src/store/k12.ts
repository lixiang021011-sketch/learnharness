import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { K12_FILE } from "../../config.ts";
import {
	K12_SKILLS,
	emptyK12SkillBands,
	parseK12ProfileInput,
	type K12ProfileInput,
	type K12Skill,
	type K12SkillBand,
} from "../core/k12.ts";
import { writeFileAtomicSync } from "./atomic-write.ts";

export { K12_FILE };

const CURRENT_K12_VERSION = 2;
const TOKEN_TTL_MS = 30 * 60_000;
const CHILD_TOKEN_TTL_MS = 4 * 60 * 60_000;

export interface K12Profile extends K12ProfileInput {
	id: string;
	createdAt: string;
	updatedAt: string;
	skills: Record<(typeof K12_SKILLS)[number], K12SkillBand | null>;
}

interface K12Record {
	version: number;
	enabled: boolean;
	pin?: { salt: string; hash: string };
	authSecret?: string;
	profile?: K12Profile;
}

function emptyRecord(): K12Record {
	return { version: CURRENT_K12_VERSION, enabled: false };
}

function parseSkillBand(raw: unknown): K12SkillBand | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const value = raw as Partial<K12SkillBand>;
	if (
		typeof value.grade !== "number" ||
		!Number.isInteger(value.grade) ||
		value.grade < 1 ||
		value.grade > 9 ||
		typeof value.basis !== "string" ||
		typeof value.updatedAt !== "string" ||
		(value.source !== "model" && value.source !== "parent" && value.source !== "placement")
	) return null;
	return {
		grade: value.grade as K12SkillBand["grade"],
		basis: value.basis,
		updatedAt: value.updatedAt,
		source: value.source,
		status: value.status === "provisional" || value.status === "confirmed" || value.status === "mixed" || value.status === "insufficient"
			? value.status
			: value.source === "parent" ? "confirmed" : "insufficient",
		independentEvidence: typeof value.independentEvidence === "number" && Number.isInteger(value.independentEvidence) && value.independentEvidence >= 0
			? value.independentEvidence
			: 0,
		contexts: Array.isArray(value.contexts) && value.contexts.every((context) => typeof context === "string")
			? value.contexts
			: [],
		supportedEvidence: typeof value.supportedEvidence === "number" && Number.isInteger(value.supportedEvidence) && value.supportedEvidence >= 0
			? value.supportedEvidence
			: 0,
		difficultyEvidence: typeof value.difficultyEvidence === "number" && Number.isInteger(value.difficultyEvidence) && value.difficultyEvidence >= 0
			? value.difficultyEvidence
			: 0,
	};
}

function parseStoredProfile(raw: unknown): K12Profile | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const value = raw as Partial<K12Profile>;
	if (
		typeof value.id !== "string" ||
		!/^learner_[A-Za-z0-9_-]+$/.test(value.id) ||
		typeof value.createdAt !== "string" ||
		typeof value.updatedAt !== "string"
	) return null;
	const profile = parseK12ProfileInput(value);
	if (!profile.ok) return null;
	const skills = emptyK12SkillBands();
	if (value.skills && typeof value.skills === "object" && !Array.isArray(value.skills)) {
		for (const skill of K12_SKILLS) {
			skills[skill] = parseSkillBand((value.skills as Record<string, unknown>)[skill]);
		}
	}
	return {
		id: value.id,
		...profile.profile,
		createdAt: value.createdAt,
		updatedAt: value.updatedAt,
		skills,
	};
}

function readRecord(): K12Record {
	try {
		const parsed = JSON.parse(fs.readFileSync(K12_FILE, "utf8")) as Partial<K12Record> & { profiles?: unknown };
		if (parsed.version !== 1 && parsed.version !== CURRENT_K12_VERSION) return emptyRecord();
		const profile = parsed.version === 1
			? (Array.isArray(parsed.profiles)
				? parsed.profiles.map(parseStoredProfile).find((value): value is K12Profile => value !== null)
				: undefined)
			: parseStoredProfile(parsed.profile) ?? undefined;
		return {
			version: CURRENT_K12_VERSION,
			enabled: parsed.enabled === true,
			...(parsed.pin && typeof parsed.pin.salt === "string" && typeof parsed.pin.hash === "string" ? { pin: parsed.pin } : {}),
			...(typeof parsed.authSecret === "string" ? { authSecret: parsed.authSecret } : {}),
			...(profile ? { profile } : {}),
		};
	} catch {
		return emptyRecord();
	}
}

function writeRecord(record: K12Record): void {
	fs.mkdirSync(path.dirname(K12_FILE), { recursive: true });
	writeFileAtomicSync(K12_FILE, JSON.stringify(record, null, "\t"), { mode: 0o600, allowInPlaceFallback: true });
}

function digestPin(pin: string, salt: Buffer): Buffer {
	return scryptSync(pin, salt, 32);
}

function sign(secret: string, payload: string): string {
	return createHmac("sha256", secret).update(payload).digest("base64url");
}

async function unlock(pin: string): Promise<string | null> {
	const record = readRecord();
	if (!record.enabled || !record.pin || !record.authSecret || !/^\d{6,12}$/.test(pin)) return null;
	const expected = Buffer.from(record.pin.hash, "base64url");
	const actual = digestPin(pin, Buffer.from(record.pin.salt, "base64url"));
	if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
	const payload = Buffer.from(JSON.stringify({ exp: Date.now() + TOKEN_TTL_MS }), "utf8").toString("base64url");
	return `${payload}.${sign(record.authSecret, payload)}`;
}

function verifyAdultToken(token: string, now = Date.now()): boolean {
	if (!token) return false;
	const record = readRecord();
	if (!record.enabled || !record.authSecret) return false;
	const [payload, signature, extra] = token.split(".");
	if (!payload || !signature || extra !== undefined) return false;
	const expected = Buffer.from(sign(record.authSecret, payload));
	const actual = Buffer.from(signature);
	if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
	try {
		const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: unknown };
		return typeof body.exp === "number" && body.exp > now;
	} catch {
		return false;
	}
}

function createChildToken(chatId: string): string {
	const record = requireEnabled();
	if (!record.authSecret) throw new Error("K12 authentication is not configured");
	const payload = Buffer.from(JSON.stringify({ kind: "child", chatId, exp: Date.now() + CHILD_TOKEN_TTL_MS }), "utf8").toString("base64url");
	return `${payload}.${sign(record.authSecret, payload)}`;
}

function verifyChildToken(token: string, chatId: string, now = Date.now()): boolean {
	if (!token) return false;
	const record = readRecord();
	if (!record.enabled || !record.authSecret) return false;
	const [payload, signature, extra] = token.split(".");
	if (!payload || !signature || extra !== undefined) return false;
	const expected = Buffer.from(sign(record.authSecret, payload));
	const actual = Buffer.from(signature);
	if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
	try {
		const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
			kind?: unknown;
			chatId?: unknown;
			exp?: unknown;
		};
		return body.kind === "child" && body.chatId === chatId && typeof body.exp === "number" && body.exp > now;
	} catch {
		return false;
	}
}

function requireEnabled(): K12Record {
	const record = readRecord();
	if (!record.enabled) throw new Error("K12 mode is not enabled");
	return record;
}

export const k12Store = {
	async enable(pin: string): Promise<void> {
		if (!/^\d{6,12}$/.test(pin)) throw new Error("PIN must contain 6 to 12 digits");
		const existing = readRecord();
		const salt = randomBytes(16);
		writeRecord({
			...existing,
			version: CURRENT_K12_VERSION,
			enabled: true,
			pin: { salt: salt.toString("base64url"), hash: digestPin(pin, salt).toString("base64url") },
			authSecret: existing.authSecret ?? randomBytes(32).toString("base64url"),
		});
	},
	unlock,
	verifyAdultToken,
	createChildToken,
	verifyChildToken,
	status(): { enabled: boolean; profileCount: number } {
		const record = readRecord();
		return { enabled: record.enabled, profileCount: record.profile ? 1 : 0 };
	},
	listProfiles(): K12Profile[] {
		const profile = readRecord().profile;
		return profile ? [profile] : [];
	},
	getProfile(id?: string): K12Profile | null {
		const profile = readRecord().profile ?? null;
		return !id || profile?.id === id ? profile : null;
	},
	createProfile(raw: unknown): K12Profile {
		const record = requireEnabled();
		if (record.profile) throw new Error("Only one K12 learner profile is allowed");
		const parsed = parseK12ProfileInput(raw);
		if (!parsed.ok) throw new Error(parsed.error);
		const now = new Date().toISOString();
		const profile: K12Profile = {
			id: `learner_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`,
			...parsed.profile,
			createdAt: now,
			updatedAt: now,
			skills: emptyK12SkillBands(),
		};
		writeRecord({ ...record, profile });
		return profile;
	},
	updateProfile(id: string, raw: unknown): K12Profile {
		const record = requireEnabled();
		const parsed = parseK12ProfileInput(raw);
		if (!parsed.ok) throw new Error(parsed.error);
		const current = record.profile;
		if (!current) throw new Error("Profile not found");
		if (current.id !== id) throw new Error("Profile not found");
		const updated: K12Profile = { ...current, ...parsed.profile, updatedAt: new Date().toISOString() };
		writeRecord({ ...record, profile: updated });
		return updated;
	},
	updateSkillBand(skill: K12Skill, band: K12SkillBand | null, profileId?: string): K12Profile {
		const record = requireEnabled();
		if (!record.profile) throw new Error("Profile not found");
		if (profileId && record.profile.id !== profileId) throw new Error("Profile not found");
		const updated: K12Profile = {
			...record.profile,
			skills: { ...record.profile.skills, [skill]: band },
			updatedAt: band?.updatedAt ?? new Date().toISOString(),
		};
		writeRecord({ ...record, profile: updated });
		return updated;
	},
	deleteProfile(id: string): boolean {
		const record = requireEnabled();
		if (!record.profile || record.profile.id !== id) return false;
		const { profile: _profile, ...withoutProfile } = record;
		writeRecord(withoutProfile);
		return true;
	},
};
