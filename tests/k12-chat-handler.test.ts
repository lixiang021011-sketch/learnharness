import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai";

const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-chat-"));
process.env.LH_DATA_DIR = path.join(SCRATCH, "data");
process.env.LH_AUTH_FILE = path.join(SCRATCH, "auth.json");
process.env.OPENROUTER_API_KEY = "test-key-presence-gate";
fs.writeFileSync(process.env.LH_AUTH_FILE, "{}");

const { createTeacherAgent } = await import("../src/agent/teacher-agent.ts");
type AgentBuildOptions = import("../src/agent/teacher-agent.ts").AgentBuildOptions;
const { handleChatRequest, runningTurn } = await import("../src/server/index.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { writeSettings } = await import("../src/store/settings.ts");
const { k12Store } = await import("../src/store/k12.ts");

after(() => {
	fs.rmSync(SCRATCH, { recursive: true, force: true });
});

describe("K12 chat-handler policy", () => {
	it("builds a K12 prompt with forced research and only the isolated K12 graph", async () => {
		const chat = chatStore.createChat("现在进行时", undefined, {
			profileId: "learner_secret",
			grade: 6,
			language: "zh",
			efl: true,
			taskKind: "teach",
			goal: "描述图片中的动作",
		});
		await k12Store.enable("246810");
		const childCookie = `lh_k12_child=${k12Store.createChildToken(chat.id)}`;
		chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
		writeSettings({
			version: 1,
			agent: { tools: { research: false, visual: false } },
			graph: { enabled: true },
		});

		let captured: (AgentBuildOptions & { teaching: boolean }) | undefined;
		const faux = createFauxCore({});
		faux.setResponses([() => fauxAssistantMessage([fauxText("好，我们先看一个图片。")])]);
		const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
		const denied = await handleChatRequest(new Request("http://test/api/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "开始" } }),
		}));
		assert.equal(denied.status, 401);
		const request = new Request("http://test/api/chat", {
			method: "POST",
			headers: { "content-type": "application/json", cookie: childCookie },
			body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "开始" } }),
		});
		const response = await handleChatRequest(request, (options) => {
			captured = options;
			return createTeacherAgent(undefined, { ...options, engine });
		});
		assert.equal(response.status, 200);
		const handle = runningTurn(chat.id);
		if (handle) await new Response(handle.subscribe()).text();

		assert.equal(captured?.promptProfile?.mode, "k12");
		assert.equal(captured?.promptProfile?.efl, true);
		assert.match(captured?.promptProfile?.context ?? "", /Grade 6/);
		assert.doesNotMatch(captured?.promptProfile?.context ?? "", /learner_secret/);
		assert.equal(captured?.toolToggles?.research, true);
		assert.equal(captured?.toolToggles?.visual, false);
		assert.equal(typeof captured?.k12BandUpdate, "function");
		assert.equal(chatStore.getChat(chat.id)?.extractions, undefined);
	});
});
