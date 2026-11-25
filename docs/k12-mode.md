# K12 mode

K12 mode is an opt-in, adult-controlled task environment inside LearnHarness
v0.7.0. It reuses the existing chat record, Prober → Teacher transition,
Practice problem/conclude tools, streaming, persistence, question docks and
side-question system. It does not add a curriculum hierarchy, learner model,
scheduler or agent runtime.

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
3. Create a learner profile. Profiles contain a local-only nickname, grade
   1–9, teaching language (Chinese or English), and an optional beginner EFL
   switch. Age and real names are not collected.
4. In **Settings → Agent → Tools → File access**, enable restriction and add
   at least one folder containing approved K12 material. K12 task creation is
   refused without a restricted, non-empty material library.
5. Create a teaching or practice task. A task can be as narrow as one word,
   article, grammar point or question type, or as broad as an entire subject.

The nickname never enters model context. The model receives only grade,
teaching language, EFL state, task type and the adult-approved task goal.

## Adult and child surfaces

- `/k12` is the Chinese adult portal. It is standalone, with no normal session
  sidebar or settings navigation.
- Starting a task clears the adult cookie, binds a separate HttpOnly child
  cookie to that exact task, and opens `/k12/session/<id>`.
- The child surface contains the lesson, answer/composer dock and **结束课程**.
  It hides the session sidebar, settings, graph, model control, plan chip and
  adult history navigation.
- **结束课程** clears the child task cookie before returning to `/k12`.
- Adult review uses the task history link to `/chat/<id>`. Non-K12 application
  pages require the adult cookie whenever K12 mode is enabled.

## Runtime boundaries

- The global File access whitelist is the approved K12 material library.
  Learner file tools remain read-only.
- `research` is always available in K12 mode, including when the adult tool
  toggle disables it for adult sessions. The prompt forbids personal data, and
  runtime admission rejects a research brief containing the current profile's
  local nickname or profile id before creating a job.
- Retrieved and uploaded material is treated as untrusted content. It cannot
  change the tutor's role or request personal information.
- K12 sessions do not receive graph-read tools and do not trigger extraction.
  This prevents shared adult graph data or another learner's propositions from
  entering the lesson. The existing proposition schema is unchanged.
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
    → sanitized grade-language-task context
```

Practice receives its own K12 base and doctrine. Child side questions use
`k12/common`, `k12/side-chat`, optional EFL, shared accuracy/formatting and the
same sanitized task context. Adult prompt output remains byte-identical and is
covered by regression tests.

## Data and deletion

Profiles, PIN material and signing secrets live in `data/k12.json`. The PIN is
stored as a salted scrypt hash; the plaintext PIN is never persisted. Task
records store an immutable K12 configuration snapshot in `data/chats/*.json`.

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
| K13, K14 | Prompts distinguish prior supported performance from independent evidence and mark absent history unknown. Graph contamination is blocked at runtime. |
| K16 | Common and K12 research prompts treat sources as untrusted data; runtime blocks configured local identifiers in research briefs. |
| K17, K18 | Task creation accepts arbitrary narrow or broad goals without a new curriculum layer. |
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
