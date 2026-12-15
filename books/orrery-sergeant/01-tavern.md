# The Lamplighter's tavern

## tavern
Sergeant Oda Venn of the Spire Guard drinks alone in the back corner of the Lamplighter, still in her brass-buttoned coat. She'll be on the servants' gate the night of the gala. Everyone in the tavern also knows she owes forty crowns to Gorse the moneylender, that she's five short of this week's payment, and that Gorse's collector has started waiting outside her sister's door.

Gorse's runner is at the bar with Venn's marker in his pocket, waiting for the week's money.

{shop: runner}
[[Hand Venn her marker, paid for the week -> turned | if: has(marker)]]
{if: !has(marker)}
{check: str + 2d6 >= 9 -> turned | rebuffed | Go and have a word with the collector}
{check: wits + 2d6 >= 10 -> squeezed | rebuffed | Let her know what happens to guards with debts}
{/if}
[[Leave her to her drink -> rebuffed]]

## turned
{take: marker}
{set: npc.venn = 5}
Gorse won't be bothering the Venn family this week. Venn grips your hand in both of hers. "The servants' gate, the night of the gala," she says. "I'll be on it, and I'll have the key to the side door."

## squeezed
{set: npc.venn = -2}
Venn goes white, then red. "Fine," she says at last. "I'll open the servants' gate for you. Once." She doesn't look at you as she leaves. She has agreed to open the gate. She hasn't said she'll keep quiet.

## rebuffed
Venn pays for her own drinks and leaves without another word. You won't be getting help from inside the Spire Guard.
