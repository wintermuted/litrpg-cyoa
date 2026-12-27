import { describe, expect, it } from 'vitest';
import {
  abandonAdventure,
  campaignConsequences,
  campaignFinished,
  checkCampaignSave,
  commitAdventure,
  compileCampaign,
  newCampaign,
  rewindCampaign,
  startAdventure,
  updateAdventure,
} from './campaign';
import { compileBook } from './compile';
import { checkCoverage } from './coverage';
import { choose } from './engine';
import type { BookDef, CampaignSave, GameState } from './types';

const origins = (thief: number, sage: number) => `
origins:
  thief: { name: Thief, description: Light fingers., stats: { wits: ${thief} }, inventory: { coin: 1 } }
  sage: { name: Sage, description: Long memory., stats: { wits: ${sage} } }
`;

function book(slug: string, yaml: string, md: string): BookDef {
  const out = compileBook(slug, yaml, [{ file: 'story.md', text: md }]);
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
}

const heist = book(
  'heist',
  `
title: Heist
start: start
player: { name: Rook }
stats:
  wits: { default: 2, min: 0, max: 5 }
items: { coin: Coin }
npcs: { ally: { name: Ally } }
endings: { honest: Honest, greedy: Greedy }
${origins(4, 4)}`,
  `## start
[[Share the take -> honest]]
[[Keep it all -> greedy]]
## honest
{set: npc.ally = 2}
{stat: wits +1}
Shared.
## greedy
{give: coin 3}
Kept.`,
);

const trial = book(
  'trial',
  `
title: Trial
start: hall
campaignOnly: true
stats:
  wits: { default: 1, min: 0, max: 4 }
items: { coin: Coin }
npcs: { ally: { name: Ally } }
flags: { verdict: "" }
endings: { cleared: Cleared, fined: Fined }
${origins(3, 4)}`,
  `## hall
Rumor says you were {{verdict}}. Wits {{wits}}, coins {{coin}}.
[[Call your ally -> cleared | req: npc.ally >= 2 && verdict == "honest"]]
[[Pay the fine -> fined]]
## cleared
Cleared.
## fined
Fined.`,
);

const chase = book(
  'chase',
  `
title: Chase
start: road
stats:
  wits: 2
items: { coin: Coin }
${origins(1, 1)}`,
  `## road
Gone.`,
);

const books = [heist, trial, chase];

const CAMPAIGN = `
title: Test Campaign
start: heist
character: { stats: [wits], items: [coin] }
state: { path: none, trust: 0 }
adventures:
  heist:
    book: heist
    exports:
      path:
        - { if: visited(greedy), value: greedy }
        - { value: honest }
      trust: npc.ally
  trial:
    book: trial
    available: completed(heist)
    imports: { verdict: path, npc.ally: trust }
  chase:
    book: chase
    available: completed(heist)
    closed: 'path == "greedy"'
    closedText: The trail went cold.
`;

function compiled(yaml = CAMPAIGN) {
  const out = compileCampaign('test', yaml, books);
  if (!out.campaign) throw new Error(out.errors.join('\n'));
  return out.campaign;
}

const move = (b: BookDef, state: GameState, target: string) =>
  choose(b, state, state.scene.choices.find((choice) => choice.target === target)!.id);

function playHeist(save: CampaignSave, target: 'honest' | 'greedy') {
  const campaign = compiled();
  const started = startAdventure(campaign, books, save, 'heist', 1);
  return updateAdventure(started, move(heist, started.current!.game, target));
}

const statuses = (save: CampaignSave) =>
  Object.fromEntries(Object.entries(save.adventures).map(([id, entry]) => [id, entry.status]));

