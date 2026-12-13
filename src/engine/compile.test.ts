import { describe, expect, it } from 'vitest';
import { compileFixture, COMBAT_MD, COMBAT_YAML, TEST_MD, TEST_YAML } from './testFixtures';

const errorsFor = (md: string, yaml = TEST_YAML) => compileFixture(yaml, md).errors.join('\n');

describe('book compiler', () => {
  it('compiles a valid book', () => {
    const out = compileFixture();
    expect(out.errors).toEqual([]);
    expect(out.book).toMatchObject({ slug: 'test-book', title: 'Test Book', start: 'start' });
    expect(Object.keys(out.book!.passages)).toHaveLength(8);
    expect(out.book!.version).toMatch(/^[0-9a-f]{8}$/);
  });

  it('reports broken links, unknown references and unreachable passages', () => {
    const errors = errorsFor(
      `${TEST_MD}\n## orphan\n[[Go -> nowhere]]\n{give: sword}\n{stat: mana +1}\n{if: mystery}x{/if}\n{check: has(shield) -> win | missing}`,
    );
    expect(errors).toContain("unknown passage 'nowhere'");
    expect(errors).toContain("Unknown item 'sword'");
    expect(errors).toContain("Unknown stat 'mana'");
    expect(errors).toContain("Unknown name 'mystery'");
    expect(errors).toContain("Unknown item 'shield'");
    expect(errors).toContain("Check goes to unknown passage 'missing'");
    expect(errors).toContain("Passage 'orphan' can't be reached");
  });

  it('reports syntax errors with file and line', () => {
    expect(errorsFor(TEST_MD.replace('[[Get hurt -> hurt]]', '[[Get hurt]]'))).toMatch(/story\.md:11: Choice "\[\[Get hurt\]\]"/);
  });

  it('reports duplicate passages', () => {
    expect(errorsFor(`${TEST_MD}\n## win\nAgain`)).toContain("Duplicate passage 'win'");
  });

  it('validates book.yaml', () => {
    const yaml = TEST_YAML.replace('start: start', 'start: nope').replace('if: hp <= 0', 'if: hp <= 1d6');
    const errors = errorsFor(TEST_MD, yaml);
    expect(errors).toContain("Start passage 'nope' does not exist");
    expect(errors).toContain('Dice rolls are not allowed here');
    expect(errorsFor(TEST_MD, TEST_YAML.replace('dex: 3', 'dex: 3\n  key: 1'))).toContain("'key' is used as both a stat and a item");
  });

  it('validates combat ids, outcomes, stat blocks and reachability', () => {
    const compile = (yaml = COMBAT_YAML, md = COMBAT_MD) => compileFixture(yaml, md).errors.join('\n');
    expect(compile()).toBe('');
    expect(compile(COMBAT_YAML, COMBAT_MD.replace('[[Leave -> escape]]', '').replace('{check: 1d6 > 0 -> win | lose}', ''))).toBe('');
    expect(compile(COMBAT_YAML, COMBAT_MD.replace('combat: goblin', 'combat: dragon'))).toContain("Unknown enemy 'dragon'");
    expect(compile(COMBAT_YAML, COMBAT_MD.replace('win | lose | escape}', 'absent | lose | escape}'))).toContain("Combat goes to unknown passage 'absent'");
  expect(compile(COMBAT_YAML, COMBAT_MD.replace('win | lose | escape}', 'toString | lose | escape}'))).toContain("Combat goes to unknown passage 'toString'");
    expect(compile(COMBAT_YAML.replace('hp: 20', 'hp: -1'))).toContain('hp must be a positive whole number');
    expect(compile(COMBAT_YAML.replace('heal: 4', 'heal: 0'))).toContain('heal must be a positive whole number');
    expect(compile(COMBAT_YAML.replace('defense: 10', 'defense: nope'))).toContain('defense must be a non-negative whole number');
    expect(compile(COMBAT_YAML.replace('  hp: { default: 10, min: 0, max: 10 }\n', ''))).toContain("require an 'hp' stat");
    expect(compile(COMBAT_YAML, COMBAT_MD.replace('[[Leave -> escape]]', '{combat: goblin -> win | lose}'))).toContain('Only one combat');
    expect(compile(COMBAT_YAML, COMBAT_MD.replace('combat: goblin -> win | lose | escape}', 'combat: goblin -> win}'))).toContain('Combat needs');
    expect(compile(COMBAT_YAML, '## fight\n{combat: goblin -> win | lose')).toContain('Unclosed directive');
  });
});
