import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  storyMap,
  type BookDef,
  type EnemyDef,
  type GameState,
  type MapEdgeKind,
} from '@litrpg-cyoa/engine';
import { TestFightLink } from './TestFightLink';
import { useFormatters } from '../i18n/formatters';

const NODE_W = 164;
const NODE_H = 46;
const COL_W = 214;
const ROW_H = 64;
const PAD = 18;
const LINK_H = 28;

/** Where a passage is drawn on the story map. */
type NodePosition = {
  /** The left edge of the passage box, in SVG pixels. */
  x: number;
  /** The top edge of the passage box, in SVG pixels. */
  y: number;
  /** The height of the passage box plus its test fight link, if any, in SVG pixels. */
  height: number;
  /** The enemy fought in the passage, shown with a test fight link. None when unset. */
  enemy?: EnemyDef;
};

const TONE: Record<MapEdgeKind, 'neutral' | 'good' | 'bad' | 'flee'> = {
  choice: 'neutral',
  learning: 'neutral',
  success: 'good',
  victory: 'good',
  failure: 'bad',
  defeat: 'bad',
  flee: 'flee',
};

/** The decorative symbol that marks a trigger target passage. */
const TRIGGER_ICON = '⚡';

/**
 * The attributes that mark SVG text taken from the book as English. React's SVG types lack
 * `translate`, so it is spread in.
 */
const CONTENT_TEXT = { lang: 'en', translate: 'no' };

/** Returns `text` shortened to at most `length` characters, ending with an ellipsis if cut. */
const clip = (text: string, length: number) =>
  text.length > length ? `${text.slice(0, length - 1)}…` : text;

/**
 * Shows authors a graph of a book's passages and the outcomes that link them, with the current
 * and visited passages highlighted. Selecting a passage uses the normal playtest jump. Scrolls the
 * current passage into view when it changes or the map opens.
 */
