import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../../config.ts";
import { K12_SKILLS, type K12Grade, type K12Skill } from "../core/k12.ts";

export interface K12PlacementItem {
	id: string;
	skill: K12Skill;
	grade: K12Grade;
	unitId: string;
	type: "single_choice" | "short_answer" | "listening_choice";
	prompt: string;
	options?: string[];
	answerKey: string;
	sourceRefs: string[];
}

export interface K12PlacementBank {
	version: number;
	basis: string;
	items: K12PlacementItem[];
}

const FILE = path.join(/* turbopackIgnore: true */ ROOT, "content", "k12", "english-1-9", "placement", "items.json");

export function loadK12PlacementBank(): K12PlacementBank {
	const raw = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ FILE, "utf8")) as unknown;
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid K12 placement bank");
	const value = raw as { version?: unknown; basis?: unknown; items?: unknown };
	if (value.version !== 1 || typeof value.basis !== "string" || !Array.isArray(value.items)) {
		throw new Error("Invalid K12 placement bank header");
	}
	const items = value.items.map((entry): K12PlacementItem => {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid K12 placement item");
		const item = entry as Record<string, unknown>;
		if (
			typeof item.id !== "string" ||
			typeof item.skill !== "string" ||
			!(K12_SKILLS as readonly string[]).includes(item.skill) ||
			typeof item.grade !== "number" ||
			!Number.isInteger(item.grade) ||
			item.grade < 1 ||
			item.grade > 9 ||
			typeof item.unitId !== "string" ||
			typeof item.type !== "string" ||
			typeof item.prompt !== "string" ||
			typeof item.answerKey !== "string" ||
			!Array.isArray(item.sourceRefs) ||
			!item.sourceRefs.every((ref) => typeof ref === "string")
		) throw new Error(`Invalid K12 placement item: ${String(item.id)}`);
		return {
			id: item.id,
			skill: item.skill as K12Skill,
			grade: item.grade as K12Grade,
			unitId: item.unitId,
			type: item.type as K12PlacementItem["type"],
			prompt: item.prompt,
			...(Array.isArray(item.options) && item.options.every((option) => typeof option === "string") ? { options: item.options } : {}),
			answerKey: item.answerKey,
			sourceRefs: item.sourceRefs,
		};
	});
	return { version: 1, basis: value.basis, items };
}

export function k12PlacementInstruction(): string {
	const bank = loadK12PlacementBank();
	return [
		"## Frozen English placement bank",
		"Use these original items when a strand is unassessed or the next cross-grade decision depends on a scored sample. Select adaptively across grades; do not invent scored items or change prompts. Answer keys are frozen. Every item has one principal strand target. Writing items are graded from the frozen rubric; listening items must use a researched, verified real recording from the approved cache.",
		JSON.stringify(bank),
	].join("\n\n");
}
