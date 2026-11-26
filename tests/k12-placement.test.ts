import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { K12_SKILLS } from "../src/core/k12.ts";
import { k12PlacementInstruction, loadK12PlacementBank } from "../src/server/k12-placement.ts";

describe("K12 English placement bank", () => {
	it("covers every grade and strand with frozen original items", () => {
		const bank = loadK12PlacementBank();
		assert.equal(bank.items.length, 45);
		assert.equal(new Set(bank.items.map((item) => item.id)).size, 45);
		for (const skill of K12_SKILLS) {
			for (let grade = 1; grade <= 9; grade++) {
				assert.ok(bank.items.some((item) => item.skill === skill && item.grade === grade), `${skill} G${grade}`);
			}
		}
		assert.ok(bank.items.every((item) => item.sourceRefs.length > 0));
		assert.ok(bank.items.every((item) => item.answerKey.trim().length > 0));
	});

	it("exposes frozen items to the tutor without allowing runtime answer changes", () => {
		const instruction = k12PlacementInstruction();
		assert.match(instruction, /P-V1/);
		assert.match(instruction, /P-L9/);
		assert.match(instruction, /do not invent/i);
		assert.match(instruction, /answer keys are frozen/i);
	});
});
