# The architect's drafting house

## drafting_house
The Archon's gala is three nights off, and the clockwork orrery at its heart sits under glass at the top of the Brass Spire. Nobody knows the Spire better than the woman who built it.

Ilda Morrow's drafting house leans over a lane in the Copper Ward. Her lamp went out an hour ago. A skylight on the roof stands propped open for the heat, and the back door is held by a single iron bar.

{check: dex + 2d6 >= 9 -> skylight | slipped | Climb the drainpipe to the skylight}
[[Knock as a courier with a sealed letter for the architect -> courier | if: player.origin == "forger"]]
[[Force the back door -> back_door]]

## skylight
You drop onto a drafting table without spilling a single inkpot. The Spire's plans hang from a line like washing: twelve sheets, every stair and flue.

[[Copy them by the light of a shuttered lamp -> copied | req: wits >= 2]]
[[Roll up the originals and go -> grabbed]]

## courier
The apprentice who answers the door reads your forged letter, yawns and lets you wait in the drafting room while he fetches his mistress. She takes a long time to wake. The Spire's plans hang right in front of you.

[[Copy them while you wait -> copied]]
[[Roll up the originals and go -> grabbed]]

## slipped
{stat: hp -2}
The gutter gives way under your boot. You land in the lane hard enough to rattle your teeth, and somewhere a dog starts barking.

[[Try the back door instead -> back_door]]
[[Give up for tonight -> driven_off]]

## back_door
The bar gives with a crack like a pistol shot. Lamps flare in the windows next door, and the ward's watchman comes running with his cudgel out.

{combat: watchman -> grabbed | beaten | driven_off}

## beaten
{stat: hp = 3}
The watchman leaves you in the gutter with a split lip and a warning.

[[Limp home -> driven_off]]

## copied
{if: !has(floorplan)}
{give: floorplan}
{/if}
You copy every sheet, hang the originals back on their line and leave the way you came. Ilda Morrow will wake up to a drafting room exactly as she left it.

## grabbed
{if: !has(floorplan)}
{give: floorplan}
{/if}
You stuff the plans inside your coat and run. By morning the whole Copper Ward is talking about the break-in, and the Spire Guard will have heard too.

## driven_off
{if: visited(beaten)}
You never got past the watchman.
{else}
You walk away before the whole ward wakes up.
{/if}
The plans stay where they are. You will have to find another way into the Spire.
