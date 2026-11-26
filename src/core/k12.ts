/** Browser-safe K12 contracts and validation. Runtime-only persistence and
 *  authorization stay in the server/store layers. */

export const K12_GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type K12Grade = (typeof K12_GRADES)[number];

export const K12_LANGUAGES = ["zh", "en"] as const;
export type K12Language = (typeof K12_LANGUAGES)[number];

export const K12_SKILLS = ["vocabulary", "grammar", "reading", "writing", "listening"] as const;
export type K12Skill = (typeof K12_SKILLS)[number];
export type K12BandSource = "model" | "parent" | "placement";

export interface K12SkillBand {
	grade: K12Grade;
	basis: string;
	updatedAt: string;
	source: K12BandSource;
	status?: "insufficient" | "provisional" | "confirmed" | "mixed";
	independentEvidence?: number;
	contexts?: string[];
	supportedEvidence?: number;
	difficultyEvidence?: number;
}

export type K12SkillBands = Record<K12Skill, K12Grade | null>;

export interface K12BandEvidenceInput {
	grade: K12Grade;
	evidence: "independent" | "supported" | "difficulty";
	contextKey: string;
	basis: string;
	updatedAt: string;
}

export function applyK12BandEvidence(
	current: K12SkillBand | null,
	next: K12BandEvidenceInput,
): K12SkillBand {
	const sameGrade = current?.grade === next.grade;
	const contexts = sameGrade ? [...(current?.contexts ?? [])] : [];
	if (next.evidence === "independent" && next.contextKey.trim() && !contexts.includes(next.contextKey.trim())) {
		contexts.push(next.contextKey.trim());
	}
	const independentEvidence = contexts.length;
	const supportedEvidence = (sameGrade ? current?.supportedEvidence ?? 0 : 0) + (next.evidence === "supported" ? 1 : 0);
	const difficultyEvidence = (sameGrade ? current?.difficultyEvidence ?? 0 : 0) + (next.evidence === "difficulty" ? 1 : 0);
	const status = difficultyEvidence >= 2
		? "mixed"
		: independentEvidence >= 3
			? "confirmed"
			: independentEvidence >= 2
				? "provisional"
				: "insufficient";
	return {
		grade: next.grade,
		basis: next.basis,
		updatedAt: next.updatedAt,
		source: "model",
		status,
		independentEvidence,
		contexts,
		supportedEvidence,
		difficultyEvidence,
	};
}

export function emptyK12SkillBands(): Record<K12Skill, K12SkillBand | null> {
	return {
		vocabulary: null,
		grammar: null,
		reading: null,
		writing: null,
		listening: null,
	};
}

export interface K12ProfileInput {
	nickname: string;
	grade: K12Grade;
	language: K12Language;
	efl: boolean;
}

export type K12ProfileParse =
	| { ok: true; profile: K12ProfileInput }
	| { ok: false; error: string };

export type K12TaskKind = "teach" | "practice";

export interface K12TaskInput {
	title: string;
	goal: string;
	kind: K12TaskKind;
}

export type K12TaskParse =
	| { ok: true; task: K12TaskInput }
	| { ok: false; error: string };

export interface K12ContextSnapshot {
	grade: K12Grade;
	language: K12Language;
	efl: boolean;
	taskKind: K12TaskKind;
	goal: string;
	skillBands?: K12SkillBands;
}

/** Local-only profile identity plus the immutable teaching configuration
 *  stored on a K12 task. `k12ContextInstruction` deliberately accepts only
 *  the identity-free subset. */
export interface K12SessionSnapshot extends K12ContextSnapshot {
	profileId: string;
}

export interface K12PromptProfile {
	mode: "k12";
	efl: boolean;
	context: string;
}

export const K12_START_PROMPT = "开始今天的英语课程。";
export const K12_LESSON_LIMIT_MS = 30 * 60_000;

export function k12LessonExpired(startedAt: string, now = Date.now()): boolean {
	const started = Date.parse(startedAt);
	return Number.isFinite(started) && now - started >= K12_LESSON_LIMIT_MS;
}

