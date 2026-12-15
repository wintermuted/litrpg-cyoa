# The architect's drafting house

## drafting_house
The Archon's gala is three nights off, and the clockwork orrery at its heart sits under glass at the top of the Brass Spire. Nobody knows the Spire better than the woman who built it.

Ilda Morrow's drafting house leans over a lane in the Copper Ward. Her lamp went out an hour ago. A skylight on the roof stands propped open for the heat, and the back door is held by a single iron bar. Through the window you can see the Spire's plans hanging from a line like washing: twelve sheets, every stair and flue.

{check: dex + 2d6 >= 9 -> copied | driven_off | Climb the drainpipe to the skylight}
[[Knock as a courier with a sealed letter for the architect -> copied | if: player.origin == "forger"]]
{check: str + 2d6 >= 8 -> grabbed | driven_off | Force the back door}

## copied
{if: !has(floorplan)}
{give: floorplan}
{/if}
By the light of a shuttered lamp you copy every sheet, then hang the originals back on their line. Ilda Morrow will wake up to a drafting room exactly as she left it.

## grabbed
{if: !has(floorplan)}
{give: floorplan}
{/if}
The bar gives with a crack like a pistol shot. You tear the plans off their line, stuff them inside your coat and run. By morning the whole Copper Ward is talking about the break-in, and the Spire Guard will have heard too.

## driven_off
{stat: hp -2}
Lamps flare in the windows next door, and the ward's watchman comes running with his cudgel out. You get away with a bruised shoulder and nothing else. The plans stay where they are. You will have to find another way into the Spire.
