# Part 1: The quay

## quay
{if: visited.quay == 1}
Fog sits on the harbor like wet wool. Out past the breakwater, the merchant ship *Marigold* lies on her side on the rocks, her hold already picked clean.

Last night the lamp at Gull Point went dark. The magistrate blames the keeper, old Tamsin Hale, and has promised to hang her at dawn for drunkenness and the wreck. You are **{{player.name}}**, and you don't believe a word of it.
{else}
You're back on the quay. Gulls argue over fish heads by the harbor steps.
{/if}

{if: hours <= 0}
The church bell tolls six. The fog turns grey with dawn. Your time is up.

[[Go to the magistrate's hall -> magistrate]]
{else}
**{{hours}} {if: hours == 1}hour{else}hours{/if} until dawn.** Each place you visit costs an hour.

[[Row out to the lighthouse at Gull Point -> lighthouse]]
[[Visit the chandlery -> chandlery]]
[[Walk the salvage docks -> docks]]
[[Call on Corwin Vell's counting house -> counting_house | if: visited(chandlery) || visited(docks)]]
[[Go to the magistrate now -> magistrate]]
{/if}

## lighthouse
{stat: hours -1}
The lighthouse smells of soot and brine. Tamsin Hale sits in chains on the bottom step, guarded by a bored bailiff.
{if: talked_tamsin}

Tamsin looks up. "Back again? Then you believe me."
{/if}

[[Ask Tamsin what happened -> tamsin | if: !talked_tamsin]]
[[Climb to the lamp room -> lamp_room | if: !has(watered_oil)]]
[[Row back to the quay -> quay]]

## tamsin
{set: talked_tamsin = true}
"I haven't touched a drop in eleven years," Tamsin says, and her steady hands make you believe it. "A new oil came yesterday morning. Paid for, the carter said, by a friend of the harbor. I filled the lamp at dusk. By midnight it was spitting like a wet cat, and then it died."

She leans closer. "Ask who paid for that oil."

[[Climb to the lamp room -> lamp_room | if: !has(watered_oil)]]
[[Row back to the quay -> quay]]

## lamp_room
The great lamp is cold. A film of something cloudy clings to the bottom of the reservoir.

[[Recognise the cloudy layer at once -> lamp_found | req: wits >= 5]]
{check: wits + 2d6 >= 9 -> lamp_found | lamp_missed | Examine the reservoir}

## lamp_found
{if: !has(watered_oil)}
{give: watered_oil}
{/if}
You tip a little into a vial. It separates as you watch: oil on top, a thick layer of seawater beneath. Nobody could keep a flame alive on this.

[[Climb down -> lighthouse_exit]]

## lamp_missed
{stat: hours -1}
Soot, wax and seawater all look the same by lantern light. You lose an hour scraping the reservoir before you're sure what you're looking at.
{give: watered_oil}
The oil is cut with seawater. *That cost you time.*

[[Climb down -> lighthouse_exit]]

## lighthouse_exit
{if: !talked_tamsin}
Tamsin watches you go by. "Find who paid for the oil," she calls after you.
{set: talked_tamsin = true}
{/if}

[[Row back to the quay -> quay]]
