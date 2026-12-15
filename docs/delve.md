# Delve

Open **Delve** from Battler, or share a link like `#/delve?seed=42`. The seed
determines the rooms and opponents; repeating the same actions also repeats the
rolls. A shared link contains only the seed, not your progress.

On each of the first four floors, choose between a fight and another room: a
supply cache, campfire, merchant, or trapped coffer. Each of those alternatives
appears once per run. You can walk away from the coffer without attempting the
check. On the fifth floor, choose how to prepare before fighting the guardian.
Health, items, and gold carry across floors; you can drink healing potions
outside combat, too. There is no fleeing, and running out of health ends the run.

This browser saves one run after each move, including mid-fight. Return to Delve
or open the saved seed to resume. Opening a different seed does not replace your
current run until you start it. The summary shows depth reached, enemies
defeated, and gold found (excluding starting gold and before subtracting
purchases). The records count finished and cleared runs and rank the best
by clear, then depth, enemies defeated, and gold found. Delve uses separate
storage from Battler records, book saves, and campaign progress.

## Daily Delve

Open **Daily Delve** from Battler. Everyone gets the same seed for a given UTC
date, and the next challenge starts at midnight UTC. An unfinished run stays
resumable after midnight under its original date and seed. After finishing,
retry the same day's challenge or, if the date has changed, start today's.

The browser keeps one Daily Delve save and a personal best for that challenge
date, ranked the same way as ordinary Delve. Starting a new date replaces the
previous daily save and best. Daily Delve never changes ordinary Delve progress
or records.

The reader generates a single `BookDef` from the seed in `delve.ts`. Rooms are
passage templates, opponents come from the stock bestiary, and the engine
handles combat, checks, shops, and effects. The generated dungeon and saved
state use the same seed but independent RNG streams, so actions never change
the layout. Bump `DELVE_VERSION` if dungeon generation changes incompatibly.