export function k12EndPrompt(reason: "child" | "time-limit"): string {
	const cause = reason === "child" ? "The child stopped the lesson." : "The 30-minute limit was reached.";
	return `[K12 LESSON END] ${cause} Give one consolidated lesson report with the exact unit IDs and names actually used, evidence by English strand, support versus independent performance, unobserved modalities, and the next useful work. Do not ask another question.`;
}

export function k12InitialPrompt(messageCount: number): string | undefined {
	return messageCount === 0 ? K12_START_PROMPT : undefined;
}

export interface K12LessonSummary {
	endedAt: string;
	stopReason: "child" | "time-limit";
	units: string[];
	finalResponse: string;
	skillBands: K12SkillBands;
	assessments?: K12LessonAssessment;
}

export type K12AssessmentStatus = "independent" | "supported" | "difficulty" | "mixed" | "unobserved" | "unassessed";

export interface K12StrandAssessment {
	status: K12AssessmentStatus;
	note: string;
}

export type K12LessonAssessment = Record<K12Skill, K12StrandAssessment>;

const ASSESSMENT_LABELS: Record<K12Skill, string> = {
	vocabulary: "词汇",
	grammar: "语法",
	reading: "阅读",
	writing: "写作",
	listening: "听力",
};

export function k12AssessmentFromReport(report: string): K12LessonAssessment {
	const rows = report.split("\n").filter((line) => line.trim().startsWith("|"));
	const result = {} as K12LessonAssessment;
	for (const skill of K12_SKILLS) {
		const label = ASSESSMENT_LABELS[skill];
		const row = rows.find((line) => line.includes(`**${label}**`) || new RegExp(`\\|\\s*${label}\\s*\\|`).test(line));
		if (!row) {
			result[skill] = { status: "unassessed", note: "课堂小结没有提供该分项的评估。" };
			continue;
		}
		const cells = row.split("|").map((cell) => cell.trim()).filter(Boolean);
		const body = cells.join(" ");
		const note = cells.slice(1).join(" ").slice(0, 800);
		if (/未观察|未开展|没有书写任务|没有.*任务/.test(body)) {
			result[skill] = { status: "unobserved", note };
			continue;
		}
		const independent = /独立/.test(body) && !/未检查[^。；]*独立|不能独立|尚未[^。；]*独立|尚不能独立/.test(body);
		const supported = /有支持|示范支持|提示|例句|刚讲|近期/.test(body);
		const difficulty = /我不知道|错误|困难|未作答/.test(body);
		const flags = [independent, supported, difficulty].filter(Boolean).length;
		result[skill] = {
			status: flags > 1 ? "mixed" : independent ? "independent" : supported ? "supported" : difficulty ? "difficulty" : "unassessed",
			note,
		};
	}
	return result;
}

function isK12Grade(value: unknown): value is K12Grade {
	return typeof value === "number" && (K12_GRADES as readonly number[]).includes(value);
}

export function parseK12ProfileInput(raw: unknown): K12ProfileParse {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return { ok: false, error: "profile must be an object" };
	}
	const value = raw as Record<string, unknown>;
	if (typeof value.nickname !== "string" || !value.nickname.trim() || value.nickname.trim().length > 40) {
		return { ok: false, error: "nickname must be a non-empty string of at most 40 characters" };
	}
	if (!isK12Grade(value.grade)) {
		return { ok: false, error: "grade must be an integer from 1 to 9" };
	}
	if (value.language !== "zh" && value.language !== "en") {
		return { ok: false, error: 'language must be "zh" or "en"' };
	}
	if (typeof value.efl !== "boolean") {
		return { ok: false, error: "efl must be a boolean" };
	}
	return {
		ok: true,
		profile: {
			nickname: value.nickname.trim(),
			grade: value.grade,
			language: value.language,
			efl: value.efl,
		},
	};
}

