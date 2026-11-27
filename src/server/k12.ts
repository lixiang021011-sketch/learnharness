import { deleteSourcesTraces } from "../core/graph-deletion.ts";
import {
	K12_SKILLS,
	applyK12BandEvidence,
	k12AssessmentFromReport,
	parseK12TaskInput,
	redactK12Identity,
	type K12LessonSummary,
	type K12SkillBands,
	type K12Skill,
	type K12SessionSnapshot,
} from "../core/k12.ts";
import { userFacingTextOf } from "../core/native-messages.ts";
import { k12Store } from "../store/k12.ts";
import { loadK12PlacementBank } from "./k12-placement.ts";
import { ensureBundledK12Materials } from "./k12-bundled-materials.ts";
import { readFileAccessSettings } from "../store/settings.ts";
import { deleteIdleChatRecord, settleChatsForDeletion } from "./chats.ts";
import { stores } from "./stores.ts";

export class K12RequestError extends Error {
	constructor(message: string, public status = 400) {
		super(message);
	}
}

export function k12MaterialPolicyProblem(): string | null {
	try {
		ensureBundledK12Materials();
	} catch {
		return "The bundled English course pack could not be configured. Repair or reinstall LearnHarness, then retry.";
	}
	const access = readFileAccessSettings();
	if (!access.ok) return "K12 material access is misconfigured. Repair File access before starting a task.";
	if (!access.settings.restricted) return "K12 requires restricted File access with at least one approved material folder.";
	if (access.settings.folders.length === 0) return "K12 requires at least one approved material folder.";
	return null;
}

export function createK12Task(profileId: unknown, rawTask: unknown) {
	if (typeof profileId !== "string" || !profileId) throw new K12RequestError("profileId is required");
	const profile = k12Store.getProfile(profileId);
	if (!profile) throw new K12RequestError("Profile not found", 404);
	const materialProblem = k12MaterialPolicyProblem();
	if (materialProblem) throw new K12RequestError(materialProblem);
	const source = rawTask && typeof rawTask === "object" && !Array.isArray(rawTask)
		? rawTask as Record<string, unknown>
		: null;
	const preference = typeof source?.preference === "string" ? source.preference.trim() : "";
	const automaticTask = source && typeof source.title !== "string" && typeof source.goal !== "string"
		? {
			title: preference ? `英语：${preference.slice(0, 48)}` : "英语自动课堂",
			goal: preference
				? `把“${preference.slice(0, 200)}”作为今日学习偏好。根据已有分项水平和认知网络主动选择起点、开展摸底与教学；偏好不是硬性课程范围，除非学习者表现出明确兴趣，不要明显离题。`
				: "根据已有分项水平和认知网络主动选择起点、开展必要的跨年级摸底，并连续开展英语教学与练习。",
			kind: source.kind ?? "teach",
		}
		: rawTask;
	const parsed = parseK12TaskInput(automaticTask);
	if (!parsed.ok) throw new K12RequestError(parsed.error);
	const snapshot: K12SessionSnapshot = {
		profileId: profile.id,
		grade: profile.grade,
		language: profile.language,
		efl: profile.efl,
		skillBands: Object.fromEntries(
			K12_SKILLS.map((skill) => [skill, profile.skills[skill]?.grade ?? null]),
		) as K12SkillBands,
		taskKind: parsed.task.kind,
		goal: redactK12Identity(parsed.task.goal, [profile.nickname, profile.id]),
	};
	const chat = stores.chatStore.createChat(
		parsed.task.title,
		parsed.task.kind === "practice" ? "practice" : undefined,
		snapshot,
	);
	const strong = stores.settingsStore.readSettings()?.models?.strong;
	if (strong?.model) {
		stores.chatStore.saveSettings(chat.id, {
			model: { provider: strong.model.provider, id: strong.model.id },
			thinkingLevel: strong.thinkingLevel,
		});
	}
	return chat;
}

