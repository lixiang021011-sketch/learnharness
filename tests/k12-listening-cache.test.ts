import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-listening-cache-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { K12_LISTENING_CACHE_FILE } = await import("../config.ts");
const {
	k12ListeningInstruction,
	listK12ListeningResources,
	recordK12ListeningResource,
} = await import("../src/server/k12-listening.ts");

beforeEach(() => fs.rmSync(K12_LISTENING_CACHE_FILE, { force: true }));
after(() => fs.rmSync(TMP_DATA, { recursive: true, force: true }));

describe("K12 listening resource cache", () => {
	it("mandates real source research and explicitly forbids synthetic audio", () => {
		const instruction = k12ListeningInstruction();
		assert.match(instruction, /search the web/i);
		assert.match(instruction, /official or authorized/i);
		assert.match(instruction, /never use synthetic TTS/i);
	});

	it("caches the verified source, grade, unit, and exact playback locator", () => {
		const saved = recordK12ListeningResource({
			grade: 5,
			unitId: "G5T2U05",
			title: "Have a Great Trip listening",
			publisher: "Example Education Publisher",
			sourceType: "licensed",
			sourceUrl: "https://media.example.invalid/grade-5/trip.mp3#t=42",
			position: "track 3, exercise 2, 00:42",
			evidence: "Search result verified: official publisher page links to this recording.",
		});
		assert.equal(saved.grade, 5);
		assert.equal(saved.unitId, "G5T2U05");
		assert.match(saved.sourceUrl, /#t=42$/);
		assert.equal(listK12ListeningResources().length, 1);
		const instruction = k12ListeningInstruction();
		assert.match(instruction, /Example Education Publisher/);
		assert.match(instruction, /#t=42/);
		assert.match(instruction, /G5T2U05/);
	});

	it("rejects non-web or source-less audio", () => {
		assert.throws(() => recordK12ListeningResource({
			grade: 5,
			unitId: "G5T2U05",
			title: "Bad",
			publisher: "",
			sourceType: "licensed",
			sourceUrl: "file:///synthetic.wav",
			position: "0:00",
			evidence: "",
		}), /https URL|publisher|evidence/i);
	});
});