export function parseK12TaskInput(raw: unknown): K12TaskParse {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return { ok: false, error: "task must be an object" };
	}
	const value = raw as Record<string, unknown>;
	const title = typeof value.title === "string" ? value.title.trim() : "";
	const goal = typeof value.goal === "string" ? value.goal.trim() : "";
	if (!title || title.length > 120) {
		return { ok: false, error: "title must be a non-empty string of at most 120 characters" };
	}
	if (!goal || goal.length > 4000) {
		return { ok: false, error: "goal must be a non-empty string of at most 4000 characters" };
	}
	if (value.kind !== "teach" && value.kind !== "practice") {
		return { ok: false, error: 'kind must be "teach" or "practice"' };
	}
	return { ok: true, task: { title, goal, kind: value.kind } };
}

/** Model-facing context. Identity fields are deliberately absent by shape. */
export function k12ContextInstruction(snapshot: K12ContextSnapshot): string {
	const language = snapshot.language === "zh" ? "Chinese" : "English";
	const efl = snapshot.efl ? "enabled (beginner EFL)" : "disabled";
	const bands = K12_SKILLS.map((skill) => {
		const grade = snapshot.skillBands?.[skill];
		return `- ${skill}: ${grade ? `Grade ${grade}` : "unassessed"}`;
	}).join("\n");
	return [
		"## K12 session context",
		`Grade ${snapshot.grade} (Chinese nine-year compulsory education). Grade is an initial configuration for language and representation, not a measure of ability.`,
		"Chronological grade controls age-appropriate themes; English strand bands control language difficulty and may cross grades.",
		`Teaching language: ${language}.`,
		`Beginner EFL lens: ${efl}.`,
		`Task type: ${snapshot.taskKind === "teach" ? "teaching" : "practice"}.`,
		`Adult-approved task goal: ${snapshot.goal}`,
		"English working bands:",
		bands,
		"Continue across units until the child stops or the runtime reports the 30-minute limit. Every non-stop child turn must receive feedback plus the next question or activity. Mixed content is allowed, but each assessed item has one principal strand target. Report exact visited unit IDs and names in the final lesson summary.",
		"Speaking and pronunciation are out of scope and remain unobserved.",
	].join("\n");
}

/** Best-effort runtime check for known local identity. It is one layer, not a
 *  guarantee of anonymity; the model context never carries those identifiers. */
export function k12ResearchBriefProblem(brief: string, privateIdentifiers: readonly string[]): string | null {
	const normalized = brief.toLocaleLowerCase();
	for (const identifier of privateIdentifiers) {
		const value = identifier.trim().toLocaleLowerCase();
		if (value && normalized.includes(value)) {
			return "Research request contains local profile information. Remove names and identifiers and retry with subject-only wording.";
		}
	}
	return null;
}

export function redactK12Identity(text: string, privateIdentifiers: readonly string[]): string {
	let output = text;
	for (const identifier of privateIdentifiers) {
		const value = identifier.trim();
		if (!value) continue;
		output = output.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[local label removed]");
	}
	return output;
}

export interface K12ExecutionPolicy {
	promptProfile: K12PromptProfile;
	toolToggles: Record<string, boolean>;
	allowGraphTools: true;
	allowExtraction: true;
}

/** Runtime policy for a K12 task. Research is an explicit K12 requirement,
 *  while graph evidence and graph extraction are isolated from adult data. */
export function k12ExecutionPolicy(
	snapshot: K12SessionSnapshot | undefined,
	adultToolToggles: Record<string, boolean>,
	sameLearnerHistory?: string | null,
): K12ExecutionPolicy | null {
	if (!snapshot) return null;
	const baseContext = k12ContextInstruction(snapshot);
	return {
		promptProfile: {
			mode: "k12",
			efl: snapshot.efl,
			context: sameLearnerHistory?.trim() ? `${baseContext}\n\n${sameLearnerHistory.trim()}` : baseContext,
		},
		toolToggles: { ...adultToolToggles, research: true },
		allowGraphTools: true,
		allowExtraction: true,
	};
}