describe('campaign compiler', () => {
  it('accepts cover artwork without changing the campaign save version', () => {
    const withCover = compiled(`cover: { artwork: moonrise }\n${CAMPAIGN}`);
    expect(withCover.cover.artwork).toBe('moonrise');
    expect(withCover.version).toBe(compiled().version);
  });

  it('validates campaign catalog metadata without changing the save version', () => {
    const untagged = compiled();
    const tagged = compiled(`catalog: { genres: [heist], length: medium }\n${CAMPAIGN}`);
    expect(tagged.catalog).toEqual({ genres: ['heist'], length: 'medium' });
    expect(tagged.version).toBe(untagged.version);

    const result = compileCampaign('test', `catalog: { difficulty: unknown }\n${CAMPAIGN}`, books);
    expect(result.campaign).toBeUndefined();
    expect(result.errors[0]).toContain("campaigns/test/campaign.yaml: 'catalog.difficulty'");
  });

  it('carries XP across matching leveling curves with different book-specific skill grants', () => {
    const leveling = { thresholds: [0, 10], pointsPerLevel: 1 };
    const skill = {
      id: 'cleave',
      name: 'Cleave',
      description: 'A stronger attack.',
      effect: { kind: 'strike', attackBonus: 0, damageBonus: 2 },
    } as const;
    const { campaign, warnings } = compileCampaign('test', CAMPAIGN, [
      { ...heist, leveling: { ...leveling, skills: { 2: [skill.id] } }, skills: [skill] },
      { ...trial, leveling },
      { ...chase, leveling },
    ]);
    expect(campaign?.character.leveling).toBe(true);
    expect(warnings.join('\n')).not.toContain('XP and levels are not carried over');
  });

  it('compiles adventures, shared origins and the campaign-only book flag', () => {
    const campaign = compiled();
    expect(campaign.origins).toEqual(['thief', 'sage']);
    expect(campaign.character).toEqual({ stats: ['wits'], items: ['coin'], leveling: false });
    expect(campaign.player.name).toBe('Rook');
    expect(trial.campaignOnly).toBe(true);
    expect(heist.campaignOnly).toBeUndefined();
  });

  it('reports broken references with the campaign file', () => {
    const out = compileCampaign(
      'test',
      `
title: Broken
start: [heist, nowhere]
character: { stats: [wits, luck], items: [coin] }
state: { path: none }
adventures:
  heist:
    book: heist
    exports:
      path: { if: 'visited(nowhere)', value: x }
      missing: wits
  trial:
    book: trial
    available: completed(ghost) || mystery
    imports: { secret: path, verdict: 2d6 }
  lost: { book: no-such-book }
`,
      books,
    );
    expect(out.campaign).toBeUndefined();
    expect(out.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Start adventure 'nowhere' does not exist"),
        expect.stringContaining("Shared stat 'luck' is missing from book 'heist'"),
        expect.stringContaining('unknown passage'),
        expect.stringContaining("'missing' is not declared under campaign state"),
        expect.stringContaining("completed() needs an adventure id, not 'ghost'"),
        expect.stringContaining("unknown campaign state 'mystery'"),
        expect.stringContaining("'secret' is not a stat, item, declared flag or NPC"),
        expect.stringContaining('dice rolls are not allowed'),
        expect.stringContaining("uses unknown book 'no-such-book'"),
      ]),
    );
    expect(out.errors.every((error) => error.startsWith('campaigns/test/campaign.yaml: '))).toBe(
      true,
    );
  });

  it('warns about adventures that can never open and state that never changes', () => {
    const out = compileCampaign(
      'test',
      `
title: Quiet
start: heist
state: { unused: 1 }
adventures:
  heist: { book: heist }
  chase: { book: chase }
`,
      books,
    );
    expect(out.errors).toEqual([]);
    expect(out.warnings).toEqual([
      expect.stringContaining("Adventure 'chase' can never become available"),
      expect.stringContaining("Campaign state 'unused' is never exported"),
    ]);
  });
});

