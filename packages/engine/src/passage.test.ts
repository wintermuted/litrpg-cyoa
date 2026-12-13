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
