import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createK12BandTool } from "../src/agent/tools/k12-band.ts";
import { applyK12BandEvidence } from "../src/core/k12.ts";

describe("K12 model band updates", () => {
	it("accepts one validated strand band and reports the saved position", async () => {
		const updates: unknown[] = [];
		const tool = createK12BandTool((value) => {
			updates.push(value);
			return applyK12BandEvidence(null, { ...value, updatedAt: "2026-11-26T00:00:00.000Z" });
		});
		const result = await tool.execute!("call-1", {
			skill: "grammar",
			grade: 5,
			basis: "Used past tense independently in two new examples.",
			evidence: "independent",
			contextKey: "G5T2U04:grammar:new-example",
		});
		assert.deepEqual(updates, [{
			skill: "grammar",
			grade: 5,
			basis: "Used past tense independently in two new examples.",
			evidence: "independent",
			contextKey: "G5T2U04:grammar:new-example",
		}]);
		assert.match(JSON.stringify(result), /grammar: Grade 5/);
	});

	it("rejects unsupported skills and out-of-range grades before persistence", async () => {
		let calls = 0;
		const tool = createK12BandTool(() => {
			calls++;
			throw new Error("must not persist invalid input");
		});
		await assert.rejects(
			() => tool.execute!("call-2", { skill: "speaking", grade: 5, basis: "test" } as never),
			/skill must be one of/i,
		);
		await assert.rejects(
			() => tool.execute!("call-3", { skill: "reading", grade: 10, basis: "test" } as never),
			/grade must be an integer from 1 to 9/i,
		);
		assert.equal(calls, 0);
	});
});
