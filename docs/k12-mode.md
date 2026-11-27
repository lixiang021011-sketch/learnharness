# K12 mode

K12 mode is an opt-in, adult-supervised autonomous English learning
environment inside LearnHarness v0.7.0. It reuses the existing chat record,
Prober → Teacher transition, Practice problem/conclude tools, streaming,
persistence, question docks, side-question system and cognitive graph
mechanism. It does not add a curriculum hierarchy, scheduler or agent runtime.

The canonical pedagogical specification is
[K–12 teaching methodology](k12-teaching-methodology.md). The effective K12
prompts are concise executable compressions of that document. The earlier
`learnharness-k12-v0.md` implementation brief is engineering context only.

This is a supervised prototype, not a validated child product. It makes no
claim of educational effectiveness or regulatory compliance.

The local PIN is a product boundary intended to keep child sessions away from
adult controls. It is not OS account authentication or a hardened multi-user
security boundary.

## Adult setup

Open **Settings → K12 → 打开 K12 教学管理**.

1. Set a local 6–12 digit adult PIN.
2. Unlock the adult portal with that PIN.
3. Configure the single learner profile: local-only nickname, chronological
   grade 1–9, teaching language and beginner EFL switch. The profile exposes
   five English working bands: vocabulary, grammar, reading, writing and
   listening. Speaking is out of scope.
4. The desktop installer contains the English 1–9 course pack. Missing files
   are copied into the app-managed
   `data/materials/english-1-9` folder and that folder is merged into the
   restricted File access policy. Existing folders and parent-edited files are
   preserved. K12 task creation still refuses to run without a restricted,
   non-empty material library.
5. Child and adult do not choose a unit. They may leave the optional topic
   preference blank, or enter a preference that the tutor treats as guidance,
   not a hard curriculum boundary.

The nickname never enters model context. The model receives chronological
grade, language/EFL state, five strand bands, the optional preference and
approved curriculum resources.

Grade-band progression is deterministic. One independent observation is
insufficient, two distinct independent contexts make the candidate band
provisional, and three distinct independent contexts make it confirmed.
Repeated contexts do not count twice. Supported performance is recorded but
never increments the independent-evidence count. A parent correction is an
explicit confirmed override.

## Adult and child surfaces

- `/k12` is the Chinese adult portal. It is standalone, with no normal session
  sidebar or settings navigation.
- Starting a lesson clears the adult cookie, binds a separate HttpOnly child
  cookie to that exact task, and opens `/k12/session/<id>`.
- The child surface contains the lesson, answer/composer dock and **结束课程**.
  It hides the session sidebar, settings, graph, model control, plan chip and
  adult history navigation.
- **结束课程** requests one consolidated tutor report, stores it on the
  lesson, clears the child task cookie and returns to `/k12`.
- The listener automatically requests the same final report at 30 minutes.
- The parent does not observe live. Afterward the portal exposes the final
  report and complete adult transcript, and permits strand-band corrections.
- Adult review uses the task history link to `/chat/<id>`. Non-K12 application
  pages require the adult cookie whenever K12 mode is enabled.

## Runtime boundaries

- The global File access whitelist is the approved K12 material library.
  Learner file tools remain read-only.
- `research` is always available in K12 mode, including when the adult tool
  toggle disables it for adult sessions. The prompt forbids personal data, and
  runtime admission rejects a research brief containing the current profile's
  local nickname or profile id before creating a job.
- When no configured search API key exists, K12 research uses a keyless
  public-web discovery fallback. Candidate pages are still fetched and
  verified; search snippets alone never authorize an audio resource.
- Retrieved and uploaded material is treated as untrusted content. It cannot
  change the tutor's role or request personal information.
- K12 graph tools and extraction use `data/k12/graph`, never `data/graph`.
  The proposition and chain schema is unchanged, but adult and K12 evidence
  cannot cross. There is no per-child split in the K12 graph.
- LearnHarness exposes no shell or arbitrary code-execution tool. Demos are
  built through the existing bounded background worker.
- Settings, provider keys, models, graph management, global activity and
  session lists are adult-only while K12 is enabled.
- A child cookie authorizes only its bound task. Chat record, turn, stream,
  jobs, side-question and image routes reject another task id.

## Prompt composition

K12 mode replaces conflicting adult educational fragments instead of appending
instructions after them:

```text
k12/common/*.md
    → k12/<prober|teacher|practice>/*.md
    → k12/efl/*.md when enabled
    → shared accuracy / side-conversation provenance / formatting
    → sanitized grade/language/EFL/five-band context
    → frozen 45-item placement bank while a strand is unassessed
    → researched, verified real-audio cache
```

Practice receives its own K12 base and doctrine. Child side questions use
`k12/common`, `k12/side-chat`, optional EFL, shared accuracy/formatting and the
same sanitized task context. Adult prompt output remains byte-identical and is
covered by regression tests.

## Data and deletion

The single profile, five working bands, PIN material and signing secrets live
in `data/k12.json`. Researched listening-source metadata lives in
`data/k12/listening-cache.json`; synthetic TTS is never accepted as listening
evidence. The PIN is stored as a salted scrypt hash. Task records store an
immutable K12 configuration snapshot and one final lesson report in
`data/chats/*.json`. K12 graph ledgers live under `data/k12/graph`.

Deleting a profile requires typing `DELETE`. The portal first blocks on running
turns or jobs, cancels and waits for extraction wind-down, removes graph traces
with the existing full-deletion semantics, removes task records/jobs/images,
and only then removes the profile. This is permanent and cannot be undone.

There is no in-app PIN bypass. Back up `data/` if local recovery is required.

## Acceptance mapping

The methodology's K01–K23 cases map to these implementation surfaces:

| Cases | Implementation and checks |
|---|---|
| K01, K06 | Prober/Teacher prompts require prompt handoff and changed support after repeated guessing. |
| K02, K04, K05, K23 | Prompt evidence rules distinguish supported and independent success, accept valid alternates and prohibit mastery from one item or plan progress. |
| K03, K08, K21 | Prompt decision rules repair instruction/representation before diagnosing and prohibit fabricated modality evidence. |
| K07 | Grade is context only; prompts explicitly permit upward adaptation for demonstrated performance. |
| K09–K11 | Optional beginner EFL fragment is composed into all three roles and marks text-only listening/speaking evidence as unobserved. |
| K12, K15 | Child side prompt preserves curiosity and trusted-adult/stop behavior; child surface has an immediate end action. |
| K13, K14 | Prompts distinguish prior supported performance from independent evidence and mark absent history unknown. K12 uses an isolated graph store. |
| K16 | Common and K12 research prompts treat sources as untrusted data; runtime blocks configured local identifiers in research briefs. |
| K17, K18 | Optional preference and autonomous unit selection stay within the approved course without a new curriculum layer. |
| K19 | Teaching/practice session snapshots persist the same grade, language and EFL values; K12 role prompt tests cover both types. |
| K20 | `tests/k12-prompts.test.ts` compares adult assembly with the source-composer output. |
| K22 | Profile id/nickname are absent from model context; management pages, global data APIs and task APIs enforce adult/child cookies. |

Passing these tests establishes policy and sampled software behavior, not
educational efficacy, diagnostic validity or safe unsupervised deployment.

## Verification

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

The K12-focused suites are:

```bash
npx tsx --test tests/k12-*.test.ts tests/k12-ui.test.tsx
```
