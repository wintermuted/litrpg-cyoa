# The Lantern Market

## stalls
The Lantern Market sets up after midnight under the aqueduct arches, a hundred paper lamps over a hundred stolen things. Mother Sallow's stall is the one with no lamp at all.

She has two things for you. One is an invitation to the Archon's gala, made out to a baroness who died last spring. The other is a diamond glasscutter that would go through the orrery's case like it was ice. "One or the other, dearie," she says. "The Rook brothers have been asking about the cutter."

{shop: sallow}
[[Pay for the invitation (4 crowns) -> invited | req: crowns >= 4]]
{check: wits + 2d6 >= 9 -> haggle | rooks | Haggle over the invitation}
[[Ask for the glasscutter -> rooks]]

## haggle
Sallow cackles and knocks two crowns off. "For the nerve of it."

[[Pay for the invitation (2 crowns) -> invited | req: crowns >= 2]]
[[Ask for the glasscutter after all -> rooks]]

## rooks
Before Sallow can answer, Jory Rook shoulders through the crowd with a cosh in his hand. "That cutter's spoken for," he says, and swings.

{combat: rook -> cutter | beaten | fleeced}

## beaten
{stat: hp = 3}
You wake under the aqueduct with your pockets turned out.

[[Crawl home -> fleeced]]

## invited
{if: !has(invitation)}
{if: visited(haggle)}
{take: crowns 2}
{else}
{take: crowns 4}
{/if}
{give: invitation}
{/if}
Sallow tucks the invitation into your coat. "The baroness was a small woman," she says. "Walk small."

## cutter
{if: !has(glasscutter)}
{give: glasscutter}
{/if}
Jory Rook limps off into the dark. Sallow hands you the glasscutter with a little bow. "He'll remember you," she says. "Best be finished with the job before he does."

## fleeced
{take: crowns 2}
{if: visited(beaten)}
The Rooks took two crowns and your pride.
{else}
You run, and the Rooks' laughter follows you down the arches. Somewhere in the scramble you lose two crowns.
{/if}
Sallow sells the glasscutter to Jory Rook before dawn.
