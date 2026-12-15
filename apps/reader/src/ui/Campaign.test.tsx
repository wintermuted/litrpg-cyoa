import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  choose,
  commitAdventure,
  compileBook,
  compileCampaign,
  newCampaign,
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
  '## start\n[[Share -> honest]]\n[[Keep -> greedy]]\n## honest\nShared.\n## greedy\nKept.',
  'endings: { honest: Fair Shares, greedy: All Mine }\nitems: { coin: Coin }',
);
const trial = book('trial', 'Trial', '## start\nDone.', 'items: { coin: Coin }');
const chase = book('chase', 'The Chase', '## start\nGone.', 'items: { coin: Coin }');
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

describe('campaign hub', () => {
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
    expect(html).toContain('<li>You kept it all (greedy).</li>');
    expect(html).not.toContain('fair share');
    expect(html).toMatch(
      /aria-label="Consequences of this adventure"><li>You kept it all \(greedy\)\.<\/li>/,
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
    expect(changes).toBe('<li>You kept it all (greedy).</li><li>Outcome: greedy</li>');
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
