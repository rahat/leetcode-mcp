import type { ProblemSummary, TopicTag } from '../leetcode/types.js';

export const SITE = 'https://leetcode.com';

export function problemUrl(slug: string): string {
  return `${SITE}/problems/${slug}/`;
}

/** Escape a value for use inside a Markdown table cell. */
export function cell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '–';
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function table(headers: string[], rows: unknown[][]): string {
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${r.map(cell).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

export function pct(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined || Number.isNaN(value) ? '–' : `${value.toFixed(digits)}%`;
}

export function tagList(tags: TopicTag[] | null | undefined, max = 6): string {
  if (!tags?.length) return '';
  const names = tags.slice(0, max).map((t) => t.name);
  return tags.length > max ? `${names.join(', ')} +${tags.length - max}` : names.join(', ');
}

const STATUS_LABEL: Record<string, string> = {
  ac: 'Solved',
  AC: 'Solved',
  SOLVED: 'Solved',
  notac: 'Attempted',
  TRIED: 'Attempted',
  ATTEMPTED: 'Attempted',
  TO_DO: '',
  NOT_STARTED: '',
};

export function statusLabel(status: string | null | undefined): string {
  if (!status) return '';
  return STATUS_LABEL[status] ?? status;
}

export function problemTable(problems: ProblemSummary[], opts: { showStatus?: boolean; showFrequency?: boolean } = {}): string {
  const headers = ['#', 'Title', 'Slug', 'Difficulty', 'Acceptance', 'Tags'];
  if (opts.showFrequency) headers.splice(4, 0, 'Frequency');
  if (opts.showStatus) headers.push('Status');
  const rows = problems.map((p) => {
    const row: unknown[] = [p.frontendId, p.paidOnly ? `${p.title} 🔒` : p.title, p.titleSlug, p.difficulty, pct(p.acRate), tagList(p.topicTags)];
    if (opts.showFrequency) row.splice(4, 0, p.frequency === null ? '–' : Number(p.frequency).toFixed(1));
    if (opts.showStatus) row.push(statusLabel(p.status));
    return row;
  });
  return table(headers, rows);
}

export function utcDateTime(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().replace('T', ' ').replace(/:\d\d\.\d+Z$/, ' UTC');
}

export function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** Hard cap on response size so one tool call can't flood the model's context. */
export function truncate(text: string, max = 60_000): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n\n…(truncated ${text.length - max} characters)`;
}
