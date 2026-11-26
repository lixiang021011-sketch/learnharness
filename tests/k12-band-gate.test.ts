import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-band-gate-"));
process.env.LH_DATA_DIR = TMP_DATA;
const { k12Store } = await import("../src/store/k12.ts");
const { updateK12SkillBandFromModel } = await import("../src/server/k12.ts");

after(() => fs.rmSync(TMP_DATA, { recursive: true, force: true }));

describe("K12 persisted band gate", () => {
	it("promotes across three distinct independent contexts", async () => {
		await k12Store.enable("246810");
		const profile = k12Store.createProfile({ nickname: "小禾", grade: 5, language: "zh", efl: true });
		const add = (contextKey: string) => updateK12SkillBandFromModel(profile.id, {
			skill: "reading",
			grade: 4,
			basis: contextKey,
			evidence: "independent",
			contextKey,
		});
		assert.equal(add("G4T1U01:reading:a").status, "insufficient");
		assert.equal(add("G4T1U02:reading:b").status, "provisional");
		assert.equal(add("G4T2U01:reading:c").status, "confirmed");
		const saved = k12Store.getProfile(profile.id)?.skills.reading;
		assert.equal(saved?.grade, 4);
		assert.equal(saved?.status, "confirmed");
		assert.equal(saved?.independentEvidence, 3);
	});
});