describe('campaign play', () => {
  it('starts with only start adventures available and the origin applied', () => {
    const save = newCampaign(compiled(), books, 'thief');
    expect(statuses(save)).toEqual({ heist: 'available', trial: 'locked', chase: 'locked' });
    expect(save.character).toMatchObject({
      origin: 'thief',
      stats: { wits: 4 },
      inventory: { coin: 1 },
    });
    expect(() => newCampaign(compiled(), books, 'pirate')).toThrow("Unknown origin 'pirate'");
  });

  it('exports outcomes, closes adventures permanently and carries the character', () => {
    const campaign = compiled();
    const save = playHeist(newCampaign(campaign, books, 'thief'), 'greedy');
    expect(() => startAdventure(campaign, books, save, 'trial')).toThrow('current adventure');
    const done = commitAdventure(campaign, books, save);
    expect(done.current).toBeUndefined();
    expect(done.state).toEqual({ path: 'greedy', trust: 0 });
    expect(done.character.inventory.coin).toBe(4);
    expect(statuses(done)).toEqual({ heist: 'completed', trial: 'available', chase: 'closed' });
    expect(done.adventures.heist.ending).toBe('greedy');
    expect(done.checkpoints).toHaveLength(1);
    expect(campaignFinished(done)).toBe(false);
    expect(() => startAdventure(campaign, books, done, 'chase')).toThrow('not available');
  });

  it('applies imports and the shared character before the first passage runs', () => {
    const campaign = compiled();
    const honest = commitAdventure(
      campaign,
      books,
      playHeist(newCampaign(campaign, books, 'sage'), 'honest'),
    );
    expect(honest.state).toEqual({ path: 'honest', trust: 2 });
    // The sage's 4 wits gained a point in the heist, then clamps to the trial's maximum of 4.
    expect(honest.character.stats.wits).toBe(5);
    const trialSave = startAdventure(campaign, books, honest, 'trial', 1);
    const game = trialSave.current!.game;
    expect(game.player).toEqual({ name: 'Rook', origin: 'sage' });
    expect(game.stats.wits).toBe(4);
    expect(game.scene.markdown).toContain('you were honest. Wits 4, coins 0');
    expect(game.scene.choices.find((choice) => choice.target === 'cleared')?.locked).toBe(false);

    const greedy = commitAdventure(
      campaign,
      books,
      playHeist(newCampaign(campaign, books, 'sage'), 'greedy'),
    );
    const locked = startAdventure(campaign, books, greedy, 'trial', 1).current!.game;
    expect(locked.scene.choices.find((choice) => choice.target === 'cleared')?.locked).toBe(true);
  });

  it('only commits finished adventures and can abandon one without changing progress', () => {
    const campaign = compiled();
    const save = newCampaign(campaign, books);
    const started = startAdventure(campaign, books, save, 'heist', 1);
    expect(() => commitAdventure(campaign, books, started)).toThrow('has not ended');
    expect(abandonAdventure(started)).toEqual(save);
  });

  it('rewinds to a checkpoint and finishes when nothing is left to play', () => {
    const campaign = compiled();
    let save = commitAdventure(campaign, books, playHeist(newCampaign(campaign, books), 'honest'));
    save = startAdventure(campaign, books, save, 'chase', 1);
    save = commitAdventure(campaign, books, save);
    save = startAdventure(campaign, books, save, 'trial', 1);
    save = commitAdventure(
      campaign,
      books,
      updateAdventure(save, move(trial, save.current!.game, 'fined')),
    );
    expect(campaignFinished(save)).toBe(true);
    expect(save.checkpoints.map((checkpoint) => checkpoint.adventure)).toEqual([
      'heist',
      'chase',
      'trial',
    ]);
    const rewound = rewindCampaign(campaign, save, 1);
    expect(statuses(rewound)).toEqual({
      heist: 'completed',
      trial: 'available',
      chase: 'available',
    });
    expect(rewound.checkpoints).toHaveLength(1);
    const start = rewindCampaign(campaign, save, 0);
    expect(start).toEqual(newCampaign(campaign, books));
  });
});

describe('campaign consequences', () => {
  const withConsequences = (consequences: string) =>
    compileCampaign('test', `${CAMPAIGN}\nconsequences:\n${consequences}`, books);

  it('shows lines whose conditions hold, with campaign state interpolated', () => {
    const { campaign, errors } = withConsequences(`
  - { if: path == "greedy", text: You kept the whole take. }
  - { if: trust >= 2, text: 'Your ally trusts you ({{trust}}).' }
  - { if: 'completed(heist) && player.origin == "sage"', text: The sage remembers. }
  - text: 'Path: {{path}}'
`);
    expect(errors).toEqual([]);
    const fresh = newCampaign(campaign!, books, 'sage');
    expect(campaignConsequences(campaign!, fresh)).toEqual(['Path: none']);
    const honest = commitAdventure(campaign!, books, playHeist(fresh, 'honest'));
    expect(campaignConsequences(campaign!, honest)).toEqual([
      'Your ally trusts you (2).',
      'The sage remembers.',
      'Path: honest',
    ]);
    const greedy = commitAdventure(campaign!, books, playHeist(fresh, 'greedy'));
    expect(campaignConsequences(campaign!, greedy)).toEqual([
      'You kept the whole take.',
      'The sage remembers.',
      'Path: greedy',
    ]);
  });

  it('keeps the campaign version when only consequences change', () => {
    expect(withConsequences('  - text: Anything.').campaign!.version).toBe(compiled().version);
    expect(compiled().consequences).toEqual([]);
  });

  it('rejects unknown state, adventures, keys and malformed entries', () => {
    const { campaign, errors } = withConsequences(`
  - { if: mystery > 1, text: Unknown state. }
  - { if: completed(ghost), text: Unknown adventure. }
  - { if: 'path ==', text: Bad expression. }
  - { if: path == "x", text: 'Rolled {{1d6}}' }
  - { if: path == "x", text: 'Unclosed {{path' }
  - { if: path == "x", txt: Typo. }
  - { if: path == "x", text: '' }
  - Just a string.
`);
    expect(campaign).toBeUndefined();
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("consequences[0].if: unknown campaign state 'mystery'"),
        expect.stringContaining(
          "consequences[1].if: completed() needs an adventure id, not 'ghost'",
        ),
        expect.stringContaining('consequences[2].if:'),
        expect.stringContaining('consequences[3].text: dice rolls are not allowed'),
        expect.stringContaining('consequences[4].text: unclosed interpolation'),
        expect.stringContaining("consequences[5]: unknown key 'txt'"),
        expect.stringContaining('consequences[6].text must be non-empty text'),
        expect.stringContaining('consequences[7] must be a mapping'),
      ]),
    );
    expect(
      compileCampaign('test', `${CAMPAIGN}\nconsequences: { text: Nope }`, books).errors,
    ).toEqual([expect.stringContaining("'consequences' must be a list")]);
  });

  it('rejects state ids that expressions read as dice rolls', () => {
    const yaml = CAMPAIGN.replace('trust: 0 }', 'trust: 0, d20: 0, d20s: 0 }');
    expect(compileCampaign('test', yaml, books).errors).toEqual([
      "campaigns/test/campaign.yaml: 'd20' reads as a dice roll and can't be used as a campaign state id",
    ]);
  });
});