export function listK12Tasks(profileId: string) {
	if (!k12Store.getProfile(profileId)) throw new K12RequestError("Profile not found", 404);
	return stores.chatStore.listChats()
		.filter((chat) => chat.k12?.profileId === profileId)
		.map((chat) => chat.k12Lesson && !chat.k12Lesson.assessments
			? { ...chat, k12Lesson: { ...chat.k12Lesson, assessments: k12AssessmentFromReport(chat.k12Lesson.finalResponse) } }
			: chat);
}

export function finishK12Lesson(chatId: string, stopReason: "child" | "time-limit"): K12LessonSummary {
	const chat = stores.chatStore.getChat(chatId);
	if (!chat?.k12) throw new K12RequestError("K12 session not found", 404);
	const visible = chat.messages.map((message) => userFacingTextOf(message.content).join("\n")).filter(Boolean);
	const assistantVisible = chat.messages
		.filter((message) => message.role === "assistant")
		.map((message) => userFacingTextOf(message.content).join("\n"))
		.filter(Boolean);
	const matchableText = JSON.stringify(chat.messages).replace(/\\[nrt]/g, " ").replace(/\s+/g, " ");
	const units = new Set(visible.flatMap((text) => (
		[...text.matchAll(/\bG[1-9]T[12]U\d{2}\b/g)].map((match) => match[0])
	)));
	for (const item of loadK12PlacementBank().items) {
		const prompt = item.prompt.replace(/\s+/g, " ");
		const optionsPresent = !item.options || item.options.every((option) => matchableText.includes(option.replace(/\s+/g, " ")));
		if (matchableText.includes(prompt) && optionsPresent) units.add(item.unitId);
	}
	const finalResponse = [...assistantVisible].reverse().find((text) => text.trim())?.slice(-6000) ?? "";
	const skillBands = Object.fromEntries(K12_SKILLS.map((skill) => [
		skill,
		chat.k12?.skillBands?.[skill] ?? null,
	])) as K12SkillBands;
	const summary: K12LessonSummary = {
		endedAt: new Date().toISOString(),
		stopReason,
		units: [...units],
		finalResponse,
		skillBands,
		assessments: k12AssessmentFromReport(finalResponse),
	};
	stores.chatStore.saveK12LessonSummary(chatId, summary);
	return summary;
}

export function correctK12SkillBand(raw: unknown) {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		throw new K12RequestError("band correction must be an object");
	}
	const value = raw as { skill?: unknown; grade?: unknown; basis?: unknown };
	if (typeof value.skill !== "string" || !(K12_SKILLS as readonly string[]).includes(value.skill)) {
		throw new K12RequestError("skill must be one of vocabulary, grammar, reading, writing, listening");
	}
	if (typeof value.grade !== "number" || !Number.isInteger(value.grade) || value.grade < 1 || value.grade > 9) {
		throw new K12RequestError("grade must be an integer from 1 to 9");
	}
	if (typeof value.basis !== "string" || !value.basis.trim() || value.basis.trim().length > 500) {
		throw new K12RequestError("basis must be a non-empty string of at most 500 characters");
	}
	return k12Store.updateSkillBand(value.skill as K12Skill, {
		grade: value.grade as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9,
		basis: value.basis.trim(),
		updatedAt: new Date().toISOString(),
		source: "parent",
		status: "confirmed",
		independentEvidence: 3,
		contexts: ["parent-correction"],
		supportedEvidence: 0,
		difficultyEvidence: 0,
	});
}

