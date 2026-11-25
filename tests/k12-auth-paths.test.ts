import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { k12AdultOnlyApiPath, k12AdultOnlyPagePath } from "../src/server/k12-auth.ts";

describe("K12 adult-only API paths", () => {
	it("protects adult configuration and global learning-data surfaces", () => {
		for (const path of [
			"/api/chats",
			"/api/settings",
			"/api/settings/agent",
			"/api/keys",
			"/api/models",
			"/api/graph",
			"/api/graph/sources",
			"/api/activity",
		]) {
			assert.equal(k12AdultOnlyApiPath(path), true, path);
		}
	});

	it("leaves the active child lesson surfaces to their chat-bound guards", () => {
		for (const path of [
			"/api/chat",
			"/api/chats/chat_one",
			"/api/chats/chat_one/stream",
			"/api/jobs",
			"/api/events",
			"/api/plugins",
			"/api/activity/abort",
		]) {
			assert.equal(k12AdultOnlyApiPath(path), false, path);
		}
	});

	it("protects the adult application pages while leaving K12 routes alone", () => {
		for (const path of ["/", "/chat/new", "/chat/chat_one", "/settings", "/plugins/demo/view"]) {
			assert.equal(k12AdultOnlyPagePath(path), true, path);
		}
		for (const path of ["/k12", "/k12/session/chat_one", "/_next/static/app.js", "/fonts/font.ttf"]) {
			assert.equal(k12AdultOnlyPagePath(path), false, path);
		}
	});
});
