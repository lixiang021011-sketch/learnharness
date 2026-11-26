import { Type } from "typebox";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { K12_SKILLS, type K12Skill } from "../../core/k12.ts";
import { serverExecute } from "../tool-execute.ts";

const input = Type.Object({
	skill: Type.Union(K12_SKILLS.map((skill) => Type.Literal(skill))),
	grade: Type.Integer({ minimum: 1, maximum: 9 }),
	basis: Type.String({ minLength: 1, maxLength: 500 }),
});

export interface K12BandUpdate {
	skill: K12Skill;
	grade: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
	basis: string;
}

export function createK12BandTool(update: (value: K12BandUpdate) => void): AgentTool<typeof input> {
	return {
		name: "update_k12_band",
		label: "update K12 band",
		description: "Persist one English strand's current working grade after clear K12 evidence. Use one principal strand target per call; do not use this for speaking or pronunciation. This updates only a compact working position, not a mastery probability.",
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
			update({ skill: value.skill, grade: value.grade as K12BandUpdate["grade"], basis });
			return `Saved ${value.skill}: Grade ${value.grade}. Evidence: ${basis}`;
		}),
	};
}
