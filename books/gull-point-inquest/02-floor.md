# Part 2: The floor

## floor
{if: recesses <= 0}
The Admiral raps the bench. "No more recesses. Closing statements."

[[Make your closing statement -> closing]]
{else}
**Weight of evidence: {{weight}}.** {{recesses}} {if: recesses == 1}recess{else}recesses{/if} before the court rules. Entering evidence you carry is free. Anything else costs a recess.

[[Enter the vial of lamp oil -> present_oil | if: has(watered_oil) && !visited(present_oil)]]
[[Read the chandlery ledger into the record -> present_ledger | if: has(ledger_page) && !visited(present_ledger)]]
[[Read out the insurance figures -> present_policy | if: has(policy_copy) && !visited(present_policy)]]
[[Enter Dagny's sworn statement -> present_statement | if: has(dagny_statement) && !visited(present_statement)]]
{if: !dagny_called && wrongly_accused != "Dagny Rusk"}
[[Call Dagny Rusk to the stand -> dagny_stand | req: npc.dagny >= 3]]
{if: npc.dagny < 3}
[[Ask old Brannoc to vouch for you to Dagny -> brannoc_vouch | req: favors >= 1]]
{/if}
{/if}
{if: !has(ledger_page)}
[[Subpoena Mistress Pell's ledger -> subpoena | req: has(warrant) || favors >= 1]]
{/if}
{if: !has(watered_oil)}
{check: wits + 2d6 >= 8 -> reservoir_found | reservoir_scrubbed | Row out and scrape the lighthouse reservoir}
{/if}
{if: !has(policy_copy)}
{check: wits + 2d6 >= 9 -> archive_found | archive_empty | Search the Admiralty archive for the Marigold's papers}
{/if}
[[Rest your case -> closing]]
{/if}

## present_oil
{stat: weight +1}
You set the vial on the clerk's table. It has separated again: oil above, seawater below.
{if: has(warrant)}
{stat: weight +1}
Harrow rises to object that anyone might have tampered with it, then sees your constable's seal on the stopper and sits down again.
{else}
"Kept in a coat pocket for a month," Harrow sniffs. "By whom, and how?" The Admiral allows it, but you can see the doubt.
{/if}

[[Return to the floor -> floor]]

## present_ledger
{stat: weight +2}
You read the entry aloud: *twelve gallons lamp oil, delivered Gull Point, charged to the account of C. Vell.* The insurers start whispering to each other.

[[Return to the floor -> floor]]

## present_policy
{stat: weight +2}
You read out the figures. The *Marigold*'s cargo was insured for three times its worth, payable to Corwin Vell.
{if: player.origin == "clerk"}
{stat: weight +1}
Then you walk the court through the padding clause by clause, the way you used to for underwriters. By the end, even Harrow has stopped taking notes.
{/if}

[[Return to the floor -> floor]]

## present_statement
{stat: weight +1}
The clerk reads Dagny's statement into the record: the green skiff, the lighthouse, dusk. "Hearsay on paper," Harrow says, but it goes in.

[[Return to the floor -> floor]]

## dagny_stand
{stat: recesses -1}
{stat: weight +2}
{set: dagny_called = true}
Dagny Rusk takes the stand in her salvage boots. She doesn't look at Vell once.
{if: has(dagny_statement)}
Her testimony matches her statement word for word, and Harrow can't shake it.
{else}
She tells the court about the green skiff rowing out to the lighthouse at dusk. Harrow asks why she never said so before. "Nobody asked me who I trusted," she says.
{/if}

[[Return to the floor -> floor]]

## brannoc_vouch
{stat: recesses -1}
{stat: favors -1}
{set: npc.dagny = max(npc.dagny, 3)}
You find Brannoc mending nets under the customs house eaves and call in what he owes you. He walks with you to where Dagny is waiting to be dismissed, and says only, "This one's straight."

Dagny looks at you for a long moment. "All right."

[[Return to the floor -> floor]]

## subpoena
{stat: recesses -1}
{if: has(warrant)}
You put your seal on a subpoena. Within the hour, the court bailiff comes back with Mistress Pell and her ledger under his arm.
{else}
{stat: favors -1}
You call in a favor with the court clerk, who puts the Admiral's seal on a subpoena. Mistress Pell arrives with her ledger and a scowl.
{/if}
{give: ledger_page}
The entry is still there: twelve gallons of oil, charged to C. Vell.

[[Return to the floor -> floor]]

## reservoir_found
{stat: recesses -1}
{give: watered_oil}
The lamp has been cleaned, but nobody has scraped the bottom of the reservoir. A crust of salt has dried there, thick as a fingernail. You bottle what you can.

[[Return to the floor -> floor]]

## reservoir_scrubbed
{stat: recesses -1}
The new keeper has scrubbed the reservoir until it shines. Whatever was there is gone.

[[Return to the floor -> floor]]

## archive_found
{stat: recesses -1}
{give: policy_copy}
The Admiralty archive is a cellar of damp paper. You find the *Marigold*'s file at last, and inside it the policy, with Corwin Vell's name as beneficiary.

[[Return to the floor -> floor]]

## archive_empty
{stat: recesses -1}
Three hours in the cellar and you find the *Marigold*'s file, empty. Someone signed it out last week.

[[Return to the floor -> floor]]
