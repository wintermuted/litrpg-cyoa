import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  choose,
  commitAdventure,
  compileBook,
  compileCampaign,
  newCampaign,
  rewindCampaign,
  startAdventure,
  updateAdventure,
  type BookDef,
} from '@litrpg-cyoa/engine';
import { CampaignHub } from './Campaign';
import { readCampaign, readCampaignProgress, writeCampaign } from './storage';

function book(slug: string, title: string, md: string, extra = ''): BookDef {
  const out = compileBook(slug, `title: ${title}\nstart: start\n${extra}`, [
    { file: 'story.md', text: md },
  ]);
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
}

const heist = book(
  'heist',
  'Heist',
  `## start
[[Share -> honest]]
[[Keep -> greedy]]
## honest
{set: npc.ally = 1}
Shared.
## greedy
Kept.`,
  `endings: { honest: Fair Shares, greedy: All Mine }
items: { coin: Coin }
npcs: { ally: { name: The Fence } }
journal:
  discoveries:
    signal: { text: The bell is a signal., if: visited(honest) }
    cache: { text: The stash is under the floor., if: visited(greedy) }`,
);
const trial = book('trial', 'Trial', '## start\nDone.', 'items: { coin: Coin }');
const chase = book(
  'chase',
  'The Chase',
  `## start
[[Cross alone -> bridge]]
[[Ask the scout -> scout]]
## bridge
Gone.
## scout
{set: npc.scout = 0}
Gone.`,
  `endings: { bridge: Across the Bridge, scout: The Scout Route }
items: { coin: Coin }
npcs: { scout: { name: The River Scout } }
journal:
  discoveries:
    crossing: { text: The bridge is unguarded., if: visited(bridge) }`,
);
const secret = book('secret', 'Secret Door', '## start\nHidden.', 'items: { coin: Coin }');
const books = [heist, trial, chase, secret];
const campaignYaml = `
title: Test Campaign
start: heist
character: { items: [coin] }
state: { path: none }
adventures:
  heist:
    book: heist
    exports:
      path:
        - { if: visited(greedy), value: greedy }
        - { value: honest }
  trial:
    book: trial
    available: path == "never"
    lockedText: Not until the heist is forgotten.
  chase:
    book: chase
    available: completed(heist)
    closed: path == "greedy"
    closedText: The trail went cold.
    imports: { npc.scout: 0 }
  secret:
    book: secret
    available: path == "never"
    hidden: true
consequences:
  - { if: path == "greedy", text: 'You kept it all ({{path}}).' }
  - { if: path == "honest", text: Everyone got a fair share. }
`;

function compileTestCampaign(yaml = campaignYaml) {
  const out = compileCampaign('test', yaml, books);
  if (!out.campaign) throw new Error(out.errors.join('\n'));
  return out.campaign;
}

const campaign = compileTestCampaign();

function greedySave(definition = campaign) {
  const started = startAdventure(definition, books, newCampaign(definition, books), 'heist', 1);
  const game = started.current!.game;
  return {
    started,
    done: commitAdventure(
      definition,
      books,
      updateAdventure(started, choose(heist, game, game.scene.choices[1].id)),
    ),
  };
}

function stubStorage() {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  return storage;
}

afterEach(() => vi.unstubAllGlobals());

const hub = (save: ReturnType<typeof newCampaign> | null, definition = campaign) =>
  renderToStaticMarkup(
    <CampaignHub
      campaign={definition}
      books={books}
      save={save}
      onBegin={() => {}}
      onPlay={() => {}}
      onAbandon={() => {}}
      onRewind={() => {}}
      onRestart={() => {}}
    />,
  );

const codex = (save: ReturnType<typeof newCampaign>) =>
  hub(save).match(/aria-label="Campaign codex">(.*?)<\/section>/)?.[1];

