# K12 Autonomous English V1

**Status:** Approved product specification
**Baseline:** `k12-freeze-2026-11-25`

## Product behavior

The child and parent do not choose curriculum content. The child clicks
"开始今天的课程", may optionally enter a study preference, and the tutor
selects the next useful English work from the approved materials.

The first complete run performs a cross-grade placement across five strands:
vocabulary, grammar, reading, writing, and listening. Placement may span
multiple lessons. A completed strand may start teaching immediately while
other strands remain under assessment. Speaking is out of scope.

Each completed placement is stored only as a grade band from 1 to 9. The tutor
chooses the exact unit at runtime and reports the units actually used.

## Teaching loop

- Every child request receives a response followed by the next question or
  activity. The only exception is an explicit request to stop.
- A course continues across units until the child stops or 30 minutes elapse.
- The tutor may briefly jump to prerequisite units for one or two exchanges.
- The tutor may lower difficulty at any time.
- Content may mix strands, but every assessment item has one principal target;
  at most one clearly separable secondary target may also receive evidence.
- Language difficulty may cross grades. Content themes remain appropriate to
  the learner's chronological grade.
- The child sees feedback during the lesson. One consolidated summary is
  produced when the lesson ends.

## Persistence

- V1 has one learner profile with grade, teaching language, and EFL setting.
- The profile stores one current grade band per strand, its basis, update time,
  and provenance: model, parent correction, or placement.
- Exact unit progress is not a global cursor. The tutor infers it from lesson
  summaries and the K12 cognitive graph.
- Every lesson summary records stop reason, visited unit IDs and names, evidence
  by strand, uncertainty, and the next useful work.
- The K12 cognitive graph is independent from the adult graph and is not split
  by child.
- The parent does not observe live. Afterward the parent can read the summary,
  complete transcript, current strand bands, and correct or reset a band.

## Placement and content

- The placement item bank is original, frozen, and aligned with Beijing public
  examination item formats. Existing PEP one-year-start materials and unit order
  remain the teaching curriculum.
- A scored item cannot be invented or have its answer key changed at runtime.
- The model selects items, explains evidence, and chooses adaptive follow-ups.
- Listening resources are researched on demand from the web and validated
  against official or authorized educational sources with exact unit,
  exercise, page, track, or timestamp locators.
- K12 research has a keyless public-web discovery fallback when no search API
  key is configured; every candidate page and recording must still be fetched
  and verified.
- The tutor caches verified source metadata and re-searches when a link fails.
  Synthetic TTS and anonymous unverifiable uploads are never accepted.

## Safety and authority

- Adult PIN and child-session isolation remain in force.
- Research is subject-only and never contains the profile nickname or ID.
- A stop or distress signal ends ordinary teaching immediately.
- The model never claims to have observed speaking, pronunciation, or capability
  that the available modality could not measure.
- The 30-minute cap is a runtime guard, not a claim that every child should work
  for 30 minutes.

