# The Lamplighter's tavern

## tavern
Sergeant Oda Venn of the Spire Guard drinks alone in the back corner of the Lamplighter, still in her brass-buttoned coat. She'll be on the servants' gate the night of the gala. Everyone in the tavern also knows she owes forty crowns to Gorse the moneylender, and that Gorse has started asking after her sister.

[[Settle her debt with Gorse outright (5 crowns down) -> bought | req: crowns >= 5]]
[[Buy her a drink and listen -> listen]]
{check: wits + 2d6 >= 10 -> leverage | rebuffed | Let her know what happens to guards with debts}

## listen
{set: npc.venn = max(npc.venn, 2)}
Two drinks in, Venn stops pretending. Gorse's collector has been waiting outside her sister's door every evening this week. "I can't fight him in uniform," she says. "I'd lose my post."

[[Go and have a word with the collector -> collector]]
[[Offer to make a payment for her (5 crowns) -> bought | req: crowns >= 5]]
[[Wish her luck and leave -> rebuffed]]

## collector
The collector is leaning in the doorway on Tallow Street, cracking walnuts in his fist. He sees you coming and drops the shells.

{combat: collector -> turned | beaten | rebuffed}

## beaten
{stat: hp = 3}
The collector leaves you on the cobbles. When Venn hears about it, she only shakes her head.

[[Pick yourself up -> rebuffed]]

## leverage
{set: npc.venn = -2}
Venn goes white, then red. "Fine," she says at last. "I'll open the servants' gate for you. Once."

[[Shake on it -> bought]]

## turned
{set: npc.venn = 5}
The collector won't be back. When you tell Venn, she grips your hand in both of hers. "The servants' gate, the night of the gala," she says. "I'll be on it, and I'll have the key to the side door."

## bought
{if: !visited(leverage)}
{take: crowns 5}
{set: npc.venn = max(npc.venn, 1)}
Venn counts the coins twice before they vanish into her coat. "The servants' gate," she says. "Don't make me regret it."
{else}
Venn doesn't look at you as she leaves. She has agreed to open the servants' gate. She hasn't said she'll keep quiet.
{/if}

## rebuffed
{if: visited(collector)}
Venn hears how it went on Tallow Street and stops answering your notes.
{else}
Venn pays for her own drinks and leaves without another word.
{/if}
You won't be getting help from inside the Spire Guard.
