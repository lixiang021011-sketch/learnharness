import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	k12ContextInstruction,
	k12ResearchBriefProblem,
	k12ExecutionPolicy,
	K12_START_PROMPT,
	K12_LESSON_LIMIT_MS,
	k12EndPrompt,
	k12LessonExpired,
	k12AssessmentFromReport,
	applyK12BandEvidence,
	k12InitialPrompt,
	redactK12Identity,
	emptyK12SkillBands,
	parseK12ProfileInput,
	parseK12TaskInput,
} from "../src/core/k12.ts";

describe("K12 profile input", () => {
	it("starts all five English strands without a fabricated grade band", () => {
		assert.deepEqual(Object.keys(emptyK12SkillBands()), [
			"vocabulary",
			"grammar",
			"reading",
			"writing",
			"listening",
		]);
		for (const band of Object.values(emptyK12SkillBands())) assert.equal(band, null);
	});

	it("normalizes a valid local profile without changing its teaching settings", () => {
		const parsed = parseK12ProfileInput({
			nickname: "  小禾  ",
			grade: 3,
			language: "zh",
			efl: false,
		});

		assert.deepEqual(parsed, {
			ok: true,
			profile: {
				nickname: "小禾",
				grade: 3,
				language: "zh",
				efl: false,
			},
		});
	});

	it("rejects grades outside the nine-year compulsory-education range", () => {
		for (const grade of [0, 10, 1.5, "3"]) {
			const parsed = parseK12ProfileInput({
				nickname: "学习者",
				grade,
				language: "zh",
				efl: false,
			});
			assert.equal(parsed.ok, false, `grade ${String(grade)} must be rejected`);
		}
	});

	it("rejects an unsupported teaching language and a non-boolean EFL flag", () => {
		assert.equal(parseK12ProfileInput({
			nickname: "Learner",
			grade: 8,
			language: "fr",
			efl: false,
		}).ok, false);
		assert.equal(parseK12ProfileInput({
			nickname: "Learner",
			grade: 8,
			language: "en",
			efl: "true",
		}).ok, false);
	});
});

describe("K12 task context", () => {
	it("exposes the five strand bands without parent evidence or identity", () => {
		const context = k12ContextInstruction({
			grade: 5,
			language: "zh",
			efl: true,
			taskKind: "teach",
			goal: "自动选择英语内容",
			skillBands: {
				vocabulary: 3,
				grammar: 5,
				reading: 6,
				writing: null,
				listening: null,
			},
		});
		assert.match(context, /vocabulary: Grade 3/);
		assert.match(context, /grammar: Grade 5/);
		assert.match(context, /reading: Grade 6/);
		assert.match(context, /writing: unassessed/);
		assert.match(context, /listening: unassessed/);
		assert.doesNotMatch(context, /家长手动纠正|basis/i);
	});

	it("opens only an empty lesson and preserves later transcripts", () => {
		assert.equal(k12InitialPrompt(0), K12_START_PROMPT);
		assert.equal(k12InitialPrompt(2), undefined);
	});

	it("expires a K12 lesson at exactly thirty minutes", () => {
		const now = Date.parse("2026-11-26T12:00:00.000Z");
		assert.equal(k12LessonExpired(new Date(now - K12_LESSON_LIMIT_MS).toISOString(), now), true);
		assert.equal(k12LessonExpired(new Date(now - K12_LESSON_LIMIT_MS + 1).toISOString(), now), false);
	});

	it("asks for one final report and no further question when ending", () => {
		const child = k12EndPrompt("child");
		const timed = k12EndPrompt("time-limit");
		assert.match(child, /child stopped/i);
		assert.match(timed, /30-minute limit/i);
		for (const prompt of [child, timed]) {
			assert.match(prompt, /exact unit ids/i);
			assert.match(prompt, /Do not ask another question/i);
		}
	});

	it("turns a narrative lesson report into five structured strand assessments", () => {
		const assessment = k12AssessmentFromReport(`
| 英语分项 | 观察到的表现 | 支持程度与证据边界 |
|---|---|---|
| **词汇** | 能选出 drawing；能选出 he。 | 均在刚讲解后完成，属于有支持的词义辨认；未检查脱离选项的独立回忆或拼写。 |
| **语法** | 对起始题选择“我不知道”；随后能选出 She likes drawing. | 后两次成功有近期示范支持，尚不能独立使用。 |
| **阅读** | 独立读懂 Ben likes drawing. Amy likes reading. | 只能视为熟悉短句的独立提取。 |
| **写作** | 本次没有书写任务。 | 未观察。 |
| **听力** | 未开展音频任务。 | 未观察。 |
`);
		assert.equal(assessment.vocabulary.status, "supported");
		assert.equal(assessment.grammar.status, "mixed");
		assert.equal(assessment.reading.status, "independent");
		assert.equal(assessment.writing.status, "unobserved");
		assert.equal(assessment.listening.status, "unobserved");
		assert.match(assessment.grammar.note, /示范支持/);
	});

	it("keeps the saved teaching configuration but omits profile identity from model text", () => {
		const task = parseK12TaskInput({
			title: "  现在进行时  ",
			goal: "  用现在进行时描述图片中的动作  ",
			kind: "teach",
		});
		assert.deepEqual(task, {
			ok: true,
			task: {
				title: "现在进行时",
				goal: "用现在进行时描述图片中的动作",
				kind: "teach",
			},
		});
		if (!task.ok) return;

		const context = k12ContextInstruction({
			grade: 6,
			language: "zh",
			efl: true,
			taskKind: task.task.kind,
			goal: task.task.goal,
		});
		assert.match(context, /Grade 6/);
		assert.match(context, /Chinese/);
		assert.match(context, /beginner EFL/);
		assert.match(context, /用现在进行时描述图片中的动作/);
		assert.doesNotMatch(context, /profile_|小禾|nickname/i);
	});

	it("rejects unknown task kinds and empty goals", () => {
		assert.equal(parseK12TaskInput({ title: "Task", goal: "", kind: "teach" }).ok, false);
		assert.equal(parseK12TaskInput({ title: "Task", goal: "Learn", kind: "curriculum" }).ok, false);
	});
});

