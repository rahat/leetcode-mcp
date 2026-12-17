import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collapseTabGroups, decodeEscapedMarkdown, extractPlaygroundIds, htmlToMarkdown, renderEditorial, selectSnippets } from '../../src/util/markdown.js';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

describe('htmlToMarkdown', () => {
  const html: string = fixture('problem-sample.json').question.content;
  const md = htmlToMarkdown(html);

  it('renders superscripts as ^', () => {
    expect(md).toContain('`j^th`');
    expect(md).toContain('10^5');
    expect(md).toContain('-10^9');
  });

  it('renders example <pre> blocks as fenced code without HTML', () => {
    expect(md).toContain('```\nInput: nums = [3,1,2,5]\nOutput: 4\n```');
    expect(md).not.toMatch(/<\/?(pre|strong|p)>/);
  });

  it('decodes entities and strips non-breaking spaces', () => {
    expect(md).toContain('1 <= nums.length');
    expect(md).not.toContain('&nbsp;');
    expect(md).not.toContain(' ');
  });

  it('preserves blank lines inside <pre> examples', () => {
    expect(htmlToMarkdown('<p>a</p><pre>x\n\n\n\ny</pre>')).toBe('a\n\n```\nx\n\n\n\ny\n```');
  });

  it('returns empty string for null', () => {
    expect(htmlToMarkdown(null)).toBe('');
  });
});

describe('decodeEscapedMarkdown', () => {
  it('undoes one layer of escaping', () => {
    expect(decodeEscapedMarkdown("a\\nb\\'c\\u2B50\\\\d")).toBe("a\nb'c⭐\\d");
  });

  it('keeps a literal backslash-n that belongs to the code', () => {
    // Source code `String.join("\n", v)` arrives escaped once more as `String.join("\\n", v)`.
    expect(decodeEscapedMarkdown('String.join(\\"\\\\n\\", v)')).toBe('String.join("\\n", v)');
  });

  it('handles surrogate-pair emoji', () => {
    expect(decodeEscapedMarkdown('\\uD83D\\uDE80')).toBe('🚀');
  });

  it('decodes the community solution fixture into real newlines', () => {
    const raw: string = fixture('community-solution-sample.json').ugcArticleSolutionArticle.content;
    const out = decodeEscapedMarkdown(raw);
    expect(out.startsWith('# Intuition\n')).toBe(true);
    expect(out).toContain("Each element's contribution");
    expect(out).toContain('```python3\nclass Solution:\n    def countPairs');
    expect(out).toContain('⭐ Thanks');
    expect(out).not.toContain('\\n');
  });
});

describe('editorial rendering', () => {
  const content: string = fixture('editorial-sample.json').question.solution.content;

  it('finds playground ids in order', () => {
    expect(extractPlaygroundIds(content)).toEqual(['SAMPLE01', 'SAMPLE02', 'SAMPLE03']);
  });

  it('inlines code for the requested language and drops embeds', () => {
    const pg = new Map([
      ['SAMPLE01', [{ langSlug: 'java', code: 'class BruteForce {}' }, { langSlug: 'python3', code: 'class Py: pass' }]],
      ['SAMPLE02', [{ langSlug: 'java', code: 'class TwoPass {}' }]],
    ]);
    const md = renderEditorial(content, pg, 'java');
    expect(md).toContain('```java\nclass BruteForce {}\n```');
    expect(md).toContain('```java\nclass TwoPass {}\n```');
    expect(md).not.toContain('class Py');
    expect(md).toContain('https://leetcode.com/playground/SAMPLE03/shared'); // unresolved playground → link
    expect(md).toContain('_(Video: https://leetcode.com/embed/video/100000001/?from=vimeo.com)_');
    expect(md).not.toMatch(/<iframe|<div|\[TOC\]|!\?!/);
    expect(md).toContain('_(Slideshow omitted)_');
    expect(md).toContain('$$O(n^2)$$');
  });

  it('never alters inserted code (entities, HTML-like strings, blank lines)', () => {
    const code = 'x = "&nbsp;"\ny = "<div></div>"\ns = """a\n\n\n\nb"""';
    const pg = new Map([['SAMPLE01', [{ langSlug: 'python3', code }]]]);
    expect(renderEditorial(content, pg, undefined)).toContain('```python\n' + code + '\n```');
  });

  it('keeps editorial-native fenced code untouched', () => {
    const md = renderEditorial('Intro&nbsp;text\n\n```js\nconst s = "&nbsp;";\n\n\n\nf();\n```', new Map(), undefined);
    expect(md).toBe('Intro text\n\n```js\nconst s = "&nbsp;";\n\n\n\nf();\n```');
  });

  it.each([
    ['tilde fence', '~~~python\ns = "&nbsp;"\n~~~'],
    ['four-backtick fence', '````md\n```\n&nbsp;\n```\n````'],
    ['indented fence', '   ```js\nconst d = "<div></div>";\n   ```'],
    ['unclosed fence', '```py\nx = "&nbsp;"'],
  ])('leaves a %s untouched', (_name, src) => {
    expect(renderEditorial(src, new Map(), undefined)).toBe(src);
  });

  it('does not swap a playground iframe that is written inside a code block', () => {
    const src = '```html\n<iframe src="https://leetcode.com/playground/AAAA/shared"></iframe>\n```';
    expect(renderEditorial(src, new Map([['AAAA', [{ langSlug: 'python3', code: 'x' }]]]), undefined)).toBe(src);
  });

  it('notes when the language is missing', () => {
    const pg = new Map([['SAMPLE01', [{ langSlug: 'cpp', code: 'x' }]]]);
    expect(renderEditorial(content, pg, 'rust')).toContain('No rust code for this approach; available: cpp');
  });
});

