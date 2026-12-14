# Part 3: The ruling

## closing
You rise for your closing statement. Harrow rises for his. The Admiral listens to both with his eyes closed.

{if: vell_status == "exposed"}
[[Hear the ruling -> upheld | if: weight >= 4]]
[[Hear the ruling -> overturned | if: weight < 4]]
{else}
[[Hear the ruling -> reopened | if: weight >= 5]]
[[Hear the ruling -> dismissed | if: weight < 5]]
{/if}

## upheld
"The magistrate's verdict stands," Admiral Hesketh says. "The claim is void."

Harrow packs his papers without a word. Corwin Vell is taken down to the cells. The insurers shake your hand, and that night the light at Gull Point burns until morning.

## overturned
"This court cannot rest a man's neck on a vial, a rumor and one night's hurry," the Admiral says. "The conviction is set aside."

Corwin Vell walks out of the customs house a free man and nods to you on his way past. The *Marigold*'s claim is paid by the end of the week.

## reopened
"There is a case to answer," Admiral Hesketh says. "Corwin Vell, you will stand trial for the wreck of the *Marigold*."
{if: wrongly_accused == "Dagny Rusk"}
Dagny Rusk is released that afternoon. She walks past you without a word, and then she stops and nods once.
{/if}
{if: wrongly_accused == "Tamsin Hale"}
It is too late for Tamsin Hale. But the court strikes "negligent" from her name, and the town buys a stone for her grave.
{/if}
{if: vell_status == "unproven"}
A ship is sent to the colonies to bring Tamsin Hale home.
{/if}

The bailiffs take Vell's arm. He doesn't smile this time.

## dismissed
"Suspicion is not proof," the Admiral says. "The claim will be paid."

Corwin Vell collects his money and sails for the capital on the evening tide. Out past the breakwater, the light at Gull Point burns on, tended by a keeper he chose.
