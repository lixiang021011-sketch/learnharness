import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-store-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { K12_FILE, k12Store } = await import("../src/store/k12.ts");

after(() => {
	fs.rmSync(TMP_DATA, { recursive: true, force: true });
});

beforeEach(() => {
	fs.rmSync(K12_FILE, { force: true });
});

describe("K12 adult PIN", () => {
	it("stores a verifiable PIN hash and rejects the wrong PIN", async () => {
		await k12Store.enable("246810");
		const raw = fs.readFileSync(K12_FILE, "utf8");
		assert.equal(raw.includes("246810"), false);

		assert.equal(typeof await k12Store.unlock("246810"), "string");
		assert.equal(await k12Store.unlock("000000"), null);
	});

	it("issues bounded adult tokens and rejects tampering", async () => {
		await k12Store.enable("246810");
		const token = await k12Store.unlock("246810");
		assert.ok(token);
		assert.equal(k12Store.verifyAdultToken(token), true);
		assert.equal(k12Store.verifyAdultToken(`${token}x`), false);
		assert.equal(k12Store.verifyAdultToken(token, Date.now() + 31 * 60_000), false);
	});

	it("binds a child token to exactly one task", async () => {
		await k12Store.enable("246810");
		const token = k12Store.createChildToken("chat_one");
		assert.equal(k12Store.verifyChildToken(token, "chat_one"), true);
		assert.equal(k12Store.verifyChildToken(token, "chat_two"), false);
		assert.equal(k12Store.verifyChildToken(`${token}x`, "chat_one"), false);
	});
});

describe("K12 local profiles", () => {
	it("migrates the first valid v1 profile into the single v2 learner", async () => {
		fs.writeFileSync(K12_FILE, JSON.stringify({
			version: 1,
			enabled: true,
			profiles: [
				{
					id: "learner_first",
					nickname: "小禾",
					grade: 5,
					language: "zh",
					efl: true,
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
				},
				{
					id: "learner_second",
					nickname: "小树",
					grade: 7,
					language: "zh",
					efl: false,
					createdAt: "2026-01-02T00:00:00.000Z",
					updatedAt: "2026-01-02T00:00:00.000Z",
				},
			],
		}));

		const profile = k12Store.getProfile();
		assert.equal(profile?.nickname, "小禾");
		assert.deepEqual(profile?.skills, {
			vocabulary: null,
			grammar: null,
			reading: null,
			writing: null,
			listening: null,
		});
		assert.deepEqual(k12Store.listProfiles().map((item) => item.nickname), ["小禾"]);
	});

	it("creates, updates, lists and deletes profiles without exposing model identity", async () => {
		await k12Store.enable("246810");
		const created = k12Store.createProfile({
			nickname: " 小禾 ",
			grade: 4,
			language: "zh",
			efl: false,
		});
		assert.match(created.id, /^learner_[A-Za-z0-9_-]+$/);

		const updated = k12Store.updateProfile(created.id, {
			nickname: "小禾",
			grade: 5,
			language: "en",
			efl: true,
		});
		assert.equal(updated.grade, 5);
		assert.equal(updated.language, "en");
		assert.deepEqual(k12Store.listProfiles().map(({ nickname, grade }) => ({ nickname, grade })), [
			{ nickname: "小禾", grade: 5 },
		]);

		assert.equal(k12Store.deleteProfile(created.id), true);
		assert.deepEqual(k12Store.listProfiles(), []);
	});

	it("refuses to create a second learner", async () => {
		await k12Store.enable("246810");
		k12Store.createProfile({
			nickname: "小禾",
			grade: 4,
			language: "zh",
			efl: false,
		});
		assert.throws(() => k12Store.createProfile({
			nickname: "小树",
			grade: 2,
			language: "zh",
			efl: false,
		}), /one K12 learner profile/i);
	});
});
