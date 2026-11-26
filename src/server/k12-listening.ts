import fs from "node:fs";
import path from "node:path";
import { K12_LISTENING_CACHE_FILE } from "../../config.ts";
import type { K12Grade } from "../core/k12.ts";
import { writeFileAtomicSync } from "../store/atomic-write.ts";

export type K12ListeningSourceType = "official" | "institution" | "licensed";

export interface K12ListeningResource {
	grade: K12Grade;
	unitId: string;
	title: string;
	publisher: string;
	sourceType: K12ListeningSourceType;
	sourceUrl: string;
	position: string;
	evidence: string;
	verifiedAt: string;
}

interface K12ListeningCache {
	version: 1;
	resources: K12ListeningResource[];
}

function requiredText(value: unknown, field: string, max = 500): string {
	if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
		throw new Error(`${field} must be a non-empty string of at most ${max} characters`);
	}
	return value.trim();
}

function readCache(): K12ListeningCache {
	try {
		const parsed = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ K12_LISTENING_CACHE_FILE, "utf8")) as Partial<K12ListeningCache>;
		if (parsed.version !== 1 || !Array.isArray(parsed.resources)) return { version: 1, resources: [] };
		return {
			version: 1,
			resources: parsed.resources.filter((resource): resource is K12ListeningResource =>
				!!resource &&
				typeof resource.grade === "number" &&
				resource.grade >= 1 &&
				resource.grade <= 9 &&
				typeof resource.unitId === "string" &&
				typeof resource.title === "string" &&
				typeof resource.publisher === "string" &&
				(resource.sourceType === "official" || resource.sourceType === "institution" || resource.sourceType === "licensed") &&
				typeof resource.sourceUrl === "string" &&
				typeof resource.position === "string" &&
				typeof resource.evidence === "string" &&
				typeof resource.verifiedAt === "string"
			),
		};
	} catch {
		return { version: 1, resources: [] };
	}
}

function writeCache(cache: K12ListeningCache): void {
	fs.mkdirSync(path.dirname(K12_LISTENING_CACHE_FILE), { recursive: true });
	writeFileAtomicSync(K12_LISTENING_CACHE_FILE, JSON.stringify(cache, null, "\t"), { allowInPlaceFallback: true });
}

export function listK12ListeningResources(): K12ListeningResource[] {
	return readCache().resources;
}

export function recordK12ListeningResource(raw: unknown): K12ListeningResource {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("listening resource must be an object");
	const value = raw as Record<string, unknown>;
	if (typeof value.grade !== "number" || !Number.isInteger(value.grade) || value.grade < 1 || value.grade > 9) {
		throw new Error("grade must be an integer from 1 to 9");
	}
	const sourceUrl = requiredText(value.sourceUrl, "sourceUrl", 2000);
	if (!/^https:\/\//i.test(sourceUrl)) throw new Error("sourceUrl must be an https URL");
	if (value.sourceType !== "official" && value.sourceType !== "institution" && value.sourceType !== "licensed") {
		throw new Error("sourceType must be official, institution, or licensed");
	}
	const resource: K12ListeningResource = {
		grade: value.grade as K12Grade,
		unitId: requiredText(value.unitId, "unitId", 40),
		title: requiredText(value.title, "title", 200),
		publisher: requiredText(value.publisher, "publisher", 200),
		sourceType: value.sourceType,
		sourceUrl,
		position: requiredText(value.position, "position", 300),
		evidence: requiredText(value.evidence, "evidence", 1000),
		verifiedAt: new Date().toISOString(),
	};
	const resources = readCache().resources.filter((entry) => !(entry.grade === resource.grade && entry.unitId === resource.unitId));
	resources.push(resource);
	writeCache({ version: 1, resources: resources.slice(-500) });
	return resource;
}

export function k12ListeningInstruction(): string {
	const resources = listK12ListeningResources();
	return [
		"## Real English listening policy",
		"Search the web before assigning listening when no matching cached resource exists. Use only a real recording from an official or authorized publisher, educational institution, school, library, or licensed teaching source. Verify the title, publisher, grade, unit, and exact track/page/time locator. Cite the publisher and source URL to the learner. Record the verified result with `record_k12_listening_resource`. Never use synthetic TTS or an unverifiable anonymous upload. If a cached link fails, search again and replace it.",
		resources.length
			? `Approved cached listening resources:\n${JSON.stringify(resources)}`
			: "No approved cached listening resource exists yet. Research and verify one before assigning the listening activity.",
	].join("\n\n");
}
