import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it } from "node:test";

import { isK12ChildPath, isK12StandalonePath } from "../components/k12/child-shell.ts";
import { K12Portal } from "../components/k12/k12-portal.tsx";

describe("K12 adult portal", () => {
	it("shows the Chinese first-run PIN setup instead of adult controls", () => {
		const html = renderToStaticMarkup(<K12Portal initialStatus={{ enabled: false, unlocked: false, profileCount: 0 }} />);
		assert.match(html, /K12 教学/);
		assert.match(html, /设置成人 PIN/);
		assert.doesNotMatch(html, /开始学习/);
	});

	it("shows a PIN gate when K12 is configured but locked", () => {
		const html = renderToStaticMarkup(<K12Portal initialStatus={{ enabled: true, unlocked: false, profileCount: 1 }} />);
		assert.match(html, /成人 PIN 解锁/);
		assert.doesNotMatch(html, /学习者档案/);
	});

	it("shows profile and task controls only for an unlocked adult session", () => {
		const html = renderToStaticMarkup(<K12Portal
			initialStatus={{ enabled: true, unlocked: true, profileCount: 1 }}
			initialProfiles={[{
				id: "learner_1",
				nickname: "小禾",
				grade: 6,
				language: "zh",
				efl: true,
				createdAt: "2026-11-25T00:00:00.000Z",
				updatedAt: "2026-11-25T00:00:00.000Z",
			}]}
		/>);
		assert.match(html, /学习者档案/);
		assert.match(html, /小禾/);
		assert.match(html, /六年级/);
		assert.match(html, /开始今天的课程/);
		assert.match(html, /今天想学什么/);
		assert.match(html, /可以留空/);
		assert.doesNotMatch(html, /新增学习者/);
		for (const skill of ["词汇", "语法", "阅读", "写作", "听力"]) assert.match(html, new RegExp(skill));
	});

	it("shows the material-library blocker before an adult tries to create a task", () => {
		const html = renderToStaticMarkup(<K12Portal
			initialStatus={{ enabled: true, unlocked: true, profileCount: 1 }}
			initialProfiles={[{
				id: "learner_1",
				nickname: "小禾",
				grade: 6,
				language: "zh",
				efl: true,
				createdAt: "2026-11-25T00:00:00.000Z",
				updatedAt: "2026-11-25T00:00:00.000Z",
			}]}
			materialProblem="K12 requires restricted File access with at least one approved material folder."
		/>);
		assert.match(html, /材料库尚未就绪/);
		assert.match(html, /Agent → File access/);
		assert.match(html, /开始今天的课程/);
		assert.match(html, /disabled/);
	});
});

describe("K12 child shell", () => {
	it("isolates only the dedicated K12 session path", () => {
		assert.equal(isK12ChildPath("/k12/session/chat_123"), true);
		assert.equal(isK12ChildPath("/k12"), false);
		assert.equal(isK12ChildPath("/chat/chat_123"), false);
		assert.equal(isK12ChildPath("/"), false);
	});

	it("uses the standalone shell for the locked adult portal too", () => {
		assert.equal(isK12StandalonePath("/k12"), true);
		assert.equal(isK12StandalonePath("/k12/session/chat_123"), true);
		assert.equal(isK12StandalonePath("/chat/chat_123"), false);
		assert.equal(isK12StandalonePath("/"), false);
	});
});