describe('campaign hub', () => {
  it('only shows committed discoveries, NPCs and endings and removes them on rewind after reload', () => {
    stubStorage();
    const heistRun = greedySave().started;
    const honest = updateAdventure(
      heistRun,
      choose(heist, heistRun.current!.game, heistRun.current!.game.scene.choices[0].id),
    );
    expect(codex(honest)).toContain('Finish an adventure');
    expect(codex(honest)).not.toContain('The bell is a signal.');
    const first = commitAdventure(campaign, books, honest);
    const chaseRun = startAdventure(campaign, books, first, 'chase', 1);
    const done = commitAdventure(
      campaign,
      books,
      updateAdventure(
        chaseRun,
        choose(chase, chaseRun.current!.game, chaseRun.current!.game.scene.choices[0].id),
      ),
    );
    writeCampaign(campaign.slug, done);
    const reloaded = readCampaign(campaign, books).save!;
    const recap = codex(reloaded);
    for (const earned of [
      'The bell is a signal.',
      'The Fence',
      'Fair Shares',
      'The bridge is unguarded.',
      'Across the Bridge',
    ]) {
      expect(recap).toContain(earned);
    }
    for (const unearned of ['The stash is under the floor.', 'All Mine', 'The River Scout']) {
      expect(recap).not.toContain(unearned);
    }
    expect(codex(rewindCampaign(campaign, reloaded, 1))).toEqual(codex(first));
    expect(codex(rewindCampaign(campaign, reloaded, 0))).toEqual(codex(heistRun));
  });

  it('retains a reached ending from a legacy save without inventing missing codex entries', () => {
    stubStorage();
    const { done } = greedySave();
    delete done.adventures.heist.codex;
    writeCampaign(campaign.slug, done);
    const recap = codex(readCampaign(campaign, books).save!);
    expect(recap).toContain('All Mine');
    expect(recap).not.toContain('The stash is under the floor.');
  });

  it('records an imported NPC after an encounter sets standing to the same value', () => {
    stubStorage();
    const run = greedySave().started;
    const game = run.current!.game;
    const afterHeist = commitAdventure(
      campaign,
      books,
      updateAdventure(run, choose(heist, game, game.scene.choices[0].id)),
    );
    const started = startAdventure(campaign, books, afterHeist, 'chase', 1);
    const current = started.current!.game;
    const metScout = updateAdventure(started, choose(chase, current, current.scene.choices[1].id));
    writeCampaign(campaign.slug, metScout);
    const reloaded = readCampaign(campaign, books).save!;
    expect(codex(commitAdventure(campaign, books, reloaded))).toContain('The River Scout');
  });

  it('shows completed, locked and closed adventures with their reasons, hiding secret ones', () => {
    const html = hub(greedySave().done);
    expect(html).toContain('data-status="completed"');
    expect(html).toContain('Ending: All Mine');
    expect(html).toContain('data-status="closed"');
    expect(html).toContain('The trail went cold.');
    expect(html).toContain('Not until the heist is forgotten.');
    expect(html).not.toContain('Secret Door');
    expect(html).toContain('The story so far');
    expect(html).toContain('Rewind to before this');
    expect(html).toContain('Campaign complete');
  });

  it('offers to begin a new campaign and to continue an adventure in progress', () => {
    expect(hub(null)).toContain('Begin the campaign');
    const html = hub(greedySave().started);
    expect(html).toContain('In progress: <strong>Heist</strong>');
    expect(html).not.toContain('Campaign complete');
  });

  it('lists carried consequences and what each adventure changed, hiding them when none hold', () => {
    const { started, done } = greedySave();
    expect(hub(started)).not.toContain('Consequences');
    const html = hub(done);
    expect(html).toContain('<section class="campaign-consequences" aria-label="Consequences">');
    expect(html).toContain(
      '<li><span lang="en" dir="ltr" translate="no">You kept it all (greedy).</span></li>',
    );
    expect(html).not.toContain('fair share');
    expect(html).toMatch(
      /aria-label="Consequences of this adventure"><li><span lang="en" dir="ltr" translate="no">You kept it all \(greedy\)\.<\/span><\/li>/,
    );
  });

  it.each([
    ['newly active', `  - { if: path == "greedy", text: 'Outcome: greedy' }`],
    ['changed by interpolation', `  - { text: 'Outcome: {{path}}' }`],
  ])('lists a consequence %s even if another entry already showed the same text', (_, entry) => {
    const definition = compileTestCampaign(
      `${campaignYaml}  - { text: 'Outcome: greedy' }\n${entry}`,
    );
    const html = hub(greedySave(definition).done, definition);
    const changes = html.match(/aria-label="Consequences of this adventure">(.*?)<\/ul>/)?.[1];
    expect(changes).toBe(
      '<li><span lang="en" dir="ltr" translate="no">You kept it all (greedy).</span></li><li><span lang="en" dir="ltr" translate="no">Outcome: greedy</span></li>',
    );
  });
});

describe('campaign storage', () => {
  it('round-trips progress and undo for the adventure in progress', () => {
    stubStorage();
    const { started } = greedySave();
    expect(writeCampaign(campaign.slug, started, [started.current!.game])).toBeUndefined();
    const loaded = readCampaign(campaign, books);
    expect(loaded.save).toEqual(started);
    expect(loaded.undo).toEqual([started.current!.game]);
    expect(readCampaignProgress(campaign, books)).toMatchObject({
      started: true,
      current: { adventure: 'heist' },
      completed: 0,
      total: 3,
    });
  });

  it('keeps damaged saves as a backup only when the campaign is opened', () => {
    const storage = stubStorage();
    storage.set('litrpg-cyoa:campaign:test:auto', '{"save":{"format":1,"campaignSlug":"test"}}');
    expect(readCampaignProgress(campaign, books)).toMatchObject({
      started: false,
      unavailable: true,
    });
    expect(storage.has('litrpg-cyoa:campaign:test:backup')).toBe(false);
    expect(readCampaign(campaign, books)).toMatchObject({
      save: null,
      unavailable: true,
      notice: expect.stringContaining('damaged'),
    });
    expect(storage.has('litrpg-cyoa:campaign:test:backup')).toBe(true);
  });

  it('reports when browser storage cannot save the campaign', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    });
    expect(writeCampaign(campaign.slug, greedySave().done)).toContain('this visit only');
  });
});
