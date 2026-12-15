# The Lantern Market

## stalls
The Lantern Market sets up after midnight under the aqueduct arches, a hundred paper lamps over a hundred stolen things. Mother Sallow's stall is the one with no lamp at all.

She has two things for you. One is an invitation to the Archon's gala, made out to a baroness who died last spring. The other is a diamond glasscutter that would go through the orrery's case like it was ice. "One or the other, dearie," she says. "The Rook brothers have been asking about the cutter."
{if: !has(invitation)}
Before you can answer, Jory Rook shoulders through the crowd with a cosh in his hand. "That cutter's spoken for," he says.
{/if}

{shop: sallow}
[[Tuck the invitation into your coat and go -> invited | if: has(invitation)]]
{if: !has(invitation)}
{check: str + 2d6 >= 9 -> cutter | fleeced | Stand your ground against Jory Rook}
{check: dex + 2d6 >= 9 -> cutter | fleeced | Snatch the glasscutter while he's talking}
{/if}

## invited
Sallow watches the invitation vanish into your coat. "The baroness was a small woman," she says. "Walk small."

## cutter
{if: !has(glasscutter)}
{give: glasscutter}
{/if}
Jory Rook ends up flat on his back among Sallow's crates. She hands you the glasscutter with a little bow. "He'll remember you," she says. "Best be finished with the job before he does."

## fleeced
{take: crowns 2}
Jory Rook's cosh catches you behind the ear. When the stars clear, your purse is two crowns lighter and the Rooks' laughter is fading down the arches. Sallow sells the glasscutter to Jory before dawn.
