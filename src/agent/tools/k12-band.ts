import { Type } from "typebox";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { K12_SKILLS, type K12Skill } from "../../core/k12.ts";
import { serverExecute } from "../tool-execute.ts";

const input = Type.Object({
	skill: Type.Union(K12_SKILLS.map((skill) => Type.Literal(skill))),
	grade: Type.Integer({ minimum: 1, maximum: 9 }),
	basis: Type.String({ minLength: 1, maxLength: 500 }),
	evidence: Type.Optional(Type.Union([
		Type.Literal("independent"),
		Type.Literal("supported"),
		Type.Literal("difficulty"),
	])),
	contextKey: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
});

export interface K12BandUpdate {
	skill: K12Skill;
	grade: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
	basis: string;
	evidence: "independent" | "supported" | "difficulty";
	contextKey: string;
}

export function createK12BandTool(update: (value: K12BandUpdate) => import("../../core/k12.ts").K12SkillBand): AgentTool<typeof input> {
	return {
		name: "update_k12_band",
		label: "update K12 band",
		description: "Record one meaningful English strand observation. Call after each clearly independent, supported, or difficulty observation; use a distinct contextKey for a distinct task or material. Two distinct independent contexts make the grade provisional; three make it confirmed. Do not use this for speaking or pronunciation.",
		parameters: input,
		execute: serverExecute("update_k12_band", input, async (value) => {
			if (!(K12_SKILLS as readonly string[]).includes(value.skill)) {
				throw new Error("skill must be one of vocabulary, grammar, reading, writing, listening");
			}
			if (!Number.isInteger(value.grade) || value.grade < 1 || value.grade > 9) {
				throw new Error("grade must be an integer from 1 to 9");
			}
			const basis = value.basis.trim();
			if (!basis || basis.length > 500) {
				throw new Error("basis must be a non-empty string of at most 500 characters");
			}
			const saved = update({
				skill: value.skill,
				grade: value.grade as K12BandUpdate["grade"],
				basis,
				evidence: value.evidence ?? "independent",
				contextKey: value.contextKey ?? `${value.skill}:${basis}`,
			});
			return `Saved ${value.skill}: Grade ${saved.grade}, status ${saved.status ?? "confirmed"}, independent evidence ${saved.independentEvidence ?? 0}/3. Evidence: ${basis}`;
		}),
	};
}
