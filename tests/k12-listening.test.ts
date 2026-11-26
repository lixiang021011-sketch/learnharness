import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadK12ListeningManifest } from "../src/server/k12-listening.ts";

describe("K12 listening manifest", () => {
	it("provides an exact approved locator and backup for every grade", () => {
		const manifest = loadK12ListeningManifest();
		assert.equal(manifest.clips.length, 9);
		for (let grade = 1; grade <= 9; grade++) {
			const clip = manifest.clips.find((entry) => entry.grade === grade);
			assert.ok(clip, `grade ${grade}`);
			assert.match(clip.primaryUrl, /^\/k12\/listening\/grade-[1-9]\.wav#t=0$/);
			assert.match(clip.backupUrl, /^\/k12\/listening\/text\/grade-[1-9]$/);
			assert.ok(clip.script.trim().length > 0);
		}
	});
});
