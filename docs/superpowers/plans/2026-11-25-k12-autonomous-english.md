# K12 Autonomous English V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Turn the frozen K12 prototype into a single-learner, self-directed English tutor with cross-grade placement, continuous teaching, persistent strand bands, lesson summaries, and an isolated K12 graph.

**Architecture:** Reuse the existing chat turn runtime, quiz/practice tools, and graph ledgers. Replace the multi-profile task launcher with one learner and five strand-band records; let the model choose units and target skills. Material preparation freezes original placement items and listening links without adding a runtime curriculum engine.

**Tech Stack:** Next.js 16, React 19, TypeScript, Node test runner, JSON/JSONL stores, existing LearnHarness agent and graph pipeline.

**Spec:** `docs/k12-autonomous-english-v1.md`

## Global Constraints

- Baseline tag: `k12-freeze-2026-11-25`.
- One learner profile only; migrate the first valid v1 profile and never create a second.
- Cross-grade bands are integers 1–9 and are not mastery probabilities.
- Speaking is not tested or taught as an observed capability.
- Exactly one consolidated summary is written when a lesson ends.
- The hard session limit is 30 minutes; explicit stop has priority.
- Every non-stop child turn must receive a response and a next activity.
- Content difficulty may cross grades; theme suitability follows chronological grade.
- Placement items are original and frozen; Beijing alignment applies to item formats.
- The tutor researches on demand, caches verified source metadata, and
  re-searches when a link fails. Synthetic TTS is never accepted.
- K12 graph data never enters or reads the adult graph.
- Preserve adult prompt output and adult graph behavior.

---

## Phase 1: Single Learner and Strand Bands

### Task 1: Add the single-profile learning-state contract

**Files:**
- Modify: `src/core/k12.ts`
- Modify: `src/store/k12.ts`
- Test: `tests/k12-core.test.ts`
- Test: `tests/k12-store.test.ts`

**Interfaces:**
- Produces: `K12_SKILLS`, `K12Skill`, `K12BandSource`, `K12SkillBand`, and `emptyK12SkillBands()`.
- Produces: `K12Profile` with `skills: Record<K12Skill, K12SkillBand | null>`.
- Produces: `k12Store.getProfile(): K12Profile | null` and `k12Store.saveProfile(input): K12Profile`.

- [x] **Step 1: Write failing contract tests**

```ts
test("creates one profile with five unassessed strand bands", () => {
	const parsed = parseK12ProfileInput({
		nickname: "小禾",
		grade: 5,
		language: "zh",
		efl: true,
	});
	assert.equal(parsed.ok, true);
	if (!parsed.ok) return;
	assert.deepEqual(Object.keys(emptyK12SkillBands()), [
		"vocabulary", "grammar", "reading", "writing", "listening",
	]);
	assert.equal(emptyK12SkillBands().reading, null);
});
```

```ts
test("migrates the first valid v1 profile into the single-profile shape", () => {
	fs.writeFileSync(K12_FILE, JSON.stringify({
		version: 1,
		enabled: true,
		profiles: [{ id: "learner_a", nickname: "小禾", grade: 5, language: "zh", efl: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }],
	}));
	assert.equal(k12Store.getProfile()?.nickname, "小禾");
	assert.equal(k12Store.getProfile()?.skills.grammar, null);
});
```

- [x] **Step 2: Run and verify failure**

Run: `npx tsx --test tests/k12-core.test.ts tests/k12-store.test.ts`

Expected: FAIL because `K12_SKILLS` and the single-profile store methods do not exist.

- [x] **Step 3: Implement the contract and v1→v2 migration**

```ts
export const K12_SKILLS = ["vocabulary", "grammar", "reading", "writing", "listening"] as const;
export type K12Skill = (typeof K12_SKILLS)[number];
export type K12BandSource = "model" | "parent" | "placement";
export interface K12SkillBand {
	grade: K12Grade;
	basis: string;
	updatedAt: string;
	source: K12BandSource;
}
export function emptyK12SkillBands(): Record<K12Skill, K12SkillBand | null> {
	return { vocabulary: null, grammar: null, reading: null, writing: null, listening: null };
}
```

The store reads v1 `profiles`, keeps the first valid profile, and writes v2
with one `profile`. `saveProfile` creates when absent and updates when present.

- [x] **Step 4: Run tests**

