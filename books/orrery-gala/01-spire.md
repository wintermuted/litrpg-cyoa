# The Brass Spire

## gates
{if: visited.gates == 1 && plans_ending == "grabbed"}
{stat: alarm +1}
{/if}
The night of the gala, the Brass Spire is lit from its steps to its weathervane. Carriages queue in the square below, and music spills from the ballroom windows. At the very top, under a glass dome, the Archon's orrery turns. Its heart is a gear of gold and sapphire the size of your fist.

{if: plans_ending == "grabbed"}
Since the break-in at the architect's house, there are twice as many guards on the steps as there should be.
{/if}
{if: market_ending == "fleeced"}
Jory Rook is loitering by the fountain with the glasscutter that should have been yours. He grins and tips his hat.
{/if}

[[Present your invitation at the front steps -> ballroom | if: has(invitation)]]
[[Go round to the servants' gate, where Venn is on duty -> servants | if: sergeant_ending == "turned" || sergeant_ending == "squeezed"]]
[[Climb to the skylight marked on the plans -> roof | if: has(floorplan)]]
{check: dex + 2d6 >= 10 -> gallery | caught | Scale the outer wall}

## ballroom
The steward reads the baroness's name off your invitation and bows you in. You take a glass of something sparkling, compliment three strangers on their masks and drift toward the back stair.

[[Slip away toward the orrery hall -> gallery]]

## servants
Venn is alone at the servants' gate, with a ring of keys at her belt.
{if: npc.venn >= 1}
"Side door's open," she murmurs. "You'll be in the orrery hall before the next waltz."

[[Follow Venn up the back stair -> hall]]
{else}
She won't meet your eye, and her hand keeps straying to the whistle on her collar.

[[Follow Venn up the back stair -> betrayed]]
[[Something's wrong. Go back to the square -> gates]]
{/if}

## roof
The plans were right: a narrow maintenance skylight sits above the orrery hall, unlocked so the clockmakers can oil the works. Nobody guards a door nobody remembers.

[[Drop into the orrery hall -> hall]]

## gallery
A long gallery of ticking clocks leads to the orrery hall.
{if: alarm >= 1}
The captain of the Spire Guard is standing at the hall doors himself.

[[Fight your way past the captain -> captain_fight]]
{else}
A single warden stands at the hall doors, stifling a yawn.

[[Fight your way past the warden -> warden_fight]]
{/if}

## warden_fight
{combat: warden -> hall | caught | fled}

## captain_fight
{combat: captain -> hall | caught | fled}

## hall
The orrery fills the hall: planets of brass and enamel on long arms, turning around a sun of gold. Its heart sits under a glass case with a lock no bigger than a thumbnail.

[[Score the case with the diamond glasscutter -> prize | if: has(glasscutter)]]
{check: wits + 2d6 >= 10 -> prize | smashed | Pick the lock on the case}
[[Put your elbow through the glass -> smashed]]

## smashed
{stat: alarm +1}
Glass rains across the marble. Somewhere below, a bell starts ringing.

[[Grab the orrery's heart -> prize]]

## prize
{if: !has(orrery_heart)}
{give: orrery_heart}
{/if}
The heart comes free with a soft click, and the planets slow and stop around you.
{if: alarm == 0}
Nobody has noticed a thing.

[[Walk out with the departing guests -> ghost]]
{else}
Boots thunder on the stairs below.

{check: dex + 2d6 >= 9 -> escape | caught | Run for the rooftops}
{/if}

## ghost
You leave with a crowd of tipsy nobles and hail a carriage in the square. By the time anyone notices that the orrery has stopped, you are three wards away with the heart in your pocket.

## escape
You go out over the rooftops with half the Spire Guard behind you, and lose them in the chimneys of the Copper Ward. You have the heart. You also have a price on your head, and you will need to leave the city by morning.

## betrayed
Halfway up the back stair, Venn blows her whistle. Guards pour out of the side passages. "You should have asked nicely," she says, as they put you in irons.

## fled
You run before the fight turns against you and drop into the river from the Spire's water gate. The orrery keeps turning without you.

## caught
{if: sergeant_ending == "turned"}
Venn sees them marching you out and turns away before anyone can connect her to you. At least she is safe.
{/if}
The Spire Guard puts you in irons in front of half the city's nobility. The Archon himself comes down to watch.
