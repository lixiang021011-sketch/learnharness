import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../../config.ts";
import type { K12Grade } from "../core/k12.ts";

export interface K12ListeningClip {
	grade: K12Grade;
	unitId: string;
	primaryUrl: string;
	backupUrl: string;
	script: string;
}

export interface K12ListeningManifest {
	version: number;
	basis: string;
	clips: K12ListeningClip[];
}

const FILE = path.join(/* turbopackIgnore: true */ ROOT, "content", "k12", "english-1-9", "listening", "manifest.json");

export function loadK12ListeningManifest(): K12ListeningManifest {
	const raw = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ FILE, "utf8")) as unknown;
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid K12 listening manifest");
	const value = raw as { version?: unknown; basis?: unknown; clips?: unknown };
	if (value.version !== 1 || typeof value.basis !== "string" || !Array.isArray(value.clips)) {
		throw new Error("Invalid K12 listening manifest header");
	}
	const clips = value.clips.map((entry): K12ListeningClip => {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid K12 listening clip");
		const clip = entry as Record<string, unknown>;
		if (
			typeof clip.grade !== "number" || !Number.isInteger(clip.grade) || clip.grade < 1 || clip.grade > 9 ||
			typeof clip.unitId !== "string" ||
			typeof clip.primaryUrl !== "string" ||
			typeof clip.backupUrl !== "string" ||
			typeof clip.script !== "string"
		) throw new Error("Invalid K12 listening clip");
		return {
			grade: clip.grade as K12Grade,
			unitId: clip.unitId,
			primaryUrl: clip.primaryUrl,
			backupUrl: clip.backupUrl,
			script: clip.script,
		};
	});
	return { version: 1, basis: value.basis, clips };
}

export function k12ListeningInstruction(): string {
	const manifest = loadK12ListeningManifest();
	return [
		"## Approved English listening resources",
		"Use only the exact primary URL below for the matching listening item. If it cannot play, use the backup text URL. Never search for or substitute an open-web audio link during a child lesson.",
		JSON.stringify(manifest),
	].join("\n\n");
}
