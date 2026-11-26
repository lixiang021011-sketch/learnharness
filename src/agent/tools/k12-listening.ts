import { Type } from "typebox";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { serverExecute } from "../tool-execute.ts";

const input = Type.Object({
	grade: Type.Integer({ minimum: 1, maximum: 9 }),
	unitId: Type.String({ minLength: 1, maxLength: 40 }),
	title: Type.String({ minLength: 1, maxLength: 200 }),
	publisher: Type.String({ minLength: 1, maxLength: 200 }),
	sourceType: Type.Union([Type.Literal("official"), Type.Literal("institution"), Type.Literal("licensed")]),
	sourceUrl: Type.String({ minLength: 10, maxLength: 2000, pattern: "^https://" }),
	position: Type.String({ minLength: 1, maxLength: 300 }),
	evidence: Type.String({ minLength: 1, maxLength: 1000 }),
});

export type K12ListeningResourceInput = {
	grade: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
	unitId: string;
	title: string;
	publisher: string;
	sourceType: "official" | "institution" | "licensed";
	sourceUrl: string;
	position: string;
	evidence: string;
};

export interface K12ListeningResourceResult extends K12ListeningResourceInput {
	verifiedAt: string;
}

export function createK12ListeningTool(
	record: (value: K12ListeningResourceInput) => K12ListeningResourceResult,
): AgentTool<typeof input> {
	return {
		name: "record_k12_listening_resource",
		label: "record K12 listening resource",
		description: "After web research, record one real, verified listening resource. Use only official or authorized educational sources. Never record synthetic TTS or anonymous unverifiable uploads. The locator must identify the exact track, page, exercise, or playback time.",
		parameters: input,
		execute: serverExecute("record_k12_listening_resource", input, async (value) => {
			if (!/^https:\/\//i.test(value.sourceUrl)) throw new Error("sourceUrl must be an https URL");
			for (const field of ["title", "publisher", "position", "evidence"] as const) {
				if (!value[field].trim()) throw new Error(`${field} must be non-empty`);
			}
			const saved = record({ ...value, grade: value.grade as K12ListeningResourceInput["grade"] });
			return `Saved listening resource ${saved.title} from ${saved.publisher}: ${saved.sourceUrl} (${saved.position}).`;
		}),
	};
}
