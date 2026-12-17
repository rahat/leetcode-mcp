import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
  emDelimiter: '_',
});

// 10<sup>5</sup> → 10^5, x<sub>i</sub> → x_i (LeetCode constraints use these constantly).
turndown.addRule('sup', {
  filter: 'sup',
  replacement: (content) => `^${content}`,
});
turndown.addRule('sub', {
  filter: 'sub',
  replacement: (content) => `_${content}`,
});

// LeetCode examples are <pre> blocks containing <strong> labels rather than <pre><code>.
turndown.addRule('preformatted', {
  filter: (node) => node.nodeName === 'PRE',
  replacement: (_content, node) => {
    const text = (node.textContent ?? '').replace(/ /g, ' ').replace(/\n+$/, '');
    return `\n\n\`\`\`\n${text}\n\`\`\`\n\n`;
  },
});

turndown.addRule('image', {
  filter: 'img',
  replacement: (_content, node) => {
    const el = node as unknown as { getAttribute(name: string): string | null };
    const src = el.getAttribute('src') ?? '';
    const alt = el.getAttribute('alt') ?? 'image';
    return src ? `![${alt}](${src})` : '';
  },
});

export interface MarkdownSegment {
  code: boolean;
  text: string;
}

/**
 * Split Markdown into prose and fenced-code segments, following CommonMark fence rules: an opening
 * fence is 3+ backticks or tildes indented at most 3 spaces; it closes on a line of the same
 * character at least as long; an unclosed fence runs to the end of the document.
 */
