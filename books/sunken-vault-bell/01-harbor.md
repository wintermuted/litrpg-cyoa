# Part 1: The flooded harbor

## harbor

Seven nights after you climbed out of the drowned chapel, the tide still hasn't gone out. Saltmere's lower streets are canals now. Every hour, from somewhere beneath the chapel, a bell tolls, and with every toll the water climbs another finger's width up the harbor wall.

{if: has(chalice)}
The **Chalice of the Tide** hums in your pack in time with the bell. Magister Orlo, a collector of drowned relics, has been asking after you in every tavern on the quay.
{else}
{if: chalice_fate == "surrendered"}
The chapel guard kept the chalice you handed her. Word on the quay is that she hasn't slept since the bell began.
{else}
Two nights ago someone went down into the open vault and took the chalice from the plinth where you left it. Nessa's salvage cloth is gone from the chapel, and so is Nessa.
{/if}
{/if}

[[Meet Magister Orlo at the Gull & Lantern -> collector | if: has(chalice)]]
[[Find the chapel guard -> maren]]
[[Track down Nessa -> nessa | if: chalice_fate == "returned" && !has(chalice)]]
[[Wade up to the chapel -> chapel | req: has(chalice)]]

## collector

Magister Orlo has the best table in the Gull & Lantern, the only one still above the waterline. He doesn't look at you. He looks at your pack.

"Twenty gold," he says. "Today. Tomorrow I may not need it. Tomorrow there may be no Saltmere to leave."
{if: wits >= 3}

You notice the trunk packed under his table and the boat ticket tucked in his hatband. Whatever the chalice does, he means to be far away when it stops.
{/if}

[[Sell him the chalice -> sold]]
[[Keep it -> harbor]]

## sold

{take: chalice}
{give: gold 20}
Orlo counts out twenty gold without hurrying and wraps the chalice in velvet. By nightfall his boat is a lantern on the horizon.

Behind you the bell tolls again, and the water climbs. You leave Saltmere with {{gold}} gold and the sound of the sea in your ears.

## maren

{if: npc.maren < 0}
The chapel guard is stacking sandbags against the chapel doors. When she sees you, her hand goes to her spear. "Thief," she says. "You walked the chalice out under my nose, and now the sea wants it back."
{else}
The chapel guard is stacking sandbags against the chapel doors. She pushes back her hood. Her name is Maren, she tells you, and she is the last of the Tidewardens.
{/if}
{if: npc.maren >= 3}

"You carried the charter," she says. "You know what we were. When you reach the bell, its keeper will still be on watch. Tell it the tide is kept, and it will let you pass."
{/if}
{if: chalice_fate == "surrendered" && !has(chalice)}

"I have the chalice," she says, "but these knees won't swim to the bell. I'll give it to someone I trust."

[[Ask for the chalice -> maren_gives | req: npc.maren >= 2]]
{/if}
[[Help her with the sandbags -> sandbags | if: !helped_maren]]
[[Back to the harbor -> harbor]]

## sandbags

The sacks are sodden and heavy, and the water keeps finding the gaps.

{check: str + 1d6 >= 5 -> sandbags_ok | sandbags_fail | Haul the sandbags}
[[Leave her to it -> maren]]

## sandbags_fail

A sack splits across your chest and drops you into the flood.
{stat: hp -1}
_Health: {{hp}}._

[[Try again -> sandbags]]

## sandbags_ok

{if: !helped_maren}
{set: helped_maren = true}
{set: npc.maren = npc.maren + 1}
{/if}
Together you wedge the last sack into place. The chapel doors hold. Maren wipes her brow with the back of her glove. "Not bad," she says, "for a vault thief."

[[Back to Maren -> maren]]

## maren_gives

{give: chalice}
She unwraps the chalice from an oilcloth and puts it in your hands. "Ring it," she says. "Don't sell it."

[[Back to the harbor -> harbor]]

## nessa

Nessa has holed up in a boathouse at the end of the flooded salvage yard. A broad-shouldered oarsman sits on the step with a boathook across his knees.

"She's not buying today," he says. "Only selling. And Orlo's already made an offer."

[[Buy the chalice back -> nessa_buy | req: gold >= 6]]
{check: wits + 1d6 >= 6 -> nessa_talk | nessa_scorn | Convince Nessa the sea will take Saltmere}
[[Pick the boathouse's back lock -> nessa_sneak | if: has(lockpick)]]
[[Bring Maren to vouch for you -> nessa_maren | if: npc.maren >= 2]]
[[Fight past the oarsman -> nessa_fight]]
[[Back to the harbor -> harbor]]

## nessa_buy

{take: gold 6}
{give: chalice}
Nessa counts your coins twice. "Orlo offered more," she says, "but Orlo's leaving." She hands you the chalice through the window.

[[Back to the harbor -> harbor]]

## nessa_talk

{give: chalice}
You tell her what the bell is, and what the water will do when it reaches the chapel. Nessa listens, then looks at the high-water mark on her own boathouse wall. She passes the chalice out without a word.

[[Back to the harbor -> harbor]]

## nessa_scorn

"Nice speech," Nessa calls from inside. "Come back with coin."

[[Back -> nessa]]

## nessa_sneak

The back of the boathouse sits half in the water. Its lock is old and swollen with salt.

{check: dex + 2d6 >= 8 -> nessa_stolen | nessa_caught | Slip in while she argues with the oarsman}
[[Think better of it -> nessa]]

## nessa_stolen

{give: chalice}
The lock gives. The chalice is in a crate of salvage, wrapped in a sail. You're back in the water before anyone turns around.

[[Back to the harbor -> harbor]]

## nessa_caught

{take: lockpick}
{stat: hp -2}
The pick snaps in the lock, and the oarsman's boathook catches you across the back. _Health: {{hp}}._

[[Retreat to the front -> nessa]]

## nessa_maren

{give: chalice}
Maren plants her spear on Nessa's step. "That belongs to the Tidewardens," she says, "and so does this town." Nessa looks at the spear for a long moment, then hands the chalice to you, not to her.

[[Back to the harbor -> harbor]]

## nessa_fight

The oarsman stands and lifts his boathook.

{combat: oarsman -> nessa_won | drowned | nessa}

## nessa_won

{give: chalice}
The oarsman goes over the side with a splash. Nessa throws the chalice out the window before you can reach the door. "Take it," she says. "It hasn't stopped humming since I stole it."

[[Back to the harbor -> harbor]]
