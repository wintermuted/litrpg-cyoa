# Part 3: Dawn

## magistrate
{if: hours <= 0}
The magistrate's hall is cold and full. Tamsin stands in chains. Magistrate Orrin drums his fingers. "Dawn, investigator. Name the guilty party, or the keeper hangs."
{else}
The magistrate's hall is nearly empty this early. Magistrate Orrin looks up from his breakfast. "You have a name already? Then let's hear it."
{/if}

[[Accuse Corwin Vell, the Marigold's factor -> accuse_vell]]
[[Accuse Dagny Rusk, the salvager -> accuse_dagny]]
[[Let the charge against Tamsin stand -> accuse_tamsin]]
[[Not yet. Return to the quay -> quay | if: hours > 0]]

## accuse_vell
{set: accused = "Corwin Vell"}
You name Corwin Vell. Vell, summoned from his bed, laughs. "On what evidence?"

{if: has(watered_oil) && has(ledger_page) && (has(dagny_statement) || has(policy_copy))}
[[Lay out the oil, the ledger and the rest -> justice]]
{else}
[[Lay out what you have -> unproven]]
{/if}

## accuse_dagny
{set: accused = "Dagny Rusk"}
"She was out on the water," you say. "She profited from the wreck."

[[Wait for the verdict -> wrong_name]]

## accuse_tamsin
{set: accused = "Tamsin Hale"}
You say nothing. Nobody else speaks either.

[[Wait for the verdict -> wrong_name]]

## justice
You set the vial of seawater-cut oil on the magistrate's table, then the ledger page with Vell's name on it.
{if: has(dagny_statement)}
Dagny Rusk steps forward and tells the hall about the green skiff at dusk.
{/if}
{if: has(policy_copy)}
Then you read out the insurance figures, and the hall goes quiet.
{/if}

Vell runs for the door and gets as far as the bailiff. Tamsin is freed before the sun clears the fog, and that night the light at Gull Point burns until morning.

## unproven
You make your case, but you have more suspicion than proof. Vell's lawyer picks it apart in minutes.
{if: !has(watered_oil)}
"Where is this ruined oil?" Orrin asks. You never took a sample.
{/if}
{if: !has(ledger_page)}
"And who says Vell paid for it?" Nobody, it turns out.
{/if}

Tamsin is spared the rope but sent to the penal colonies. Vell sails for the capital with his insurance money.

## wrong_name
Magistrate Orrin nods. "{{accused}} it is."
{if: accused == "Tamsin Hale"}
Tamsin meets your eyes once on her way to the gallows. The light at Gull Point gets a new keeper, chosen by Corwin Vell.
{else}
Dagny Rusk is dragged off swearing. A week later, Tamsin is freed for lack of a case, and Corwin Vell collects on the *Marigold*.
{/if}

## bargain
{give: vell_purse}
You pocket the purse. Tamsin is sent to the colonies. You tell yourself it's kinder than the rope.

Every night afterward, you find yourself looking out at the light at Gull Point, burning steady on Vell's good oil.
