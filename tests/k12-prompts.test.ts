import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { composeInstructions } from "../src/agent/teacher-agent.ts";
import { composeSideChatInstructions } from "../src/agent/side-chat.ts";

function k12(role: "prober" | "teacher" | "practice", efl = false) {
	return composeInstructions(role, {}, {
		mode: "k12",
		efl,
		context: "Grade 6. Teaching language: Chinese. Adult-approved task goal: 现在进行时。",
	});
}

describe("K12 prompt composition", () => {
	it("keeps adult composition unchanged when no K12 options are present", () => {
		const sourceLoader = (kind: "prober" | "teacher") => {
			const fragments = (relative: string) => fs.readdirSync(relative)
				.filter((name) => /^\d+-[\w.-]+\.md$/.test(name))
				.sort()
				.map((name) => fs.readFileSync(path.join(relative, name), "utf8").trim())
				.filter(Boolean);
			return [
				fs.readFileSync("src/agent/system-prompt.md", "utf8").trim(),
				...fragments(`src/agent/prompts/${kind}`),
				...fragments("src/agent/prompts/shared"),
			].join("\n\n---\n\n");
		};
		assert.equal(composeInstructions("teacher"), sourceLoader("teacher"));
		assert.equal(composeInstructions("prober"), sourceLoader("prober"));
	});

	it("composes a K12 teacher without the conflicting adult-generation doctrine", () => {
		const prompt = k12("teacher");
		assert.match(prompt, /instructional action/i);
		assert.match(prompt, /supported success/i);
		assert.match(prompt, /plan_init/);
		assert.match(prompt, /Grade 6/);
		assert.doesNotMatch(prompt, /The payoff of structure is the click/);
		assert.doesNotMatch(prompt, /Ask him to confirm the plan before teaching begins/);
	});

	it("composes a K12 prober that stops probing and hands off promptly", () => {
		const prompt = k12("prober");
		assert.match(prompt, /probe_done/);
		assert.match(prompt, /Stop when/i);
		assert.match(prompt, /supported success/i);
		assert.doesNotMatch(prompt, /list_sessions/);
	});

	it("gives practice its own K12 base and preserves problem/conclude contracts", () => {
		const prompt = k12("practice");
		assert.match(prompt, /own K12 practice doctrine/);
		assert.match(prompt, /problem/);
		assert.match(prompt, /conclude/);
		assert.doesNotMatch(prompt, /85% success/);
	});

	it("adds the same EFL evidence rules to every K12 role only when enabled", () => {
		for (const role of ["prober", "teacher", "practice"] as const) {
			assert.doesNotMatch(k12(role, false), /listening and speaking remain unobserved/i);
			assert.match(k12(role, true), /listening and speaking remain unobserved/i);
		}
	});

	it("uses a child side-question prompt that preserves the learning goal", () => {
		const prompt = composeSideChatInstructions({}, {
			mode: "k12",
			efl: true,
			context: "Grade 5. Teaching language: Chinese. Adult-approved task goal: 阅读短文。",
		});
		assert.match(prompt, /trusted adult/i);
		assert.match(prompt, /Adult-approved task goal/);
		assert.match(prompt, /listening and speaking remain unobserved/i);
		assert.doesNotMatch(prompt, /Start by understanding what the learner is trying to accomplish/);
	});
});