Run: `npx tsx --test tests/k12-core.test.ts tests/k12-store.test.ts tests/k12-routes.test.ts`

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/core/k12.ts src/store/k12.ts tests/k12-core.test.ts tests/k12-store.test.ts tests/k12-routes.test.ts
git commit -m "feat(k12): store one learner and five strand bands"
```

### Task 2: Add adult band correction

**Files:**
- Modify: `src/server/k12.ts`
- Create: `app/api/k12/bands/route.ts`
- Modify: `src/server/index.ts`
- Test: `tests/k12-routes.test.ts`

**Interfaces:**
- Consumes: `K12Skill`, `K12Grade`, `K12SkillBand`.
- Produces: `PATCH /api/k12/bands` with `{ skill, grade, basis }`.
- Produces: `DELETE /api/k12/bands?skill=reading` to reset one band.

- [x] **Step 1: Write the failing route test**

```ts
const patched = await patchBand(new Request("http://test/api/k12/bands", {
	method: "PATCH",
	headers: { "content-type": "application/json", cookie },
	body: JSON.stringify({ skill: "reading", grade: 3, basis: "家长核对" }),
}));
assert.equal(patched.status, 200);
assert.deepEqual((await patched.json()).profile.skills.reading, {
	grade: 3,
	basis: "家长核对",
	source: "parent",
	updatedAt: "test-clock",
});
```

- [x] **Step 2: Verify failure**

Run: `npx tsx --test tests/k12-routes.test.ts`

Expected: FAIL because the bands route does not exist.

- [x] **Step 3: Implement authenticated mutation**

Use the same `adultAuthorized` boundary as profile routes. Reject unknown
skills, invalid grades, and empty basis with 400. Inject a clock only through a
small exported helper so the test can pin `updatedAt`.

- [x] **Step 4: Verify**

Run: `npx tsx --test tests/k12-routes.test.ts tests/k12-auth-paths.test.ts`

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/server/k12.ts app/api/k12/bands/route.ts src/server/index.ts tests/k12-routes.test.ts
git commit -m "feat(k12): allow adult strand-band corrections"
```

### Task 3: Replace the multi-profile launcher with one autonomous start surface

**Files:**
- Modify: `components/k12/k12-portal.tsx`
- Modify: `app/k12/page.tsx`
- Modify: `app/api/k12/profiles/route.ts`
- Delete route use for `/profiles/[id]` creation/deletion from the portal.
- Test: `tests/k12-ui.test.tsx`
- Test: `tests/k12-portal-interaction.test.tsx`

**Interfaces:**
- Consumes: single-profile `GET/PUT /api/k12/profiles`.
- Produces: optional input with test id `k12-topic-preference`.
- Produces: start button with test id `k12-start-today`.

- [x] **Step 1: Write failing UI tests**

```tsx
assert.match(html, /开始今天的课程/);
assert.match(html, /今天想学什么？/);
assert.match(html, /可以留空/);
assert.doesNotMatch(html, /新增学习者/);
```

- [x] **Step 2: Verify failure**

Run: `npx tsx --test tests/k12-ui.test.tsx tests/k12-portal-interaction.test.tsx`

Expected: FAIL because the old multi-profile launcher is mounted.

- [x] **Step 3: Implement the single surface**

Render the one profile editor, five band correction controls, optional topic
input, and one start button. The start request body is:

```ts
{
	preference: preference.trim(),
	taskKind: "teach",
}
```

- [x] **Step 4: Verify**