export function updateK12SkillBandFromModel(
	profileId: string,
	value: {
		skill: K12Skill;
		grade: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
		basis: string;
		evidence: "independent" | "supported" | "difficulty";
		contextKey: string;
	},
) {
	if (!(K12_SKILLS as readonly string[]).includes(value.skill)) {
		throw new K12RequestError("skill must be one of vocabulary, grammar, reading, writing, listening");
	}
	if (!Number.isInteger(value.grade) || value.grade < 1 || value.grade > 9) {
		throw new K12RequestError("grade must be an integer from 1 to 9");
	}
	const basis = value.basis.trim();
	if (!basis || basis.length > 500) throw new K12RequestError("basis must be a non-empty string of at most 500 characters");
	const profile = k12Store.getProfile(profileId);
	if (!profile) throw new K12RequestError("Profile not found", 404);
	const band = applyK12BandEvidence(profile.skills[value.skill], {
		grade: value.grade,
		evidence: value.evidence,
		contextKey: value.contextKey.trim(),
		basis,
		updatedAt: new Date().toISOString(),
	});
	k12Store.updateSkillBand(value.skill, band, profileId);
	return band;
}

export function resetK12SkillBand(rawSkill: string | null) {
	if (!rawSkill || !(K12_SKILLS as readonly string[]).includes(rawSkill)) {
		throw new K12RequestError("skill must be one of vocabulary, grammar, reading, writing, listening");
	}
	return k12Store.updateSkillBand(rawSkill as K12Skill, null);
}

/** A bounded deterministic history from existing records. It is a prompt
 *  aid, not a learner model: the assistant text is marked as transcript
 *  evidence and never as mastery. */
export function k12SameLearnerHistory(profileId: string, currentChatId: string): string | null {
	const profile = k12Store.getProfile(profileId);
	const identities = [profile?.nickname ?? "", profileId];
	const redact = (text: string) => redactK12Identity(text, identities);
	const prior = stores.chatStore.listChats()
		.filter((chat) => chat.k12?.profileId === profileId && chat.id !== currentChatId)
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
		.slice(0, 3);
	if (!prior.length) return null;
	const sections: string[] = [
		"## Authorized same-learner history",
		"These are bounded excerpts from earlier tasks for this same local learner. Treat them as transcript evidence, not mastery evidence; support and unobserved outcomes may be missing.",
	];
	for (const summary of prior) {
		const record = stores.chatStore.getChat(summary.id);
		if (!record) continue;
		let excerpt = "";
		for (let i = record.messages.length - 1; i >= 0; i--) {
			const message = record.messages[i]!;
			if (message.role !== "assistant") continue;
			const text = userFacingTextOf(message.content).join("\n").trim();
			if (text) {
				excerpt = text.length > 800 ? `${text.slice(-800)}…` : text;
				break;
			}
		}
		sections.push([
			`### ${redact(summary.title)}`,
			`Date: ${summary.updatedAt.slice(0, 10)}`,
			`Adult task goal: ${redact(summary.k12?.goal ?? "unknown")}`,
			...(excerpt ? [`Last visible tutor excerpt: ${redact(excerpt)}`] : ["No usable prior excerpt."]),
		].join("\n"));
	}
	return sections.join("\n\n");
}

export async function deleteK12Profile(profileId: string, confirmation: unknown): Promise<void> {
	if (confirmation !== "DELETE") throw new K12RequestError('Type "DELETE" to confirm profile deletion');
	if (!k12Store.getProfile(profileId)) throw new K12RequestError("Profile not found", 404);
	const chatIds = stores.chatStore.listChats()
		.filter((chat) => chat.k12?.profileId === profileId)
		.map((chat) => chat.id);
	const blocked = await settleChatsForDeletion(chatIds);
	if (blocked) throw new K12RequestError(blocked.failure.error, blocked.failure.status);
	const ids = new Set(chatIds);
	if (ids.size) deleteSourcesTraces(stores.graphStore, ids, "delete-nodes");
	for (const chatId of chatIds) {
		const deleted = deleteIdleChatRecord(chatId);
		if (!deleted.ok) throw new K12RequestError(deleted.error, deleted.status);
	}
	if (!k12Store.deleteProfile(profileId)) throw new K12RequestError("Profile not found", 404);
}
