# Part 1: The drowned chapel

## chapel
Rain hammers the broken roof of the chapel. Somewhere below, water drips into deep places.

You are **{{player.name}}**, with {{gold}} gold to your name{if: has(torch)} and a torch that won't last forever{/if}.

A stairwell spirals down into the dark. Beside it, a hooded guard leans on a rusted spear.

[[Approach the guard -> guard]]
[[Browse Nessa's salvage -> merchant]]
[[Search the pews -> pews | if: !visited(pews)]]
[[Head for the stairs -> stairs]]
[[Take the smugglers' chute -> smuggler_chute | if: player.origin == "smuggler"]]

## merchant
Under a dry patch of roof, Nessa has spread salvaged supplies on a sailcloth.
"Coins only. I'll buy back anything on the cloth, but the chalice is your trouble."

{shop: salvage}

[[Return to the chapel -> chapel]]

## smuggler_chute
Behind the font, a stone turns on its edge. You remember throwing sacks of untaxed salt down this chute. It still smells of brine.

[[Slide down to the undercroft -> landing]]

## pews
You run your hands along the rotted pews.
{give: lockpick}
Wedged beneath a kneeler you find a **lockpick**. Someone came this way before you, and didn't come back for it.

[[Return to the stairwell -> chapel]]

## guard
{if: guard_bribed}
"You've paid," the guard says. "Go on, then. Mind the water."
{else}
{if: visited.guard > 1}
"Back again?" the guard grunts. "The toll hasn't changed."
{else}
The guard lifts her hood. "The vault's sealed by order of the bishop. Nobody goes down without paying the toll. Three gold."
{/if}
{/if}

{if: !guard_bribed}
[[Pay the toll -> bribe | req: gold >= 3]]
{check: wits + 1d6 >= 6 -> talk_success | talk_fail | Talk your way past}
[[Invoke the Tidewardens' charter -> charter_passage | if: player.origin == "scholar" && has(charter)]]
{/if}
[[Walk away -> chapel]]

## charter_passage
The guard cannot read the charter, but she can read a wax seal. You point out the clause granting scholars passage and wait for her to lower the spear.
{set: guard_bribed = true}

[[Head for the stairs -> stairs]]

## bribe
{take: gold 3}
{set: guard_bribed = true}
She bites one of the coins, then pockets all three. "Pleasure doing business."

[[Head for the stairs -> stairs]]

## talk_success
You spin a tale about the bishop's nephew, a lost signet ring and a generous reward. Halfway through, she waves a hand.
{set: guard_bribed = true}
"Fine. Fine! Just stop talking."

[[Head for the stairs -> stairs]]

## talk_fail
She laughs so hard her spear rattles. "Nice try."

[[Back -> guard]]

## stairs
{if: guard_bribed}
The guard steps aside as you reach the stairwell.

[[Descend -> landing]]
{else}
The guard's spear swings down to bar the way.

{check: dex + 2d6 >= 9 -> landing | caught | Slip past while she's distracted}
[[Talk to the guard -> guard]]
[[Step back -> chapel]]
{/if}

## caught
The butt of her spear catches you square in the ribs.
{stat: hp -2}
You stagger back into the nave, wheezing. *Health: {{hp}}.*

[[Pick yourself up -> chapel]]