Run: `npx tsx --test tests/k12-ui.test.tsx tests/k12-portal-interaction.test.tsx`

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add components/k12/k12-portal.tsx app/k12/page.tsx app/api/k12/profiles/route.ts tests/k12-ui.test.tsx tests/k12-portal-interaction.test.tsx
git commit -m "feat(k12): start autonomous lessons from one learner"
```

---

## Phase 2: Continuous Lesson Contract

### Task 4: Persist stop reason and one structured lesson summary

**Files:**
- Modify: `src/core/contracts/chat.ts`
- Modify: `src/core/k12.ts`
- Modify: `src/store/chats.ts`
- Test: `tests/k12-session.test.ts`
- Test: `tests/k12-store.test.ts`

**Interfaces:**
- Produces: `K12LessonSummary`.
- Produces: `ChatRecord.k12Lesson`.
- Produces: `chatStore.saveK12LessonSummary(chatId, summary)`.

```ts
export interface K12LessonSummary {
	startedAt: string;
	endedAt: string;
	stopReason: "child" | "time-limit" | "model";
	units: Array<{ id: string; name: string; grade: K12Grade }>;
	evidence: Array<{
		skill: K12Skill;
		status: "supported" | "independent" | "difficulty" | "unobserved";
		note: string;
	}>;
	skills: Record<K12Skill, K12Grade | null>;
	next: string;
}
```

- [x] **Step 1: Write a failing summary persistence test**
- [x] **Step 2: Run it and confirm `k12Lesson` is absent**
- [x] **Step 3: Implement typed validation and atomic save**
- [x] **Step 4: Run `tests/k12-session.test.ts tests/k12-store.test.ts`**
- [x] **Step 5: Commit `feat(k12): persist lesson summaries`**

### Task 5: Enforce 30-minute lessons and a final summary

**Files:**
- Modify: `src/core/k12.ts`
- Modify: `components/chat.tsx`
- Modify: `app/k12/session/[id]/page.tsx`
- Modify: `src/server/chat-handler.ts`
- Test: `tests/k12-session.test.ts`
- Test: `tests/k12-ui.test.tsx`

**Interfaces:**
- Produces: `K12_LESSON_LIMIT_MS = 30 * 60_000`.
- Consumes: `startedAt` from the immutable K12 snapshot.
- Produces: a final model request marker `[K12 LESSON TIME LIMIT]`.

- [x] **Step 1: Write a failing timer-policy test**

```ts
assert.equal(k12LessonExpired({ startedAt: new Date(now - 30 * 60_000).toISOString() }, now), true);
assert.equal(k12LessonExpired({ startedAt: new Date(now - 29 * 60_000).toISOString() }, now), false);
```

- [x] **Step 2: Run and confirm failure**
- [x] **Step 3: Add a client timer and server-side expiry guard**
- [x] **Step 4: Test child-stop bypass and no next question after stop**
- [x] **Step 5: Commit `feat(k12): enforce continuous timed lessons`**

---

## Phase 3: Placement Bank and Listening Manifest

### Task 6: Freeze the original five-strand placement bank

**Files:**
- Create: `K12Materials/english-1-9/placement/bands.json`
- Create: `K12Materials/english-1-9/placement/items.json`
- Create: `K12Materials/english-1-9/placement/README.md`
- Create: `src/server/k12-placement.ts`
- Test: `tests/k12-placement.test.ts`

**Interfaces:**
- Produces: `loadK12PlacementBank()`.
- Produces: validated items with `id`, `skill`, `grade`, `unitId`, `type`, `prompt`, `options`, `answerKey`, `rubric`, and `sourceRefs`.

- [x] **Step 1: Write bank validation tests**

```ts
const bank = loadK12PlacementBank();
assert.deepEqual(new Set(bank.items.map((item) => item.skill)), new Set(K12_SKILLS));
assert(bank.items.every((item) => item.grade >= 1 && item.grade <= 9));
assert(bank.items.every((item) => item.answerKey !== ""));
```

- [x] **Step 2: Run and confirm missing-bank failure**
- [x] **Step 3: Generate and review original items from the approved unit maps**
- [x] **Step 4: Run validation and duplicate-ID checks**
- [x] **Step 5: Commit `feat(k12): add frozen English placement bank`**

### Task 7: Add autonomous listening research and verification cache

**Files:**
- Create: `src/server/k12-listening.ts`
- Create: `src/agent/tools/k12-listening.ts`
- Modify: `src/agent/prompts/k12/common/00-core.md`
- Test: `tests/k12-listening-cache.test.ts`
- Test: `tests/k12-listening-tool.test.ts`

- [x] **Step 1: Write failing cache tests for real-source metadata and locators**
- [x] **Step 2: Run and confirm failure**
- [x] **Step 3: Research and verify sources on demand, then cache them**
- [x] **Step 4: Reject synthetic TTS and unverifiable source-less media**
- [x] **Step 5: Commit `feat(k12): cache researched listening resources`**

---

## Phase 4: Independent K12 Cognitive Graph

### Task 8: Parameterize the graph store by data root

**Files:**
- Modify: `config.ts`
- Modify: `src/store/graph.ts`
- Create: `src/store/graph-paths.ts`
- Test: `tests/k12-graph.test.ts`

**Interfaces:**
- Produces: `createGraphStore(paths: GraphPaths): GraphStore`.
- Preserves: exported adult `graphStore` built from the existing `PATHS.graph`.

- [x] **Step 1: Write isolation tests**

```ts
const adult = createGraphStore(adultPaths);
const k12 = createGraphStore(k12Paths);
adult.appendNode(adultNode);
assert.equal(k12.readNodes().length, 0);
```

- [x] **Step 2: Run and confirm failure**
- [x] **Step 3: Extract path-dependent helpers and preserve the adult singleton**
- [x] **Step 4: Run all graph tests**
- [x] **Step 5: Commit `refactor(graph): allow isolated graph stores`**

### Task 9: Route K12 reads and extraction to the independent graph

**Files:**
- Modify: `src/server/stores.ts`
- Modify: `src/server/chat-handler.ts`
- Modify: `src/server/k12.ts`
- Modify: `src/agent/subagents/extraction.ts`
- Test: `tests/k12-chat-handler.test.ts`
- Test: `tests/k12-graph.test.ts`

- [x] **Step 1: Write failing K12 graph-routing tests**
- [x] **Step 2: Run and confirm K12 still writes no graph**
- [x] **Step 3: Wire `stores.k12GraphStore` into K12 tool and extraction paths**
- [x] **Step 4: Run K12 and adult graph regressions**
- [x] **Step 5: Commit `feat(k12): maintain an isolated cognitive graph`**

---

## Final Verification

- [x] Run all K12 tests.
- [x] Run adult prompt and graph regression tests.
- [x] Run `npm run typecheck`.
- [x] Run `npm run lint`.
- [x] Stop the development server before running `npm run build`.
- [x] Run the production build.
- [x] Run a real browser smoke test for first placement, continuation, stop, 30-minute limit, audio link, parent correction, and isolated graph reads.

