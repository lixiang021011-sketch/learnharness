import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { createGraphStore } from "../src/store/graph.ts";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-graph-"));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const node = (id: string) => ({
	id,
	name: id,
	statement: `Statement ${id}`,
	aliases: [],
	createdAt: "2026-11-26T00:00:00.000Z",
	provenance: [{ chatId: "chat_k12", messageId: "message_1" }],
});

describe("K12 graph isolation", () => {
	it("keeps K12 nodes and coverage out of the adult graph", () => {
		const adult = createGraphStore(path.join(ROOT, "adult"));
		const k12 = createGraphStore(path.join(ROOT, "k12"));
		adult.appendNode(node("adult-node"));
		k12.appendNode(node("k12-node"));
		k12.appendCoverage({
			chatId: "chat_k12",
			fp: "fingerprint",
			tokens: 10,
			foldedAt: "2026-11-26T00:00:00.000Z",
		});

		assert.deepEqual(adult.readNodes().map((item) => item.id), ["adult-node"]);
		assert.deepEqual(k12.readNodes().map((item) => item.id), ["k12-node"]);
		assert.equal(adult.readCoverage().length, 0);
		assert.equal(k12.readCoverage().length, 1);
	});
});
