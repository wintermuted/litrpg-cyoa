import type { BookDef, StoryNode } from './types';
import { walkNodes } from './passage';

/** The outcome a map edge stands for. */
export type MapEdgeKind =
  | 'choice'
  | 'success'
  | 'failure'
  | 'victory'
  | 'defeat'
  | 'flee'
  | 'learning';

/** A way to get from one passage to another. */
export interface MapEdge {
  /** The id of the passage the edge leaves. */
  from: string;
  /** The id of the passage the edge leads to. */
  to: string;
  /** The outcome the edge stands for. */
  kind: MapEdgeKind;
  /** A short description of the move, such as the choice text. */
  label: string;
  /** Hidden or locked behind a condition, or inside an `{if}` branch. */
  conditional: boolean;
}

/** A passage on the story map. */
export interface MapNode {
  /** The passage id. */
  id: string;
  /** The name of the Markdown file the passage is in. */
  file: string;
  /** The 1-based line of the passage heading in its file. */
  line: number;
  /** Shortest number of moves from the start (trigger-only passages follow the deepest column). */
  depth: number;
  /** Whether this is the book's first passage. */
  start: boolean;
  /** Has no choices, checks, combat, shop or learning interaction in any branch. */
  terminal: boolean;
  /** The title of the named ending at this passage. Absent for other passages. */
  endingTitle?: string;
  /** Enemy named by the passage's combat directive, including inside an `{if}` branch. */
  enemyId?: string;
  /** The ids of the other enemies in a group fight. Absent for a single-enemy fight. */
  enemyGroup?: string[];
  /** Global triggers can send the player here from anywhere. */
  triggerTarget: boolean;
}

/** A graph of a book's passages and the moves between them. */
export interface StoryMap {
  /** The passages, in breadth-first order from the start. */
  nodes: MapNode[];
  /** The moves between passages. */
  edges: MapEdge[];
}

/**
 * Adds an edge for each move out of a passage to `edges`.
 *
 * @param id - The passage id.
 * @param nodes - The passage body, or a branch of it.
 * @param conditional - Whether the nodes are inside an `{if}` branch.
 * @param edges - The list to add edges to.
 */
function outgoing(id: string, nodes: StoryNode[], conditional: boolean, edges: MapEdge[]): void {
  for (const n of nodes) {
    switch (n.kind) {
      case 'if':
        outgoing(id, n.then, true, edges);
        outgoing(id, n.else, true, edges);
        break;
      case 'choice':
        edges.push({
          from: id,
          to: n.choice.target,
          kind: 'choice',
          label: n.choice.text,
          conditional: conditional || !!n.choice.cond,
        });
        break;
      case 'check': {
        const label = n.check.label ?? n.check.source;
        edges.push(
          {
            from: id,
            to: n.check.success,
            kind: 'success',
            label: `${label}: success`,
            conditional,
          },
          {
            from: id,
            to: n.check.failure,
            kind: 'failure',
            label: `${label}: failure`,
            conditional,
          },
        );
        break;
      }
      case 'learning':
        edges.push({
          from: id,
          to: n.interaction.target,
          kind: 'learning',
          label: n.interaction.kind === 'spell' ? 'Build a word' : 'Count and answer',
          conditional,
        });
        break;
      case 'combat': {
        const opponents = [n.combat.enemy, ...(n.combat.enemyGroup ?? [])].join(' and ');
        edges.push(
          {
            from: id,
            to: n.combat.victory,
            kind: 'victory',
            label: `Defeat ${opponents}`,
            conditional,
          },
          {
            from: id,
            to: n.combat.defeat,
            kind: 'defeat',
            label: `Lose to ${opponents}`,
            conditional,
          },
        );
        if (n.combat.flee)
          edges.push({
            from: id,
            to: n.combat.flee,
            kind: 'flee',
            label: `Flee ${opponents}`,
            conditional,
          });
        break;
      }
      default:
        break;
    }
  }
}

/** Returns a read-only graph of passages and their outcomes, for author tools. */
export function storyMap(book: BookDef): StoryMap {
  const edges: MapEdge[] = [];
  for (const passage of Object.values(book.passages))
    outgoing(passage.id, passage.body, false, edges);

  const depth = new Map<string, number>();
  const order: string[] = [];
  const visit = (roots: string[], base: number) => {
    const queue = roots.filter((id) => !depth.has(id) && book.passages[id]);
    for (const id of queue) depth.set(id, base);
    while (queue.length) {
      const id = queue.shift()!;
      order.push(id);
      for (const edge of edges) {
        if (edge.from === id && !depth.has(edge.to) && book.passages[edge.to]) {
          depth.set(edge.to, depth.get(id)! + 1);
          queue.push(edge.to);
        }
      }
    }
  };
  visit([book.start], 0);
  const triggerTargets = new Set(book.triggers.map((trigger) => trigger.goto));
  visit([...triggerTargets], Math.max(0, ...depth.values()) + 1);
  visit(Object.keys(book.passages), Math.max(0, ...depth.values()) + 1);

  const nodes = order.map((id): MapNode => {
    const passage = book.passages[id];
    const ending = book.endings?.find((entry) => entry.passage === id);
    let hasShop = false;
    let enemyId: string | undefined;
    let enemyGroup: string[] | undefined;
    walkNodes(passage.body, (node) => {
      if (node.kind === 'shop') hasShop = true;
      if (node.kind === 'combat') {
        enemyId = node.combat.enemy;
        enemyGroup = node.combat.enemyGroup;
      }
    });
    return {
      id,
      file: passage.file,
      line: passage.line,
      depth: depth.get(id)!,
      start: id === book.start,
      terminal: !hasShop && !edges.some((edge) => edge.from === id),
      ...(ending ? { endingTitle: ending.title } : {}),
      ...(enemyId ? { enemyId } : {}),
      ...(enemyGroup?.length ? { enemyGroup } : {}),
      triggerTarget: triggerTargets.has(id),
    };
  });
  return { nodes, edges };
}