describe('editorial with tabbed fenced code (Premium format)', () => {
  // Synthetic stand-in for the Premium editorial format (no LeetCode content is stored in the repo).
  const tab = (group: string, lang: string, label: string, code: string) => '```' + lang + ' [' + group + '-' + label + ']\n' + code + '\n```';
  const approach = (n: number) =>
    [
      `### Approach ${n}`,
      '',
      'Prose with $$O(n)$$ and&nbsp;an entity.',
      '',
      [tab(`pg${n}`, 'cpp', 'C++', `int a${n};`), tab(`pg${n}`, 'python3', 'Python3', `a${n} = 0`), tab(`pg${n}`, 'java', 'Java', `int a${n} = 0;`), tab(`pg${n}`, 'golang', 'Go', `var a${n} int`)].join('\n'),
      '',
    ].join('\n');
  const content = ['[TOC]', approach(1), approach(2), approach(3)].join('\n');

  it('keeps only the requested language per tab group, with a clean info string', () => {
    const md = renderEditorial(content, new Map(), 'java');
    expect(md).toContain('```java\n');
    expect(md).not.toMatch(/```(cpp|python|golang|csharp)/);
    expect(md).not.toMatch(/\[pg\d+-/);
    expect(md).toContain('```java\nint a3 = 0;\n```');
    expect(md.match(/```java/g)).toHaveLength(3);
    expect(md).toContain('Prose with $$O(n)$$ and an entity.');
  });

  it('defaults to python3', () => {
    const md = renderEditorial(content, new Map(), undefined);
    expect(md).toContain('```python\n');
    expect(md).not.toContain('```java');
  });

  it('only groups adjacent tabs of the same group', () => {
    const src = '```cpp [a-C++]\nA\n```\n```java [a-Java]\nB\n```\n\ntext\n\n```java [b-Java]\nC\n```';
    const groups: string[][] = [];
    collapseTabGroups(src, (s) => (groups.push(s.map((x) => x.code)), ''));
    expect(groups).toEqual([['A', 'B'], ['C']]);
  });
});

describe('selectSnippets', () => {
  const s = [
    { langSlug: 'cpp', code: 'c' },
    { langSlug: 'python3', code: 'p' },
    { langSlug: 'golang', code: 'g' },
  ];
  it('defaults to python3', () => expect(selectSnippets(s, undefined).map((x) => x.langSlug)).toEqual(['python3']));
  it('matches fence aliases', () => expect(selectSnippets(s, 'go').map((x) => x.langSlug)).toEqual(['golang']));
  it('supports all', () => expect(selectSnippets(s, 'all')).toHaveLength(3));
  it('falls back to first when no python', () => expect(selectSnippets([s[0]!], undefined)[0]!.langSlug).toBe('cpp'));
});
