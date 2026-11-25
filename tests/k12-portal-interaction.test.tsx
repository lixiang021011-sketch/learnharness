import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { parseHTML } from "linkedom";
import type { Root } from "react-dom/client";

const dom = parseHTML("<html><body></body></html>");
let focused: Element | undefined;
let scrollCalls = 0;
Object.assign(globalThis, {
	window: dom.window,
	self: dom.window,
	document: dom.document,
	Element: dom.window.Element,
	HTMLElement: dom.window.HTMLElement,
	IS_REACT_ACT_ENVIRONMENT: true,
});
dom.window.HTMLElement.prototype.focus = function () { focused = this; };
dom.window.HTMLElement.prototype.scrollIntoView = function () { scrollCalls++; };
Object.defineProperty(document, "activeElement", {
	configurable: true,
	get: () => focused ?? document.body,
});

const { createRoot } = await import("react-dom/client");
const { K12Portal } = await import("../components/k12/k12-portal.tsx");
const profile = {
	id: "learner_1",
	nickname: "小禾",
	grade: 6 as const,
	language: "zh" as const,
	efl: true,
	createdAt: "2026-11-25T00:00:00.000Z",
	updatedAt: "2026-11-25T00:00:00.000Z",
};
const originalFetch = globalThis.fetch;
let root: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
	await act(async () => root?.unmount());
	host?.remove();
	root = undefined;
	host = undefined;
	globalThis.fetch = originalFetch;
	focused = undefined;
	scrollCalls = 0;
});

test("the already-selected learner remains visibly selected and clicking it opens the editor", async () => {
	globalThis.fetch = async (input) => {
		if (input === "/api/k12/profiles") return Response.json({ profiles: [profile] });
		if (String(input).startsWith("/api/k12/tasks")) return Response.json({ tasks: [] });
		throw new Error(`Unexpected fixture request: ${String(input)}`);
	};

	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	await act(async () => {
		root!.render(<K12Portal
			initialStatus={{ enabled: true, unlocked: true, profileCount: 1 }}
			initialProfiles={[profile]}
		/>);
	});

	const learner = host.querySelector<HTMLButtonElement>('button[aria-current="true"]');
	assert.ok(learner);
	assert.match(learner.textContent ?? "", /已选择/);

	await act(async () => learner.click());

	assert.equal(focused, host.querySelector<HTMLInputElement>('input[value="小禾"]'));
	assert.ok(scrollCalls > 0);
	assert.match(host.textContent ?? "", /编辑档案/);
});
