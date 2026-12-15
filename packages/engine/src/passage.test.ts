import { describe, expect, it } from 'vitest';
import { parseBody, parsePassages } from './passage';

describe('passage parser', () => {
  it('splits files into passages and records their lines', () => {
    const { passages, errors } = parsePassages('# Title\n\n## one\nHello\n\n## two\nWorld', 'a.md');
    expect(errors).toEqual([]);
    expect(passages.map((p) => [p.id, p.line])).toEqual([
      ['one', 3],
      ['two', 6],
    ]);
  });

  it('parses choices with hide and lock conditions', () => {
    const { nodes, errors } = parseBody(
      '[[Pick the lock -> vault | req: has(lockpick) && dex >= 3]]\n[[Sneak -> hall | if: a || b]]',
    );
    expect(errors).toEqual([]);
    expect(nodes).toMatchObject([
      {
        kind: 'choice',
        choice: {
          text: 'Pick the lock',
          target: 'vault',
          mode: 'lock',
          condSource: 'has(lockpick) && dex >= 3',
        },
      },
      {
        kind: 'choice',
        choice: { text: 'Sneak', target: 'hall', mode: 'hide', condSource: 'a || b' },
      },
    ]);
  });

  it('parses checks, effects and nested conditionals', () => {
    const { nodes, errors } = parseBody(
      '{give: gold 5}\n{stat: hp -1d4}\n{if: a}A{if: b}B{/if}{else}C{/if}\n{check: dex + 2d6 >= 9 -> ok | bad | Climb}',
    );
    expect(errors).toEqual([]);
    expect(nodes[0]).toMatchObject({
      kind: 'effect',
      effect: { kind: 'give', item: 'gold', amount: { kind: 'num', value: 5 } },
    });
    expect(nodes[1]).toMatchObject({
      kind: 'effect',
      effect: { kind: 'stat', stat: 'hp', op: '-', amount: { kind: 'dice' } },
    });
    expect(nodes[2]).toMatchObject({
      kind: 'if',
      then: [
        { kind: 'text', text: 'A' },
        { kind: 'if', then: [{ kind: 'text', text: 'B' }] },
      ],
      else: [{ kind: 'text', text: 'C' }],
    });
    expect(nodes.at(-1)).toMatchObject({
      kind: 'check',
      check: { success: 'ok', failure: 'bad', label: 'Climb', source: 'dex + 2d6 >= 9' },
    });
  });

  it('removes lines that only hold directives so paragraphs stay intact', () => {
    const { nodes } = parseBody('First line.\n{give: gold}\nSecond line.');
    expect(
      nodes.filter((n) => n.kind === 'text').map((n) => (n.kind === 'text' ? n.text : '')),
    ).toEqual(['First line.\n', 'Second line.']);
  });

  it('parses repeated spelling tiles, distractors and configurable math bounds', () => {
    const { nodes, errors } = parseBody(
      '{spell: Pop -> next | tiles: p p o | distractors: s | hint: It starts with P. | reveal: Mina shows you.}\n' +
        '{math: 9 + 5 -> next | max: 20 | objects: shells | hint: Count on. | reveal: Mina counts.}',
      4,
    );
    expect(errors).toEqual([]);
    expect(nodes).toMatchObject([
      {
        kind: 'learning',
        line: 4,
        interaction: {
          kind: 'spell',
          solution: 'pop',
          tiles: ['s', 'p', 'p', 'o'],
          length: 3,
          target: 'next',
        },
      },
      {
        kind: 'learning',
        line: 5,
        interaction: {
          kind: 'math',
          solution: 14,
          left: 9,
          operator: '+',
          right: 5,
          max: 20,
          objects: 'shells',
          target: 'next',
        },
      },
    ]);
  });

  it.each([
    ['{spell: -> next | tiles: c a t | hint: Listen. | reveal: Mina shows you.}', 'target word'],
    ['{spell: pop -> next | tiles: p o | hint: Listen. | reveal: Mina shows you.}', 'word letters'],
    ['{math: 8 + 3 -> next | objects: shells | hint: Count. | reveal: Mina counts.}', '0 to 10'],
    ['{math: 2 - 3 -> next | objects: shells | hint: Count. | reveal: Mina counts.}', '0 to 10'],
    [
      '{math: 0 + 0 -> next | objects: shells | max: 0 | hint: Count. | reveal: Mina counts.}',
      '1 to 100',
    ],
    ['{math: 2 + 3 -> next | objects: shells | reveal: Mina counts.}', 'needs one or two hints'],
  ])('rejects malformed learning directive %s', (directive, message) => {
    expect(parseBody(`Text.\n${directive}`, 4).errors).toEqual([
      { line: 5, message: expect.stringContaining(message) },
    ]);
  });

  it('leaves ordinary braces alone', () => {
    const { nodes, errors } = parseBody('A {curly} aside.');
    expect(errors).toEqual([]);
    expect(nodes).toEqual([{ kind: 'text', text: 'A {curly} aside.' }]);
  });

  it('reports errors with line numbers', () => {
    const { errors } = parsePassages('## start\nok\n[[No arrow]]\n{if: x}\nunclosed', 's.md');
    expect(errors).toEqual([
      { line: 3, message: expect.stringContaining('text -> passage_id') },
      { line: 4, message: expect.stringContaining('Unclosed {if') },
    ]);
  });
});
