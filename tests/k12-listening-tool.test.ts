import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createK12ListeningTool } from "../src/agent/tools/k12-listening.ts";

describe("K12 listening source tool", () => {
	it("records a researched real source with a precise locator", async () => {
		const saved: unknown[] = [];
		const tool = createK12ListeningTool((value) => {
			saved.push(value);
			return { ...value, verifiedAt: "2026-11-26T00:00:00.000Z" };
		});
		const result = await tool.execute!("call-1", {
			grade: 5,
			unitId: "G5T2U05",
			title: "Trip listening",
			publisher: "Example Publisher",
			sourceType: "licensed",
			sourceUrl: "https://media.example.invalid/trip.mp3#t=42",
			position: "track 3, exercise 2, 00:42",
			evidence: "Verified from publisher page",
		});
		assert.equal(saved.length, 1);
		assert.match(JSON.stringify(result), /Example Publisher/);
	});

	it("rejects synthetic or source-less media", async () => {
		const tool = createK12ListeningTool(() => {
			throw new Error("must not save");
		});
		await assert.rejects(() => tool.execute!("call-2", {
			grade: 5,
			unitId: "G5T2U05",
			title: "",
			publisher: "",
			sourceType: "licensed",
			sourceUrl: "file:///synthetic.wav",
			position: "",
			evidence: "",
		} as never), /sourceUrl|title|publisher/i);
	});
});
