import { describe, expect, it } from 'vitest';
import { normalizeUsageData } from '../backend/src/dataNormalizer.js';
import { filterRecords, summarize } from '../backend/src/calculations.js';

const row = (overrides = {}) => ({ date: '2026-10-01', service: ' Demo ', region: ' us-east-1 ', requests: 100, errors: 5, p95_ms: 20, cost_usd: 2, ...overrides });

describe('data normalization and calculations', () => {
  it('removes exact duplicates and normalizes service names', () => {
    const result = normalizeUsageData([row(), row()]);
    expect(result.cleanedRecords).toHaveLength(1);
    expect(result.cleanedRecords[0].service).toBe('demo');
    expect(result.duplicatesRemoved[0].count).toBe(1);
  });
  it('quarantines conflicting same-day records after case normalization', () => {
    const result = normalizeUsageData([row(), row({ service: 'DEMO', requests: 101 })]);
    expect(result.cleanedRecords).toHaveLength(0);
    expect(result.conflictingRecords).toHaveLength(1);
    expect(result.rejectedRecords).toHaveLength(2);
  });
  it('preserves null latency and excludes negative cost from totals', () => {
    const result = normalizeUsageData([row({ p95_ms: null, cost_usd: -3 })]);
    expect(result.cleanedRecords[0].p95_ms).toBeNull();
    expect(summarize(result.cleanedRecords).cost).toBe(0);
    expect(result.qualitySummary.negativeCosts).toBe(1);
  });
  it('calculates aggregate error rate and filters dates inclusively', () => {
    const rows = [row({ service: 'demo', errors: 10 }), row({ date: '2026-10-02', service: 'demo', requests: 100, errors: 0 })];
    expect(summarize(rows).errorRate).toBe(5);
    expect(filterRecords(rows, { startDate: '2026-10-02', endDate: '2026-10-02' })).toHaveLength(1);
  });
  it('returns null rate for zero requests and rejects malformed values safely', () => {
    expect(summarize([row({ requests: 0, errors: 0 })]).errorRate).toBeNull();
    const result = normalizeUsageData([row({ requests: -1 })]);
    expect(result.cleanedRecords).toHaveLength(0);
    expect(result.rejectedRecords).toHaveLength(1);
  });
});
