# Part 2: The Tide Bell

## chapel

The chapel nave is a black pool. The undercroft stairs are gone under the water, and every toll of the bell sends rings across it. The chalice in your pack answers, louder now.
{if: has(torch)}

Your torch shows a bronze grate behind the font, crusted with coral, with a hollow the size of a medallion at its center.
{/if}

[[Dive down the drowned stairwell -> dive]]
[[Press the drowned sigil into the sea gate -> sea_gate | if: has(sigil)]]
[[Lower your rope down the bell shaft -> bell_shaft | if: has(rope)]]
[[Take the smugglers' chute -> chute | if: player.origin == "smuggler"]]
[[Back to the harbor -> harbor]]

## dive

The cold closes over your head. The current through the undercroft pulls hard toward the sea.

{check: str + 1d6 >= 6 -> bell_cave | dive_fail | Swim down through the undercroft}
[[Climb back out -> chapel]]

## dive_fail

The current slams you against the stairwell and spits you back up into the nave.
{stat: hp -2}
_Health: {{hp}}._

[[Haul yourself out -> chapel]]

## sea_gate

The sigil fits the hollow in the grate. Something old turns over inside the wall, and the sea gate grinds open on a stair the Tidewardens kept dry for themselves.

[[Follow the dry stair down -> bell_cave]]

## bell_shaft

Beside the bell tower, a stone shaft drops straight into the sea cave. You knot your rope to the tower's iron ring and climb down hand over hand.

[[Drop into the cave -> bell_cave]]

## chute

The smugglers' chute is flooded to within a hand of its roof. You remember the air pocket halfway down, take a breath and let the water carry you.

[[Surface in the sea cave -> bell_cave]]

## bell_cave

The sea cave beneath the chapel is wide and green. From its roof hangs the **Tide Bell**, bronze like the vault door, tolling by itself over a black pool.

Between you and the bell, something rises from the water: a Tidewarden in rotted oilskins, drowned long ago and still on watch.

[[Fight the drowned warden -> warden_fight]]
[[Hold up the Tidewarden charter -> charter_oath | if: has(charter)]]
[[Tell it the tide is kept -> warden_words | if: npc.maren >= 3]]

## warden_fight

The warden lifts a boathook black with age.

{combat: drowned_warden -> bell | drowned | chapel}

## charter_oath

You hold up the charter and its seal. The warden bends closer, as if reading. Then it steps back into the pool and is gone.

[[Approach the bell -> bell]]

## warden_words

"The tide is kept," you say. The warden goes still. It bows its head, and sinks.

[[Approach the bell -> bell]]

## bell

The Tide Bell hangs low enough to touch. When you lift the chalice, the bell falls silent mid-toll, as if waiting. The chalice is no longer humming. It is listening.

[[Fill the chalice from the pool and pour it over the bell -> bell_rung]]
[[Kneel and swear the Tidewardens' oath -> warden | if: npc.maren >= 2 || has(charter)]]

## bell_rung

{take: chalice}
The seawater runs over the bronze, and the bell rings once, low and long. The chalice dissolves in your hand like salt. Above you, for the first time in a week, you hear the tide going out.
{if: npc.maren >= 2}

Maren is waiting on the chapel steps when you climb out. She doesn't say anything. She just takes off her hood and lets the sun on her face.
{else}

By the time you climb back to the chapel, the streets are draining and nobody knows who to thank.
{/if}

## warden

You kneel on the wet stone and say the words of the oath. The bell answers, and the sea answers the bell. The tide goes out, and the chalice stays warm in your hands.
{if: npc.maren >= 2}

Maren climbs down the dry stair at dawn to find you sitting by the pool. "Well," she says. "That makes two of us."
{else}

Nobody in Saltmere knows there is a Tidewarden again. The sea knows.
{/if}

## drowned

The water closes over you, cold and patient. Somewhere above, the bell tolls on.