describe("K12 research privacy guard", () => {
	it("blocks a brief containing a configured local identifier", () => {
		assert.match(
			k12ResearchBriefProblem("请研究小禾在学习现在进行时时常见错误", ["小禾"]) ?? "",
			/local profile information/i,
		);
	});

	it("allows a subject-only research brief", () => {
		assert.equal(
			k12ResearchBriefProblem("Research common errors in beginner present continuous questions", ["小禾"]),
			null,
		);
	});

	it("redacts configured local identity from model-facing task text", () => {
		assert.equal(
			redactK12Identity("请为小禾 learner_secret 准备现在进行时任务", ["小禾", "learner_secret"]),
			"请为[local label removed] [local label removed] 准备现在进行时任务",
		);
	});
});

describe("K12 execution policy", () => {
	it("forces research on while isolating graph evidence and extraction", () => {
		const policy = k12ExecutionPolicy({
			profileId: "learner_local_only",
			grade: 7,
			language: "en",
			efl: true,
			taskKind: "practice",
			goal: "Use the present perfect in a short exchange",
		}, { research: false, visual: false });

		assert.ok(policy);
		assert.equal(policy.toolToggles.research, true);
		assert.equal(policy.toolToggles.visual, false);
		assert.equal(policy.allowGraphTools, true);
		assert.equal(policy.allowExtraction, true);
		assert.equal(policy.promptProfile.mode, "k12");
		assert.match(policy.promptProfile.context, /Grade 7/);
		assert.match(policy.promptProfile.context, /English/);
		assert.doesNotMatch(policy.promptProfile.context, /learner_local_only/);
	});

	it("returns null for an adult session", () => {
		assert.equal(k12ExecutionPolicy(undefined, {}), null);
	});
});

describe("K12 band evidence gate", () => {
	it("requires two independent contexts for a provisional band and three for confirmation", () => {
		let band = applyK12BandEvidence(null, {
			grade: 4,
			evidence: "independent",
			contextKey: "G4T1U01:reading:a",
			basis: "First independent item",
			updatedAt: "2026-11-26T00:00:00.000Z",
		});
		assert.equal(band.status, "insufficient");
		assert.equal(band.independentEvidence, 1);

		band = applyK12BandEvidence(band, {
			grade: 4,
			evidence: "independent",
			contextKey: "G4T1U02:reading:b",
			basis: "Second independent item",
			updatedAt: "2026-11-26T00:01:00.000Z",
		});
		assert.equal(band.status, "provisional");
		assert.equal(band.independentEvidence, 2);

		band = applyK12BandEvidence(band, {
			grade: 4,
			evidence: "independent",
			contextKey: "G4T2U01:reading:c",
			basis: "Third independent item",
			updatedAt: "2026-11-26T00:02:00.000Z",
		});
		assert.equal(band.status, "confirmed");
		assert.equal(band.independentEvidence, 3);
		assert.deepEqual(band.contexts, ["G4T1U01:reading:a", "G4T1U02:reading:b", "G4T2U01:reading:c"]);
	});

	it("does not count the same context twice or promote supported success", () => {
		let band = applyK12BandEvidence(null, {
			grade: 5,
			evidence: "independent",
			contextKey: "G5T1U01:grammar:a",
			basis: "Independent",
			updatedAt: "2026-11-26T00:00:00.000Z",
		});
		band = applyK12BandEvidence(band, {
			grade: 5,
			evidence: "independent",
			contextKey: "G5T1U01:grammar:a",
			basis: "Repeat",
			updatedAt: "2026-11-26T00:01:00.000Z",
		});
		assert.equal(band.independentEvidence, 1);
		band = applyK12BandEvidence(band, {
			grade: 5,
			evidence: "supported",
			contextKey: "G5T1U02:grammar:b",
			basis: "Worked after a model",
			updatedAt: "2026-11-26T00:02:00.000Z",
		});
		assert.equal(band.independentEvidence, 1);
		assert.equal(band.status, "insufficient");
	});
});