export function splitFences(md: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  let buf = '';
  let fence: { ch: string; len: number } | null = null;
  for (const line of md.split(/(?<=\n)/)) {
    const bare = line.replace(/\r?\n$/, '');
    if (!fence) {
      const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(bare);
      // A backtick fence's info string may not contain backticks (that would be inline code).
      if (open && !(open[1]![0] === '`' && open[2]!.includes('`'))) {
        if (buf) segments.push({ code: false, text: buf });
        buf = line;
        fence = { ch: open[1]![0]!, len: open[1]!.length };
      } else {
        buf += line;
      }
    } else {
      buf += line;
      const close = /^ {0,3}(`+|~+)[ \t]*$/.exec(bare);
      if (close && close[1]![0] === fence.ch && close[1]!.length >= fence.len) {
        segments.push({ code: true, text: buf });
        buf = '';
        fence = null;
      }
    }
  }
  if (buf) segments.push({ code: fence !== null, text: buf });
  return segments;
}

/** Apply `fn` to prose only, leaving fenced code blocks byte-for-byte intact. */
function outsideFences(md: string, fn: (prose: string) => string): string {
  return splitFences(md)
    .map((seg) => (seg.code ? seg.text : fn(seg.text)))
    .join('');
}

function tidy(md: string): string {
  return outsideFences(md, (prose) =>
    prose
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n'),
  )
    // Drop leading blank lines (not indentation, which can be significant) and trailing whitespace.
    .replace(/^(?:[ \t]*\r?\n)+/, '')
    .replace(/\s+$/, '');
}

/** Convert LeetCode problem-statement HTML into compact Markdown. */
export function htmlToMarkdown(html: string | null | undefined): string {
  if (!html) return '';
  return tidy(turndown.turndown(html));
}

/**
 * Community solution bodies arrive as Markdown that has been string-escaped once more
 * (literal `\n`, `\'`, `\uXXXX`). Undo that single layer of escaping.
 */
export function decodeEscapedMarkdown(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/\\(u[0-9a-fA-F]{4}|n|t|r|'|"|\\)/g, (_m, esc: string) => {
    switch (esc) {
      case 'n':
        return '\n';
      case 't':
        return '\t';
      case 'r':
        return '';
      case "'":
        return "'";
      case '"':
        return '"';
      case '\\':
        return '\\';
      default:
        return String.fromCharCode(parseInt(esc.slice(1), 16));
    }
  });
}

const PLAYGROUND_IFRAME = /<iframe[^>]*src="https:\/\/leetcode\.com\/playground\/([A-Za-z0-9]+)\/shared"[^>]*>\s*<\/iframe>/gi;

/** UUIDs of the code playgrounds embedded in an editorial, in order of appearance. */
export function extractPlaygroundIds(content: string): string[] {
  return [...content.matchAll(PLAYGROUND_IFRAME)].map((m) => m[1]!);
}

export interface PlaygroundSnippet {
  langSlug: string;
  code: string;
}

const FENCE_LANG: Record<string, string> = {
  python3: 'python',
  python: 'python',
  golang: 'go',
  csharp: 'csharp',
  cpp: 'cpp',
  mysql: 'sql',
  mssql: 'sql',
  oraclesql: 'sql',
  postgresql: 'sql',
  pythondata: 'python',
};

export function fenceLang(langSlug: string): string {
  return FENCE_LANG[langSlug] ?? langSlug;
}

/** Pick snippets for the requested language (or `all`), falling back to python3, then the first one. */
export function selectSnippets(snippets: PlaygroundSnippet[], language: string | undefined): PlaygroundSnippet[] {
  if (!snippets.length) return [];
  const want = language?.toLowerCase();
  if (want === 'all') return snippets;
  if (want) {
    const match = snippets.filter((s) => s.langSlug.toLowerCase() === want || fenceLang(s.langSlug) === want);
    return match;
  }
  const py = snippets.find((s) => s.langSlug === 'python3') ?? snippets.find((s) => s.langSlug === 'python');
  return [py ?? snippets[0]!];
}

/** Render the snippets chosen for `language` as fenced blocks, or a short note when none match. */
function renderSnippets(all: PlaygroundSnippet[], language: string | undefined, fallbackUrl?: string): string {
  const chosen = selectSnippets(all, language);
  if (!chosen.length) {
    if (!all.length) return fallbackUrl ? `_(Code: ${fallbackUrl})_` : '';
    return `_(No ${language} code for this approach; available: ${all.map((s) => s.langSlug).join(', ')})_`;
  }
  return chosen.map((s) => `\`\`\`${fenceLang(s.langSlug)}\n${s.code.replace(/\s+$/, '')}\n\`\`\``).join('\n\n');
}

/** A fenced block that is one tab of a multi-language group: ```java [pg1-Java] */
const TAB_FENCE = /^```([^\s`[]+)[ \t]*\[([^\]\s-]+)-[^\]\n]*\][ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;

/**
 * Newer editorials inline every language as consecutive fenced "tabs" sharing a group id
 * (`[pg1-C++]`, `[pg1-Java]`, ...). Replace each group with `render(snippets)` so only the
 * requested language survives.
 */
export function collapseTabGroups(md: string, render: (snippets: PlaygroundSnippet[]) => string): string {
  const matches = [...md.matchAll(TAB_FENCE)];
  if (!matches.length) return md;
  let out = '';
  let cursor = 0;
  for (let i = 0; i < matches.length; ) {
    const first = matches[i]!;
    const group = first[2];
    const snippets: PlaygroundSnippet[] = [{ langSlug: first[1]!, code: first[3]! }];
    let end = first.index + first[0].length;
    let j = i + 1;
    while (j < matches.length && matches[j]![2] === group && md.slice(end, matches[j]!.index).trim() === '') {
      snippets.push({ langSlug: matches[j]![1]!, code: matches[j]![3]! });
      end = matches[j]!.index + matches[j]![0].length;
      j++;
    }
    out += md.slice(cursor, first.index) + render(snippets);
    cursor = end;
    i = j;
  }
  return out + md.slice(cursor);
}

/**
 * Turn an editorial's Markdown+HTML into clean Markdown: drop the TOC marker, video embeds and
 * slide carousels, and replace playground iframes with the actual code.
 */
export function renderEditorial(
  content: string,
  playgrounds: Map<string, PlaygroundSnippet[]>,
  language: string | undefined,
): string {
  // Swap code (playground iframes and tabbed fence groups) for placeholders first; the real code is
  // inserted only after all prose cleanup, so entity/HTML stripping can never alter it
  // (e.g. a string literal containing "&nbsp;").
  const inserts: string[] = [];
  const placeholder = (block: string) => {
    inserts.push(block);
    return `\n\n@@LCMCP_CODE_${inserts.length - 1}@@\n\n`;
  };

  let md = collapseTabGroups(content, (snippets) => placeholder(renderSnippets(snippets, language)));

  // Everything below touches prose only: an iframe or entity written inside a code block stays as is.
  md = outsideFences(md, (prose) =>
    prose
      .replace(PLAYGROUND_IFRAME, (_m, uuid: string) =>
        placeholder(renderSnippets(playgrounds.get(uuid) ?? [], language, `https://leetcode.com/playground/${uuid}/shared`)),
      )
      .replace(/^\s*\[TOC\]\s*$/gm, '')
      // Video embeds (and their wrapper divs) → a short link.
      .replace(
        /<div[^>]*>\s*<div class="video-container">\s*<iframe[^>]*src="([^"]+)"[^>]*>\s*<\/iframe>\s*<\/div>\s*<\/div>/gi,
        (_m, src: string) => `_(Video: ${src})_`,
      )
      .replace(/<iframe[^>]*src="([^"]+)"[^>]*>\s*<\/iframe>/gi, (_m, src: string) => `_(Embedded: ${src})_`)
      // Slide carousels: !?!../Documents/xxx.json:960,540!?!
      .replace(/!\?![^!]*!\?!/g, '_(Slideshow omitted)_')
      .replace(/<div>\s*(&nbsp;)?\s*<\/div>/gi, '')
      .replace(/&nbsp;/g, ' '),
  );

  return tidy(md).replace(/@@LCMCP_CODE_(\d+)@@/g, (_m, i: string) => inserts[Number(i)] ?? '');
}
