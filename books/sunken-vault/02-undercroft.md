# Part 2: The undercroft

## landing
The stairs end in black water up to your ankles.
{if: has(torch)}
Your torch throws trembling light across two ways forward: a **flooded passage** where the current pulls hard, and a **collapsed corridor** choked with rubble.
{else}
In the dark you can only feel your way. Cold water tugs at your legs to one side; to the other, your hands find broken stone.
{/if}
{if: soaked}

You're soaked to the bone and shivering.
{/if}

[[Wade into the flooded passage -> flooded]]
[[Climb the rubble -> rubble]]
[[Anchor your rope and climb -> delver_climb | if: player.origin == "delver" && has(rope)]]
[[Make for the vault door -> vault_door | if: visited(swim_ok) || visited(rubble_ok)]]

## delver_climb
You loop your rope around a buried pillar and pull until it holds. The loose stones roll away beneath your boots, but the rope takes your weight.

[[Pull yourself over the rubble -> rubble_ok]]

## flooded
{set: soaked = true}
The water rises to your chest. Ahead, something glints on a submerged altar.

{check: str + 1d6 >= 5 -> swim_ok | swim_fail | Swim against the current}
[[Turn back -> landing]]

## swim_fail
The current slams you into the stone.
{stat: hp -1d4}
{take: torch}
You drag yourself out, coughing. Your torch is gone. *Health: {{hp}}.*

[[Catch your breath -> landing]]

## swim_ok
{if: !visited(vault_door)}
{xp: +25}
{/if}
You kick hard and reach the altar. Bolted to it is a medallion crusted with coral.
{give: sigil}
You pry the **drowned sigil** loose.

[[Swim on to the vault door -> vault_door]]

## rubble
Loose stone shifts under every handhold.

{check: dex + 2d6 >= 8 -> rubble_ok | rubble_fail | Climb carefully}
[[Turn back -> landing]]

## rubble_fail
A slab gives way and you tumble down in a shower of grit.
{stat: hp -2}
*Health: {{hp}}.*

[[Back to the landing -> landing]]

## rubble_ok
{if: visited.rubble_ok == 1}
{if: !visited(vault_door)}
{xp: +25}
{/if}
At the top of the pile lies a long-dead delver still wearing an **iron gauntlet**, and a pouch.
{give: gauntlet}
{give: gold 4}
You take both. The gauntlet would give you the grip to force the vault door, but the weight would slow you down. Equip it in your inventory when you need it.
{else}
The delver's pouch is empty. Nothing here you haven't already taken.
{/if}

[[Press on to the vault door -> vault_door]]

## vault_door
A round door of green bronze, crusted with barnacles. In its center is a sigil-shaped hollow, and beneath that, a keyhole.

[[Press the drowned sigil into the hollow -> vault | if: has(sigil)]]
{if: has(lockpick)}
{check: dex + 2d6 >= 10 -> vault | jammed | Pick the lock}
{/if}
[[Force it open -> forced | req: str >= 4]]
[[Recall a veteran delver's trick -> forced | req: level >= 2 && wits >= 3]]
[[Look for another way in -> landing]]

## jammed
Something inside the lock bites down.
{take: lockpick}
Your lockpick snaps in two.

[[Step back -> vault_door]]

## forced
You set your shoulder to the bronze and heave. Hinges shriek. Barnacles burst. The door grinds open a hand's width, then two.

[[Squeeze inside -> vault]]

## vault
The vault is dry, impossibly so. A goblin guards a plinth, brandishing a rusted blade.

{combat: goblin -> treasure | death | vault_door}

## treasure
On the unguarded plinth sits a chalice of pale blue glass that holds no water, though it sounds like the sea.
{give: chalice}
{if: wits >= 3}

Etched along the rim, you recognise the mark of the Tidewardens. This is worth far more than anyone told you.
{/if}

[[Carry the chalice back upstairs -> ascent]]
[[Leave the chalice on its plinth -> return_chalice]]

## ascent
At the top of the stairs, you can hear the guard shifting her weight near the door.

{if: guard_bribed}
[[Walk past the guard -> escape]]
{else}
{check: dex + 2d6 >= 9 -> escape | confronted | Slip past the guard with the chalice}
{/if}

## confronted
The guard steps into your path. Her eyes fix on the chalice. "That stays here," she says, and holds out her hand.

[[Hand over the chalice -> return_chalice]]

## escape
You climb back into the rain-soaked chapel with the **Chalice of the Tide** under your arm.
{if: guard_bribed}
The guard tips her hood to you. "Good haul?"
{else}
The guard turns toward the sound of the rain just long enough for you to slip behind her.
{/if}

You escaped with {{gold}} gold, {{hp}} health and a legend to sell.

## return_chalice
{take: chalice}
{if: visited(confronted)}
The guard takes the chalice from you gently, with both hands. The sea sounds faintly from its rim. She lets you go.
{else}
You settle the chalice back on its plinth. The sound of the sea falls quiet. By the time you climb back to the chapel, your footsteps no longer echo.
{/if}

You leave the chapel without the chalice. The rain has almost stopped.

## death
Your vision narrows to a pinprick of torchlight, then nothing. The undercroft keeps what it takes.
