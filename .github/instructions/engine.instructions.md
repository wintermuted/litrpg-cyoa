---
applyTo: 'packages/engine/**'
---

- Keep rules independent of browser APIs. Route in-game randomness through the seeded RNG, including debug dice paths, so save/Undo and seeded replays remain reproducible.
- When changing persisted state, check older saves and Undo snapshots. Put regression cases in the nearest existing engine test.
