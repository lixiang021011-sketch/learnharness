import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-session-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { chatStore } = await import("../src/store/chats.ts");
const { k12Store } = await import("../src/store/k12.ts");
const { finishK12Lesson, k12SameLearnerHistory } = await import("../src/server/k12.ts");

describe("K12 session snapshots", () => {
	it("persists the same grade/language/EFL configuration on teaching and practice sessions", () => {
		const snapshot = {
			profileId: "learner_local_only",
			grade: 6 as const,
			language: "zh" as const,
			efl: true,
			taskKind: "teach" as const,
			goal: "使用现在进行时描述图片中的动作",
		};
		const teaching = chatStore.createChat("现在进行时", undefined, snapshot);
		const practice = chatStore.createChat("现在进行时练习", "practice", { ...snapshot, taskKind: "practice" });

		assert.deepEqual(chatStore.getChat(teaching.id)?.k12, snapshot);
		assert.deepEqual(chatStore.getChat(practice.id)?.k12, { ...snapshot, taskKind: "practice" });
		assert.equal(chatStore.getChat(practice.id)?.kind, "practice");

		const summaries = chatStore.listChats();
		assert.deepEqual(summaries.find((chat) => chat.id === teaching.id)?.k12, snapshot);
		assert.deepEqual(summaries.find((chat) => chat.id === practice.id)?.k12, { ...snapshot, taskKind: "practice" });
	});

	it("leaves adult sessions unchanged", () => {
		const adult = chatStore.createChat("Adult lesson");
		assert.equal(chatStore.getChat(adult.id)?.k12, undefined);
	});

	it("stores one final report with the exact unit ids actually used", () => {
		const chat = chatStore.createChat("English", undefined, {
			profileId: "learner_local_only",
			grade: 5,
			language: "zh",
			efl: true,
			taskKind: "teach",
			goal: "automatically choose English work",
			skillBands: {
				vocabulary: 3,
				grammar: 5,
				reading: 4,
				writing: null,
				listening: null,
			},
		});
		chatStore.saveMessages(chat.id, [{
			...fauxAssistantMessage([fauxText("今天练习了 G5T2U04 Last Weekend，并补充 G4T1U02 Teachers。")]),
			id: "lesson-summary",
		}]);
		finishK12Lesson(chat.id, "child");
		const summary = chatStore.getChat(chat.id)?.k12Lesson;
		assert.equal(summary?.stopReason, "child");
		assert.deepEqual(summary?.units, ["G5T2U04", "G4T1U02"]);
		assert.match(summary?.finalResponse ?? "", /Last Weekend/);
		assert.equal(summary?.skillBands.grammar, 5);
		assert.ok(summary?.assessments);
	});

	it("derives exact unit ids from frozen placement-item text when the tutor omits the id", () => {
		const chat = chatStore.createChat("English", undefined, {
			profileId: "learner_local_only",
			grade: 4,
			language: "zh",
			efl: true,
			taskKind: "teach",
			goal: "automatically choose English work",
			skillBands: { vocabulary: null, grammar: null, reading: null, writing: null, listening: null },
		});
		chatStore.saveMessages(chat.id, [{
			...fauxAssistantMessage([fauxText("Choose the correct sentence. He likes drawing. He like drawing.")]),
			id: "placement-question",
		}]);
		finishK12Lesson(chat.id, "child");
		assert.deepEqual(chatStore.getChat(chat.id)?.k12Lesson?.units, ["G4T1U01"]);
	});

	it("provides a bounded prior-task transcript only for the same learner", async () => {
		await k12Store.enable("246810");
		const profile = k12Store.createProfile({ nickname: "小禾", grade: 5, language: "zh", efl: false });
		const snapshot = {
			profileId: profile.id,
			grade: 5 as const,
			language: "zh" as const,
			efl: false,
			taskKind: "teach" as const,
			goal: "比较同分母分数",
		};
		const prior = chatStore.createChat("同分母分数", undefined, snapshot);
		chatStore.saveMessages(prior.id, [{
			...fauxAssistantMessage([fauxText("小禾独立比较了 3/8 和 5/8；异分母仍需检查。")]),
			id: "prior-assistant",
		}]);
		const other = chatStore.createChat("另一学习者", undefined, { ...snapshot, profileId: "learner_other" });
		chatStore.saveMessages(other.id, [{
			...fauxAssistantMessage([fauxText("不应出现在本学习者的历史中。")]),
			id: "other-assistant",
		}]);
		const current = chatStore.createChat("异分母分数", undefined, snapshot);

		const history = k12SameLearnerHistory(snapshot.profileId, current.id) ?? "";
		assert.match(history, /同分母分数/);
		assert.match(history, /独立比较了 3\/8 和 5\/8/);
		assert.match(history, /not mastery evidence/i);
		assert.doesNotMatch(history, /小禾/);
		assert.doesNotMatch(history, /另一学习者|不应出现/);
	});
});