describe('campaign saves', () => {
  it('round-trips progress and the in-progress adventure', () => {
    const campaign = compiled();
    const save = startAdventure(
      campaign,
      books,
      commitAdventure(campaign, books, playHeist(newCampaign(campaign, books, 'thief'), 'greedy')),
      'trial',
      1,
    );
    expect(checkCampaignSave(campaign, books, JSON.parse(JSON.stringify(save)))).toEqual({
      ok: true,
      save,
    });
  });

  it('rejects damaged or foreign saves', () => {
    const campaign = compiled();
    const save = JSON.parse(JSON.stringify(newCampaign(campaign, books)));
    expect(checkCampaignSave(campaign, books, null)).toMatchObject({ ok: false });
    expect(checkCampaignSave(campaign, books, { ...save, campaignSlug: 'other' })).toMatchObject({
      ok: false,
      reason: { key: 'campaignSave.differentCampaign', params: { campaign: 'other' } },
    });
    for (const damaged of [
      { ...save, adventures: { heist: { status: 'won' } } },
      { ...save, state: { path: {} } },
      { ...save, character: { ...save.character, origin: 'pirate' } },
      { ...save, character: { ...save.character, inventory: { coin: -1 } } },
      { ...save, checkpoints: [{ adventure: 'heist', progress: {} }] },
    ])
      expect(checkCampaignSave(campaign, books, damaged)).toMatchObject({ ok: false });
  });

  it('keeps progress after a campaign update and drops an adventure that cannot resume', () => {
    const campaign = compiled();
    const played = commitAdventure(
      campaign,
      books,
      playHeist(newCampaign(campaign, books), 'greedy'),
    );
    const save = JSON.parse(JSON.stringify(startAdventure(campaign, books, played, 'trial', 1)));
    save.campaignVersion = 'old';
    save.current.game.scene.passageId = 'missing';
    save.state.removed = true;
    const result = checkCampaignSave(campaign, books, save);
    expect(result).toMatchObject({
      ok: true,
      warnings: [
        { key: 'campaignSave.updated' },
        {
          key: 'campaignSave.adventureNotRestoredReason',
          params: { reason: { key: 'save.missingPassage', params: { passage: 'missing' } } },
        },
      ],
    });
    if (!result.ok) return;
    expect(result.save.current).toBeUndefined();
    expect(result.save.state).toEqual({ path: 'greedy', trust: 0 });
    expect(statuses(result.save)).toEqual(statuses(played));
  });
});

describe('coverage from campaign starts', () => {
  it('explores from supplied entry states instead of book defaults', () => {
    const campaign = compiled();
    expect(checkCoverage(trial).uncoveredChoices).toEqual([
      { passage: 'hall', text: 'Call your ally', target: 'cleared' },
    ]);
    const honest = commitAdventure(
      campaign,
      books,
      playHeist(newCampaign(campaign, books), 'honest'),
    );
    const start = startAdventure(campaign, books, honest, 'trial', 7).current!.game;
    const report = checkCoverage(trial, { starts: [start] });
    expect(report.uncoveredChoices).toEqual([]);
    expect(report.uncoveredEndings).toEqual([]);
    expect(() => checkCoverage(trial, { starts: [] })).toThrow('Coverage requires');
  });
});
