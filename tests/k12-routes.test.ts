import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-k12-routes-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { GET: getStatus } = await import("../app/api/k12/status/route.ts");
const { POST: configure } = await import("../app/api/k12/configure/route.ts");
const { POST: unlock } = await import("../app/api/k12/unlock/route.ts");
const { POST: lock } = await import("../app/api/k12/lock/route.ts");
const { POST: endChildSession } = await import("../app/api/k12/session/end/route.ts");
const { GET: listProfiles, POST: createProfile } = await import("../app/api/k12/profiles/route.ts");
const { PUT: updateProfile, DELETE: deleteProfile } = await import("../app/api/k12/profiles/[id]/route.ts");
const { GET: listTasks, POST: createTask } = await import("../app/api/k12/tasks/route.ts");
const { PATCH: patchBand, DELETE: resetBand } = await import("../app/api/k12/bands/route.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { writeSettings: writeSettingsRecord } = await import("../src/store/settings.ts");
const { k12Store } = await import("../src/store/k12.ts");
const { GET: getChatRoute } = await import("../app/api/chats/[id]/route.ts");
const { GET: getStreamRoute } = await import("../app/api/chats/[id]/stream/route.ts");
const { GET: getJobsRoute } = await import("../app/api/jobs/route.ts");
const { POST: abortActivityRoute } = await import("../app/api/activity/abort/route.ts");
const { GET: listChatsRoute, POST: createAdultChatRoute } = await import("../app/api/chats/route.ts");

after(() => {
	fs.rmSync(TMP_DATA, { recursive: true, force: true });
});

function post(url: string, body: unknown, cookie?: string): Request {
	return new Request(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(cookie ? { cookie } : {}),
		},
		body: JSON.stringify(body),
	});
}

describe("K12 HTTP boundary", () => {
	it("configures the PIN and exposes status without authentication material", async () => {
		const before = await getStatus(new Request("http://test/api/k12/status"));
		assert.deepEqual(await before.json(), { enabled: false, unlocked: false, profileCount: 0 });

		const configured = await configure(post("http://test/api/k12/configure", { pin: "246810" }));
		assert.equal(configured.status, 200);
		const after = await getStatus(new Request("http://test/api/k12/status"));
		const body = await after.json() as Record<string, unknown>;
		assert.equal(body.enabled, true);
		assert.equal("pin" in body, false);
	});

	it("rejects profile management without an adult token", async () => {
		const response = await listProfiles(new Request("http://test/api/k12/profiles"));
		assert.equal(response.status, 401);
		assert.equal((await listChatsRoute()).status, 401);
		assert.equal((await createAdultChatRoute(post("http://test/api/chats", { title: "Adult session" }))).status, 401);
	});

	it("unlocks with the correct PIN and creates a profile with the returned cookie", async () => {
		const denied = await unlock(post("http://test/api/k12/unlock", { pin: "000000" }));
		assert.equal(denied.status, 401);

		const unlocked = await unlock(post("http://test/api/k12/unlock", { pin: "246810" }));
		assert.equal(unlocked.status, 200);
		const setCookie = unlocked.headers.get("set-cookie") ?? "";
		assert.match(setCookie, /HttpOnly/);
		const cookie = setCookie.split(";", 1)[0]!;
		assert.equal((await listChatsRoute(new Request("http://test/api/chats", { headers: { cookie } }))).status, 200);

		const created = await createProfile(post("http://test/api/k12/profiles", {
			nickname: " 小禾 ",
			grade: 5,
			language: "zh",
			efl: false,
		}, cookie));
		assert.equal(created.status, 201);
		const profile = await created.json() as { id?: string; nickname?: string };
		assert.match(profile.id ?? "", /^learner_/);
		assert.equal(profile.nickname, "小禾");

		const listed = await listProfiles(new Request("http://test/api/k12/profiles", {
			headers: { cookie },
		}));
		assert.equal(listed.status, 200);
		assert.equal(((await listed.json()) as { profiles: unknown[] }).profiles.length, 1);
	});
});

describe("K12 adult band correction", () => {
	it("requires adult authentication and corrects only one strand band", async () => {
		const denied = await patchBand(new Request("http://test/api/k12/bands", {
			method: "PATCH",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ skill: "reading", grade: 3, basis: "家长核对" }),
		}));
		assert.equal(denied.status, 401);

		const unlocked = await unlock(post("http://test/api/k12/unlock", { pin: "246810" }));
		const cookie = (unlocked.headers.get("set-cookie") ?? "").split(";", 1)[0]!;
		const patched = await patchBand(new Request("http://test/api/k12/bands", {
			method: "PATCH",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify({ skill: "reading", grade: 3, basis: "家长核对" }),
		}));
		assert.equal(patched.status, 200);
		const profile = (await patched.json() as {
			profile: { skills: { reading: { grade: number; source: string; basis: string }; grammar: unknown } };
		}).profile;
		assert.equal(profile.skills.reading.grade, 3);
		assert.equal(profile.skills.reading.source, "parent");
		assert.equal(profile.skills.reading.basis, "家长核对");
		assert.equal(profile.skills.grammar, null);

		const reset = await resetBand(new Request("http://test/api/k12/bands?skill=reading", {
			method: "DELETE",
			headers: { cookie },
		}));
		assert.equal(reset.status, 200);
		assert.equal((await reset.json() as { profile: { skills: { reading: unknown } } }).profile.skills.reading, null);
	});
});

