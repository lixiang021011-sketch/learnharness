import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { parseHTML } from "linkedom";
import type { Root } from "react-dom/client";

const dom = parseHTML("<!doctype html><html><body><div id='root'></div></body></html>");
Object.assign(globalThis, {
	window: dom.window,
	self: dom.window,
	document: dom.document,
	HTMLElement: dom.window.HTMLElement,
	Element: dom.window.Element,
	Node: dom.window.Node,
	IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(dom.window.navigator, "clipboard", {
	configurable: true,
	value: { writeText: async () => {} },
});

const { createRoot } = await import("react-dom/client");
const { MessageResponse } = await import("../components/ai-elements/message.tsx");
let root: Root | undefined;

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	document.body.innerHTML = "<div id='root'></div>";
});

async function renderLink(href: string) {
	root = createRoot(document.querySelector("#root")!);
	await act(async () => root!.render(
		<MessageResponse mode="static">{`[播放录音](${href})`}</MessageResponse>,
	));
}

test("same-origin K12 audio links navigate directly without mounting a modal under the paragraph", async () => {
	await renderLink("/k12/listening/verified-source#t=0");
	const link = document.querySelector<HTMLAnchorElement>("a")!;
	assert.equal(link.getAttribute("href"), "/k12/listening/verified-source#t=0");
	const click = new dom.window.Event("click", { bubbles: true, cancelable: true });
	await act(async () => link.dispatchEvent(click));
	assert.equal(click.defaultPrevented, false);
	assert.equal(document.querySelector("[data-streamdown='link-safety-modal']"), null);
	assert.equal(document.querySelector("p div"), null);
});

test("external links open a portal-hosted confirmation outside the paragraph", async () => {
	await renderLink("https://example.invalid/lesson");
	const link = document.querySelector<HTMLAnchorElement>("a")!;
	const click = new dom.window.Event("click", { bubbles: true, cancelable: true });
	await act(async () => link.dispatchEvent(click));
	const modal = document.querySelector("[data-testid='markdown-link-safety']");
	assert.ok(modal);
	assert.equal(modal.closest("p"), null);
	assert.equal(modal.parentElement, document.body);
	assert.equal(click.defaultPrevented, true);
});
