# Part 2: Asking around

## chandlery
{stat: hours -1}
Mistress Pell's chandlery is all rope, tar and lamp oil. She looks up from her ledger and shuts it with a thump.
{if: has(ledger_page)}

"You've had your look," she says. "Buy something or go."

[[Back to the quay -> quay]]
{else}

"Oil, wick or rope?" she asks. "Records aren't for sale."

[[Show your warrant -> ledger_warrant | if: has(warrant)]]
[[Offer to audit her books for free -> ledger_clerk | if: player.origin == "clerk"]]
[[Call in a favor -> ledger_favor | req: favors >= 1]]
{check: wits + 2d6 >= 10 -> ledger_read | ledger_caught | Read the ledger upside down while she talks}
[[Back to the quay -> quay]]
{/if}

## ledger_warrant
Pell reads the warrant twice, sighs and opens the ledger.

[[Find yesterday's entries -> ledger_read]]

## ledger_clerk
"An auditor who works for nothing?" Pell narrows her eyes, then slides the ledger across. "Find me a mistake and I'll owe you."

[[Find yesterday's entries -> ledger_read]]

## ledger_favor
{stat: favors -1}
You remind Pell about the night her nephew's boat came in without its harbor fee paid, and who looked the other way. She opens the ledger without another word.

[[Find yesterday's entries -> ledger_read]]

## ledger_read
{if: !has(ledger_page)}
{give: ledger_page}
{/if}
*Twelve gallons lamp oil, delivered Gull Point. Charged to the account of C. Vell.* You copy the entry onto a page.

Corwin Vell is the factor who arranged the *Marigold*'s cargo.

[[Back to the quay -> quay]]

## ledger_caught
Pell catches your eyes on the page and slams the book shut. "Out."

[[Back to the quay -> quay]]

## docks
{stat: hours -1}
{if: visited.docks == 1}
{set: npc.dagny = -1}
{/if}
Salvage crews are hauling sodden bales of spice up the slipway. Their captain, Dagny Rusk, watches you with arms folded. Nearby, old Brannoc is wrestling a torn net.
{if: player.origin == "constable"}

"Constable." Dagny spits near your boot. "I've got salvage rights and nothing to say."
{/if}

{if: !has(dagny_statement)}
[[Ask as Brannoc's friend (no favor owed) -> dagny_talks | req: npc.dagny >= 3]]
[[Ask Dagny what she saw last night -> dagny_favor | req: favors >= 1]]
{check: wits + npc.dagny + 2d6 >= 9 -> dagny_talks | dagny_clams | Catch her in a lie about the salvage}
{/if}
[[Help Brannoc mend his nets (one hour) -> brannoc | if: !helped_brannoc && hours > 0]]
[[Back to the quay -> quay]]

## brannoc
{stat: hours -1}
{stat: favors +1}
{set: helped_brannoc = true}
{set: npc.dagny = max(npc.dagny, 3)}
You spend an hour knotting twine beside Brannoc. He says little, but when you stand he grips your hand. "Dagny listens to me. Tell her I sent you."

[[Back to Dagny -> docks_return]]
[[Back to the quay -> quay]]

## docks_return
Dagny has watched the whole hour. "Brannoc vouches for you, then."
{if: npc.dagny >= 3}
"A friend of his is a friend of mine. No favors needed."
{/if}

{if: !has(dagny_statement)}
[[Ask as Brannoc's friend (no favor owed) -> dagny_talks | req: npc.dagny >= 3]]
[[Ask Dagny what she saw last night -> dagny_favor | req: favors >= 1]]
{/if}
[[Back to the quay -> quay]]

## dagny_favor
{stat: favors -1}
{if: helped_brannoc}
"For Brannoc's sake," she says.
{else}
You remind Dagny that you kept quiet about her last "salvage." She grunts.
{/if}

[[Listen -> dagny_talks]]

## dagny_talks
{if: !has(dagny_statement)}
{give: dagny_statement}
{set: npc.dagny = max(npc.dagny, 3)}
{/if}
"I was waiting off the point," Dagny admits. "A ship founders, salvage is honest money. But I wasn't the only one out. At dusk I saw Vell's skiff, the green one, row to the lighthouse and back before the lamp was even lit."

She shrugs. "I'll say it to the magistrate. I didn't put that ship on the rocks."

[[Back to the quay -> quay]]

## dagny_clams
{set: npc.dagny = npc.dagny - 1}
"Nice try," Dagny says, and turns her back on you.

[[Back to the quay -> quay]]

## counting_house
{stat: hours -1}
Corwin Vell's counting house is warm, dry and smells of beeswax. Vell himself rises to greet you, all silk and sympathy. "Such a tragedy. Poor Tamsin."
{if: refused_bribe}

His smile is thinner this time.
{/if}

{if: !has(policy_copy)}
[[Spot the padded policy on his desk at a glance -> policy_found | if: player.origin == "clerk"]]
{check: wits + 2d6 >= 9 -> policy_found | policy_hidden | Read the insurance papers on his desk}
{/if}
[[Let Vell make you an offer -> bribe_offer | if: !refused_bribe && (has(ledger_page) || has(dagny_statement))]]
[[Back to the quay -> quay]]

## policy_found
{if: !has(policy_copy)}
{give: policy_copy}
{/if}
The *Marigold*'s cargo is insured for three times what any spice could fetch. The beneficiary is Corwin Vell. You commit the figures to memory and copy them out the moment you step outside.

[[Back to the quay -> quay]]

## policy_hidden
Vell slides the papers into a drawer before you can read more than the ship's name. "Shipping business. Very dull."

[[Back to the quay -> quay]]

## bribe_offer
Vell sets a purse on the desk between you. It lands heavily.

"Tamsin is old," he says gently. "The colonies are kinder than the rope. Let the magistrate have his drunk keeper, and you'll never want for anything."

[[Take the purse -> bargain]]
[[Refuse -> refuse_bribe]]

## refuse_bribe
{set: refused_bribe = true}
You push the purse back. Vell's smile doesn't move, but his eyes do. "Pity."

[[Back to the quay -> quay]]
