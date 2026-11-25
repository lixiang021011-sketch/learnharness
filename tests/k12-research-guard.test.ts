import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { jobTools } from "../src/agent/tools/jobs.ts";
import type { JobRecord } from "../src/core/contracts.ts";
import type { JobStore } from "../src/core/ports.ts";
import { k12ResearchBriefProblem } from "../src/core/k12.ts";

function jobStore(): JobStore {
	const jobs = new Map<string, JobRecord>();
	return {
		createJob: (input) => {
			const job = {
				id: `job_${jobs.size + 1}`,
				...input,
				status: "running",
				createdAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
			} as JobRecord;
			jobs.set(job.id, job);
			return job;
		},
		getJob: (id) => jobs.get(id) ?? null,
		updateJob: (id, patch) => {
			const job = jobs.get(id);
			if (!job) return null;
			return Object.assign(job, patch);
		},
		listJobs: () => [...jobs.values()],
		findJobByToolCallId: (chatId, toolCallId) =>
			[...jobs.values()].find((job) => job.chatId === chatId && job.toolCallId === toolCallId) ?? null,
		deleteJobsForChat: () => 0,
	};
}

describe("K12 research dispatch guard", () => {
	it("rejects a brief containing local profile identity before creating a job", async () => {
		let spawned = 0;
		const tools = jobTools({
			chatId: "chat_k12",
			jobStore: jobStore(),
			spawn: () => { spawned++; },
			guardInput: (kind, input) => kind === "research"
				? k12ResearchBriefProblem(`${(input as { question: string }).question} ${(input as { context?: string }).context ?? ""}`, ["小禾", "learner_secret"])
				: null,
		});
		await assert.rejects(
			tools.research!.execute!("blocked", {
				question: "小禾常见的现在进行时错误",
				context: "用于课堂",
			}),
			/local profile information/i,
		);
		assert.equal(spawned, 0);
	});

	it("dispatches subject-only research", async () => {
		let spawned = 0;
		const tools = jobTools({
			chatId: "chat_k12",
			jobStore: jobStore(),
			spawn: () => { spawned++; },
			guardInput: (kind, input) => kind === "research" && "question" in input
				? k12ResearchBriefProblem(input.question, ["小禾"])
				: null,
		});
		const result = await tools.research!.execute!("allowed", {
			question: "Common present-continuous errors for beginner learners",
		});
		assert.match(String(result.details), /^Dispatched/);
		assert.equal(spawned, 1);
	});
});
