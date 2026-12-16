# Kids' Adventures roadmap

Tracking issue: [#83](https://github.com/wintermuted/litrpg-cyoa/issues/83)

## Goal

Add a separate kids' entry point (`#/kids`) to the reader. Children practice spelling and basic math
as part of LitRPG adventures. The adventures keep branching stories, items and discoveries, but a
wrong answer never costs health or blocks the story.

## Principles

- **Reuse the platform.** Kids' books use the existing book format, engine and reader, and opt in with
  `audience: kids` in `book.yaml`.
- **Answers, not dice.** Learning interactions are separate from skill checks. A wrong answer gets a
  specific hint and a retry. After a few tries, a character demonstrates the answer and the story
  continues.
- **Child-friendly play.** Short passages, large controls, and the existing text-size and spacing
  settings.
- **Private by design.** An adult picks a skill level (no age entry). Kids mode has no accounts or
  analytics and never stores answers. In the pilot, only story progress and skill level are stored on
  the device. The one planned exception is F9: an opt-in, easy-to-clear summary of skills practiced,
  kept on the device. It records skills, not answers.

## Phase 1: Pilot

One 5–10 minute adventure covering phonetic (CVC) words and addition and subtraction within 10.
The key test: can a child use a hint and get back to exploring without an adult explaining the
interface?

### F1. Kids entry point and bookshelf: [#84](https://github.com/wintermuted/litrpg-cyoa/issues/84)

| Task                                           | Issue                                                       | Depends on |
| ---------------------------------------------- | ----------------------------------------------------------- | ---------- |
| T1.1 Add `audience: kids` field to book.yaml   | [#85](https://github.com/wintermuted/litrpg-cyoa/issues/85) |            |
| T1.2 Add `#/kids` route and kids bookshelf     | [#86](https://github.com/wintermuted/litrpg-cyoa/issues/86) | #85        |
| T1.3 Build simplified kids play view           | [#87](https://github.com/wintermuted/litrpg-cyoa/issues/87) | #86        |
| T1.4 Add Kids' Adventures link to the main app | [#88](https://github.com/wintermuted/litrpg-cyoa/issues/88) | #86        |

### F2. Learning interactions in the story format and engine: [#89](https://github.com/wintermuted/litrpg-cyoa/issues/89)

| Task                                                         | Issue                                                       | Depends on |
| ------------------------------------------------------------ | ----------------------------------------------------------- | ---------- |
| T2.1 Define `spell` and `math` directive syntax              | [#90](https://github.com/wintermuted/litrpg-cyoa/issues/90) |            |
| T2.2 Parse and validate learning directives at build time    | [#91](https://github.com/wintermuted/litrpg-cyoa/issues/91) | #90        |
| T2.3 Implement hint, retry and reveal outcomes in the engine | [#92](https://github.com/wintermuted/litrpg-cyoa/issues/92) | #91        |
| T2.4 Support learning interactions in the coverage checker   | [#93](https://github.com/wintermuted/litrpg-cyoa/issues/93) | #92        |
| T2.5 Add engine tests for learning interactions              | [#94](https://github.com/wintermuted/litrpg-cyoa/issues/94) | #92        |

### F3. Kids interaction UI: [#95](https://github.com/wintermuted/litrpg-cyoa/issues/95)

| Task                                       | Issue                                                         | Depends on |
| ------------------------------------------ | ------------------------------------------------------------- | ---------- |
| T3.1 Build-a-word letter tile component    | [#96](https://github.com/wintermuted/litrpg-cyoa/issues/96)   | #90        |
| T3.2 Count-and-answer component            | [#97](https://github.com/wintermuted/litrpg-cyoa/issues/97)   | #90        |
| T3.3 Hint, retry and reveal feedback flow  | [#98](https://github.com/wintermuted/litrpg-cyoa/issues/98)   | #92        |
| T3.4 Accessibility for kids interactions   | [#99](https://github.com/wintermuted/litrpg-cyoa/issues/99)   | #96, #97   |
| T3.5 Component tests for kids interactions | [#100](https://github.com/wintermuted/litrpg-cyoa/issues/100) | #98        |

### F4. Pilot adventure, The Lantern Library: [#101](https://github.com/wintermuted/litrpg-cyoa/issues/101)

| Task                                                       | Issue                                                         | Depends on    |
| ---------------------------------------------------------- | ------------------------------------------------------------- | ------------- |
| T4.1 Prototype Lantern Library scene with existing choices | [#102](https://github.com/wintermuted/litrpg-cyoa/issues/102) |               |
| T4.2 Write The Lantern Library adventure                   | [#103](https://github.com/wintermuted/litrpg-cyoa/issues/103) | #92, #96, #97 |
| T4.3 Curate word lists and number ranges per skill level   | [#104](https://github.com/wintermuted/litrpg-cyoa/issues/104) | #103          |
| T4.4 Playtest The Lantern Library                          | [#105](https://github.com/wintermuted/litrpg-cyoa/issues/105) | #103          |

**Prototype findings (#102):**

- Ordinary choices could model an answer-specific first hint, an immediate retry or an opt-in
  demonstration, and a demonstration after a second miss.
- Correct and demonstrated outcomes rejoin the same exploration choices without a penalty.
- The tradeoff was duplicated answer choices and retry routing for each hint. The pilot should keep
  the immediate retry and shared continuation, and move that plumbing into the exercise component.
- These are authoring and flow findings. Whether children can recover without help still needs
  playtesting in #105.

### F5. Adult skill level and privacy: [#106](https://github.com/wintermuted/litrpg-cyoa/issues/106)

| Task                                             | Issue                                                         | Depends on |
| ------------------------------------------------ | ------------------------------------------------------------- | ---------- |
| T5.1 Add adult-facing skill-level picker         | [#107](https://github.com/wintermuted/litrpg-cyoa/issues/107) | #86        |
| T5.2 Enforce minimal local storage for kids mode | [#108](https://github.com/wintermuted/litrpg-cyoa/issues/108) | #92        |
| T5.3 Document kids mode and privacy in README    | [#109](https://github.com/wintermuted/litrpg-cyoa/issues/109) | #108       |

## Phase 2 and later

These are tracked as feature issues and will be broken into tasks once the pilot is complete.

| Feature                                                                               | Issue                                                         |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| F6. Read-aloud audio for words and prompts                                            | [#110](https://github.com/wintermuted/litrpg-cyoa/issues/110) |
| F7. Expanded spelling and math skills (sight words, digraphs, within 20, place value) | [#111](https://github.com/wintermuted/litrpg-cyoa/issues/111) |
| F8. More kids adventures and a kids campaign                                          | [#112](https://github.com/wintermuted/litrpg-cyoa/issues/112) |
| F9. Local grown-up summary of skills practiced                                        | [#113](https://github.com/wintermuted/litrpg-cyoa/issues/113) |

## Suggested order

```mermaid
flowchart LR
  T41["#102 Choice prototype"]
  T11["#85 audience field"] --> T12["#86 kids route"] --> T13["#87 play view"]
  T12 --> T14["#88 entry link"]
  T12 --> T51["#107 skill level"]
  T21["#90 directive syntax"] --> T22["#91 parse/validate"] --> T23["#92 hint/retry/reveal"]
  T21 --> T31["#96 letter tiles"]
  T21 --> T32["#97 count-and-answer"]
  T23 --> T24["#93 coverage"]
  T23 --> T25["#94 engine tests"]
  T23 --> T33["#98 feedback flow"]
  T31 & T32 --> T34["#99 accessibility"]
  T33 --> T35["#100 component tests"]
  T23 --> T52["#108 storage"] --> T53["#109 privacy docs"]
  T23 & T31 & T32 --> T42["#103 Lantern Library"]
  T42 --> T43["#104 word lists"]
  T42 --> T44["#105 playtest"]
```

The diagram includes every pilot task and matches the dependencies in the tables above.

Issues are labelled `kids-mode` plus `feature` or `task`. Child tasks are linked to their feature as
GitHub sub-issues, and features are sub-issues of the tracking issue.