describe("K12 task creation", () => {
	it("starts an autonomous English lesson from an optional preference", async () => {
		const materials = path.join(TMP_DATA, "autonomous-materials");
		fs.mkdirSync(materials, { recursive: true });
		writeSettingsRecord({
			version: 1,
			agent: { fileAccess: { restricted: true, folders: [materials] } },
		});
		const unlocked = await unlock(post("http://test/api/k12/unlock", { pin: "246810" }));
		const cookie = (unlocked.headers.get("set-cookie") ?? "").split(";", 1)[0]!;
		const listed = await listProfiles(new Request("http://test/api/k12/profiles", {
			headers: { cookie },
		}));
		const profile = (await listed.json() as { profiles: Array<{ id: string }> }).profiles[0];
		assert.ok(profile);
		const response = await createTask(post("http://test/api/k12/tasks", {
			profileId: profile.id,
			preference: "动物",
			kind: "teach",
		}, cookie));
		assert.equal(response.status, 201);
		const body = await response.json() as { id: string };
		const record = chatStore.getChat(body.id);
		assert.match(record?.k12?.goal ?? "", /动物/);
		assert.match(record?.k12?.goal ?? "", /偏好/);
	});

	it("requires the adult cookie and a restricted approved-material library", async () => {
		const unauthorized = await createTask(post("http://test/api/k12/tasks", {
			profileId: "learner_any",
			title: "Task",
			goal: "Learn one thing",
			kind: "teach",
		}));
		assert.equal(unauthorized.status, 401);

		const unlocked = await unlock(post("http://test/api/k12/unlock", { pin: "246810" }));
		const cookie = (unlocked.headers.get("set-cookie") ?? "").split(";", 1)[0]!;
		const listed = await listProfiles(new Request("http://test/api/k12/profiles", {
			headers: { cookie },
		}));
		const existing = (await listed.json() as { profiles: Array<{ id: string }> }).profiles[0];
		assert.ok(existing);
		const updated = await updateProfile(
			new Request(`http://test/api/k12/profiles/${existing.id}`, {
				method: "PUT",
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify({ nickname: "学习者", grade: 6, language: "zh", efl: true }),
			}),
			{ params: Promise.resolve({ id: existing.id }) },
		);
		assert.equal(updated.status, 200);
		const profile = { id: existing.id };

		writeSettingsRecord({
			version: 1,
			agent: { fileAccess: { restricted: false, folders: [path.join(TMP_DATA, "materials")] } },
		});
		const refused = await createTask(post("http://test/api/k12/tasks", {
			profileId: profile.id,
			title: "现在进行时",
			goal: "描述图片中的动作",
			kind: "teach",
		}, cookie));
		assert.equal(refused.status, 400);

		const materials = path.join(TMP_DATA, "materials");
		fs.mkdirSync(materials, { recursive: true });
		writeSettingsRecord({
			version: 1,
			agent: { fileAccess: { restricted: true, folders: [materials] } },
		});
		const made = await createTask(post("http://test/api/k12/tasks", {
			profileId: profile.id,
			title: "现在进行时",
			goal: "为学习者描述图片中的动作",
			kind: "teach",
		}, cookie));
		assert.equal(made.status, 201);
		assert.match(made.headers.get("set-cookie") ?? "", /Max-Age=0/);
		assert.match(made.headers.get("set-cookie") ?? "", /lh_k12_child=/);
		const task = await made.json() as { id: string; title: string };
		const record = chatStore.getChat(task.id);
		assert.equal(record?.title, "现在进行时");
		assert.deepEqual(record?.k12, {
			profileId: profile.id,
			grade: 6,
			language: "zh",
			efl: true,
			skillBands: {
				vocabulary: null,
				grammar: null,
				reading: null,
				writing: null,
				listening: null,
			},
			taskKind: "teach",
			goal: "为[local label removed]描述图片中的动作",
		});
		const childCookie = /(lh_k12_child=[^;,]+)/.exec(made.headers.get("set-cookie") ?? "")?.[1];
		assert.ok(childCookie);
		const denied = await getChatRoute(
			new Request(`http://test/api/chats/${task.id}`),
			{ params: Promise.resolve({ id: task.id }) },
		);
		assert.equal(denied.status, 401);
		const allowed = await getChatRoute(
			new Request(`http://test/api/chats/${task.id}`, { headers: { cookie: childCookie } }),
			{ params: Promise.resolve({ id: task.id }) },
		);
		assert.equal(allowed.status, 200);
		const ended = await endChildSession(new Request("http://test/api/k12/session/end", {
			method: "POST",
			headers: { "content-type": "application/json", cookie: childCookie },
			body: JSON.stringify({ chatId: task.id, stopReason: "child" }),
		}));
		assert.equal(ended.status, 200);
		assert.equal(chatStore.getChat(task.id)?.k12Lesson?.stopReason, "child");
		const taskHistory = await listTasks(new Request(
			`http://test/api/k12/tasks?profileId=${profile.id}`,
			{ headers: { cookie } },
		));
		assert.equal(taskHistory.status, 200);
		assert.equal(
			(await taskHistory.json() as { tasks: Array<{ id: string; k12Lesson?: { stopReason: string } }> })
				.tasks.find((entry) => entry.id === task.id)?.k12Lesson?.stopReason,
			"child",
		);
		const deniedStream = await getStreamRoute(
			new Request(`http://test/api/chats/${task.id}/stream`),
			{ params: Promise.resolve({ id: task.id }) },
		);
		assert.equal(deniedStream.status, 401);
		const allowedStream = await getStreamRoute(
			new Request(`http://test/api/chats/${task.id}/stream`, { headers: { cookie: childCookie } }),
			{ params: Promise.resolve({ id: task.id }) },
		);
		assert.equal(allowedStream.status, 200);
		const deniedJobs = await getJobsRoute(new Request(`http://test/api/jobs?chatId=${task.id}`));
		assert.equal(deniedJobs.status, 401);
		const allowedJobs = await getJobsRoute(new Request(`http://test/api/jobs?chatId=${task.id}`, { headers: { cookie: childCookie } }));
		assert.equal(allowedJobs.status, 200);
		const abortBody = JSON.stringify({ kind: "turn", id: task.id });
		const deniedAbort = await abortActivityRoute(new Request("http://test/api/activity/abort", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: abortBody,
		}));
		assert.equal(deniedAbort.status, 401);
		const allowedAbort = await abortActivityRoute(new Request("http://test/api/activity/abort", {
			method: "POST",
			headers: { "content-type": "application/json", cookie: childCookie },
			body: abortBody,
		}));
		assert.equal(allowedAbort.status, 409);
	});

	it("updates a profile without rewriting historical task snapshots", async () => {
		const unlocked = await unlock(post("http://test/api/k12/unlock", { pin: "246810" }));
		const cookie = (unlocked.headers.get("set-cookie") ?? "").split(";", 1)[0]!;
		const listed = await listProfiles(new Request("http://test/api/k12/profiles", { headers: { cookie } }));
		const profiles = (await listed.json() as { profiles: Array<{ id: string; nickname: string }> }).profiles;
		const profile = profiles.find((item) => item.nickname === "学习者");
		assert.ok(profile);
		const taskBefore = chatStore.listChats().find((chat) => chat.k12?.profileId === profile.id);
		assert.ok(taskBefore?.k12);

		const updated = await updateProfile(
			new Request(`http://test/api/k12/profiles/${profile.id}`, {
				method: "PUT",
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify({ nickname: "学习者", grade: 7, language: "en", efl: false }),
			}),
			{ params: Promise.resolve({ id: profile.id }) },
		);
		assert.equal(updated.status, 200);
		assert.equal(chatStore.getChat(taskBefore.id)?.k12?.grade, 6);
	});

	it("cascade-deletes profile tasks after explicit confirmation", async () => {
		const unlocked = await unlock(post("http://test/api/k12/unlock", { pin: "246810" }));
		const cookie = (unlocked.headers.get("set-cookie") ?? "").split(";", 1)[0]!;
		const profile = k12Store.listProfiles().find((item) => item.nickname === "学习者");
		assert.ok(profile);
		const tasks = chatStore.listChats().filter((chat) => chat.k12?.profileId === profile.id);
		assert.equal(tasks.length, 2);

		const response = await deleteProfile(
			new Request(`http://test/api/k12/profiles/${profile.id}`, {
				method: "DELETE",
				headers: { cookie, "content-type": "application/json" },
				body: JSON.stringify({ confirm: "DELETE" }),
			}),
			{ params: Promise.resolve({ id: profile.id }) },
		);
		assert.equal(response.status, 200);
		for (const task of tasks) assert.equal(chatStore.getChat(task.id), null);
		assert.equal(k12Store.getProfile(profile.id), null);
	});
});

describe("K12 adult lock", () => {
	it("clears the adult cookie explicitly", async () => {
		const response = await lock();
		assert.equal(response.status, 200);
		assert.match(response.headers.get("set-cookie") ?? "", /Max-Age=0/);
	});

	it("clears the child task cookie when the learner ends the lesson", async () => {
		const response = await endChildSession();
		assert.equal(response.status, 200);
		assert.match(response.headers.get("set-cookie") ?? "", /lh_k12_child=/);
		assert.match(response.headers.get("set-cookie") ?? "", /Max-Age=0/);
	});
});