export function StoryMap({
  book,
  state,
  onJump,
}: {
  /** The book whose passages to show. */
  book: BookDef;
  /** The current game, used to mark the current and visited passages. */
  state: GameState;
  /** Called when the user selects a passage, with its id. */
  onJump: (passageId: string) => void;
}) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const scroller = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const layout = useMemo(() => {
    const map = storyMap(book);
    const rows = new Map<number, number>();
    const position = new Map<string, NodePosition>();
    const enemies = new Map(book.enemies.map((enemy) => [enemy.id, enemy]));
    const rowHeight =
      ROW_H + (map.nodes.some((node) => node.enemyId && enemies.has(node.enemyId)) ? LINK_H : 0);
    for (const node of map.nodes) {
      const row = rows.get(node.depth) ?? 0;
      rows.set(node.depth, row + 1);
      const enemy = node.enemyId ? enemies.get(node.enemyId) : undefined;
      position.set(node.id, {
        x: PAD + node.depth * COL_W,
        y: PAD + row * rowHeight,
        height: NODE_H + (enemy ? LINK_H : 0),
        enemy,
      });
    }
    const merged = new Map<
      string,
      { from: string; to: string; tone: string; labels: string[]; conditional: boolean }
    >();
    for (const edge of map.edges) {
      if (edge.from === edge.to) continue;
      const key = `${edge.from}->${edge.to}`;
      const existing = merged.get(key);
      if (existing) {
        existing.labels.push(edge.label);
        if (existing.tone !== TONE[edge.kind]) existing.tone = 'neutral';
        existing.conditional &&= edge.conditional;
      } else {
        merged.set(key, {
          from: edge.from,
          to: edge.to,
          tone: TONE[edge.kind],
          labels: [edge.label],
          conditional: edge.conditional,
        });
      }
    }
    const columns = Math.max(0, ...map.nodes.map((node) => node.depth)) + 1;
    const maxRows = Math.max(1, ...rows.values());
    return {
      map,
      position,
      edges: [...merged.values()],
      width: PAD * 2 + (columns - 1) * COL_W + NODE_W,
      height: PAD * 2 + maxRows * rowHeight + 22,
    };
  }, [book]);

  const current = state.scene.passageId;
  useEffect(() => {
    const box = scroller.current;
    const point = layout.position.get(current);
    if (!box || !point || !box.clientWidth) return;
    const outside =
      point.x < box.scrollLeft ||
      point.x + NODE_W > box.scrollLeft + box.clientWidth ||
      point.y < box.scrollTop ||
      point.y + point.height > box.scrollTop + box.clientHeight;
    if (outside) {
      box.scrollLeft = point.x - (box.clientWidth - NODE_W) / 2;
      box.scrollTop = point.y - (box.clientHeight - point.height) / 2;
    }
  }, [current, layout, open]);

  const edgePath = (from: NodePosition, to: NodePosition) => {
    if (to.x > from.x) {
      const sx = from.x + NODE_W;
      const sy = from.y + NODE_H / 2;
      const ty = to.y + NODE_H / 2;
      const bend = (to.x - sx) / 2;
      return `M${sx},${sy} C${sx + bend},${sy} ${to.x - bend},${ty} ${to.x},${ty}`;
    }
    // Backward or same-column links arc underneath both passages.
    const sx = from.x + NODE_W / 2 + 12;
    const tx = to.x + NODE_W / 2 - 12;
    const sy = from.y + from.height;
    const ty = to.y + to.height;
    const low = Math.max(sy, ty) + 22;
    return `M${sx},${sy} C${sx},${low} ${tx},${low} ${tx},${ty}`;
  };

  return (
    <details className="playtest story-map" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t('reader.storyMap.summary')}</summary>
      <p className="muted">{t('reader.storyMap.intro', { count: layout.map.nodes.length })}</p>
      {/* The layout and the scroll position are computed left to right, so the map keeps that
          direction in right-to-left languages. */}
      <div className="story-map-scroll" ref={scroller} dir="ltr">
        <svg
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="group"
          aria-label={t('reader.storyMap.graph')}
        >
          <defs>
            {['neutral', 'good', 'bad', 'flee', 'active'].map((tone) => (
              <marker
                key={tone}
                id={`story-map-arrow-${tone}`}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0,0 L10,5 L0,10 z" className={`arrow ${tone}`} />
              </marker>
            ))}
          </defs>
          <g aria-hidden="true">
            {layout.edges.map((edge) => {
              const from = layout.position.get(edge.from);
              const to = layout.position.get(edge.to);
              if (!from || !to) return null;
              const tone = edge.from === current ? 'active' : edge.tone;
              return (
                <path
                  key={`${edge.from}->${edge.to}`}
                  className={`edge ${tone}${edge.conditional ? ' conditional' : ''}`}
                  d={edgePath(from, to)}
                  markerEnd={`url(#story-map-arrow-${tone})`}
                >
                  <title>
                    {[
                      t('reader.storyMap.link', { from: edge.from, to: edge.to }),
                      ...edge.labels,
                    ].join('\n')}
                  </title>
                </path>
              );
            })}
          </g>
          {layout.map.nodes.map((node) => {
            const point = layout.position.get(node.id)!;
            const visits = state.visited[node.id] ?? 0;
            const outcomes = layout.map.edges
              .filter((edge) => edge.from === node.id)
              .map((edge) => t('reader.storyMap.outcome', { label: edge.label, to: edge.to }));
            const candidates: Array<string | false | undefined> = [
              node.start && t('reader.storyMap.details.start'),
              node.endingTitle && t('reader.storyMap.details.ending', { title: node.endingTitle }),
              !node.endingTitle && node.terminal && t('reader.storyMap.details.unnamedEnding'),
              node.triggerTarget && t('reader.storyMap.details.triggerTarget'),
              visits
                ? t('reader.storyMap.details.visited', { number: formatters.number(visits) })
                : t('reader.storyMap.details.notVisited'),
              node.id === current && t('reader.storyMap.details.current'),
            ];
            const details = candidates.filter((detail): detail is string => !!detail);
            const classes = [
              'node',
              node.id === current && 'current',
              visits > 0 && 'visited',
              node.terminal && 'ending',
            ]
              .filter(Boolean)
              .join(' ');
            const contentSubtitle =
              node.endingTitle ??
              (node.start || node.terminal ? undefined : `${node.file}:${node.line}`);
            const subtitle =
              contentSubtitle ??
              (node.start
                ? t('reader.storyMap.subtitle.start')
                : t('reader.storyMap.subtitle.ending'));
            return (
              <g key={node.id} transform={`translate(${point.x},${point.y})`}>
                <g
                  className={classes}
                  role="button"
                  tabIndex={0}
                  aria-label={t('reader.storyMap.jumpTo', {
                    id: node.id,
                    details: formatters.list(details, { type: 'unit', style: 'short' }),
                  })}
                  aria-current={node.id === current ? 'location' : undefined}
                  onClick={() => onJump(node.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onJump(node.id);
                    }
                  }}
                >
                  <title>
                    {[
                      t('reader.storyMap.location', {
                        id: node.id,
                        file: node.file,
                        line: node.line,
                      }),
                      details.join(' · '),
                      ...outcomes,
                    ]
                      .filter(Boolean)
                      .join('\n')}
                  </title>
                  <rect width={NODE_W} height={NODE_H} rx={node.terminal ? 16 : 6} />
                  <text x={10} y={19} className="node-id" {...CONTENT_TEXT}>
                    {clip(node.id, 21)}
                    {node.triggerTarget ? ` ${TRIGGER_ICON}` : ''}
                  </text>
                  <text x={10} y={36} className="node-sub">
                    <tspan {...(contentSubtitle ? CONTENT_TEXT : {})}>{clip(subtitle, 24)}</tspan>
                    {visits > 0
                      ? ` · ${t('reader.storyMap.visits', { number: formatters.number(visits) })}`
                      : ''}
                  </text>
                </g>
                {point.enemy && (
                  <foreignObject
                    className="story-map-fight"
                    y={NODE_H}
                    width={NODE_W}
                    height={LINK_H}
                  >
                    <TestFightLink
                      book={book}
                      enemy={point.enemy}
                      enemyGroup={node.enemyGroup}
                      origin={state.player.origin}
                    />
                  </foreignObject>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="story-map-legend muted" aria-label={t('reader.storyMap.legend.label')}>
        <li>
          <span className="swatch current" /> {t('reader.storyMap.legend.current')}
        </li>
        <li>
          <span className="swatch visited" /> {t('reader.storyMap.legend.visited')}
        </li>
        <li>
          <span className="line good" /> {t('reader.storyMap.legend.success')}
        </li>
        <li>
          <span className="line bad" /> {t('reader.storyMap.legend.failure')}
        </li>
        <li>
          <span className="line conditional" /> {t('reader.storyMap.legend.conditional')}
        </li>
        <li>
          {TRIGGER_ICON} {t('reader.storyMap.legend.trigger')}
        </li>
      </ul>
    </details>
  );
}
