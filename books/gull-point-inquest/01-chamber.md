# Part 1: The Admiralty sits

## chamber
{if: wrongly_accused == "Dagny Rusk"}
{set: npc.dagny = -3}
{/if}
A month after the wreck, the Admiralty Court takes over the old customs house at Gull Point. Rain ticks on the high windows. Admiral Hesketh presides beneath a painted anchor, and the *Marigold*'s insurers fill the front benches, hoping not to pay.

{if: vell_status == "exposed"}
Corwin Vell sits in the dock in irons, thinner than you remember. Beside him stands his advocate, Master Harrow, who has come down from the capital to have your verdict overturned. "Every scrap of this so-called evidence," Harrow tells the court, "was gathered in one frantic night by **{{player.name}}**."
{/if}
{if: vell_status == "unproven"}
Corwin Vell sits among the claimants, not the accused. He has come back from the capital to collect on the *Marigold*, and he smiles when he sees you. Tamsin Hale is still in the penal colonies. If you can't prove it this time, nobody ever will.
{/if}
{if: vell_status == "wrongly_named"}
Corwin Vell sits among the claimants, not the accused. Nobody has ever charged him with anything.
{if: wrongly_accused == "Dagny Rusk"}
Dagny Rusk was brought up from the cells to answer for the salvage. She sees you and turns her face to the wall.
{else}
Tamsin Hale went to the gallows on your silence. Her name is on the court's list as "the negligent keeper."
{/if}
This inquest is the last chance to put the right name to the wreck.
{/if}

[[Take your place on the floor -> floor]]
