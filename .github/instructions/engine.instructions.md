---
applyTo: 'packages/engine/**'
---

- Keep rules independent of browser APIs. Route in-game randomness through the seeded RNG, including debug dice paths, so save/Undo and seeded replays remain reproducible.
- A valid forced die roll changes the displayed result, not RNG progression: it must consume exactly one draw, just like an ordinary roll. Check this by starting two RNGs from the same seed, taking one forced and one ordinary roll, and comparing their resulting state. Resume both states without overrides to check that the next roll still matches.
- When changing persisted state, check older saves and Undo snapshots. Put regression cases in the nearest existing engine test.
