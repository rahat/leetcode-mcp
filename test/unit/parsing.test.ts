import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { parseCompanyStats, parseProblemRef } from '../../src/leetcode/api.js';
import { msUntilNextUtcMidnight, TtlCache } from '../../src/util/cache.js';
import { cell, duration, problemTable } from '../../src/util/format.js';

describe('parseProblemRef', () => {
  it.each([
    ['two-sum', { slug: 'two-sum' }],
    ['Two Sum', { slug: 'two-sum' }],
    ["Pascal's Triangle", { slug: 'pascals-triangle' }],
    ['739', { id: 739 }],
    ['#739', { id: 739 }],
    ['739. Daily Temperatures', { id: 739 }],
    ['https://leetcode.com/problems/daily-temperatures/description/', { slug: 'daily-temperatures' }],
    ['leetcode.com/problems/two-sum', { slug: 'two-sum' }],
    ['  3Sum  ', { slug: '3sum' }],
  ])('%s', (input, expected) => {
    expect(parseProblemRef(input)).toEqual(expected);
  });
});

describe('parseCompanyStats', () => {
  it('parses a JSON string keyed by period', () => {
    const raw = JSON.stringify({
      'three-months': [
        { name: 'Google', slug: 'google', timesEncountered: 12 },
        { tagName: 'Meta', tagSlug: 'facebook', count: 3 },
      ],
    });
    expect(parseCompanyStats(raw)).toEqual({
      'three-months': [
        { name: 'Google', slug: 'google', timesEncountered: 12 },
        { name: 'Meta', slug: 'facebook', timesEncountered: 3 },
      ],
    });
  });

  it('returns null for missing or junk data', () => {
    expect(parseCompanyStats(null)).toBeNull();
    expect(parseCompanyStats('not json')).toBeNull();
    expect(parseCompanyStats({ a: 'x' })).toBeNull();
  });
});

describe('loadConfig', () => {
  it('cleans pasted cookie values', () => {
    const c = loadConfig({ LEETCODE_SESSION: ' "LEETCODE_SESSION=abc.def; Path=/" ', LEETCODE_CSRF_TOKEN: 'csrftoken=xyz' });
    expect(c.session).toBe('abc.def');
    expect(c.csrfToken).toBe('xyz');
  });

  it('strips quotes around just the value', () => {
    expect(loadConfig({ LEETCODE_SESSION: 'LEETCODE_SESSION="abc.def"' }).session).toBe('abc.def');
    expect(loadConfig({ LEETCODE_CSRF_TOKEN: "'xyz'" }).csrfToken).toBe('xyz');
  });

  it('treats empty values as absent and defaults the TTL scale', () => {
    const c = loadConfig({ LEETCODE_SESSION: '', LEETCODE_CACHE_TTL_SCALE: 'nope' });
    expect(c.session).toBeUndefined();
    expect(c.cacheTtlScale).toBe(1);
  });
});

describe('TtlCache', () => {
  it('expires entries and evicts oldest past capacity', () => {
    let now = 0;
    const cache = new TtlCache<number>(2, () => now);
    cache.set('a', 1, 100);
    cache.set('b', 2, 100);
    cache.set('c', 3, 100);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(2);
    now = 150;
    expect(cache.get('b')).toBeUndefined();
  });

  it('computes time until UTC midnight', () => {
    expect(msUntilNextUtcMidnight(Date.UTC(2026, 11, 16, 23, 0))).toBe(3_600_000);
  });
});

describe('format', () => {
  it('escapes table cells', () => {
    expect(cell('a|b\nc')).toBe('a\\|b c');
    expect(cell(null)).toBe('–');
  });

  it('formats durations', () => {
    expect(duration(5400)).toBe('1h 30m');
    expect(duration(3600)).toBe('1h');
    expect(duration(600)).toBe('10m');
  });

  it('renders a problem table with optional columns', () => {
    const t = problemTable(
      [{ frontendId: '1', title: 'Two Sum', titleSlug: 'two-sum', difficulty: 'Easy', acRate: 55.55, paidOnly: true, status: 'ac', frequency: 87.25, topicTags: [{ name: 'Array', slug: 'array' }] }],
      { showFrequency: true, showStatus: true },
    );
    expect(t).toContain('| # | Title | Slug | Difficulty | Frequency | Acceptance | Tags | Status |');
    expect(t).toContain('| 1 | Two Sum 🔒 | two-sum | Easy | 87.3 | 55.5% | Array | Solved |');
  });
});
