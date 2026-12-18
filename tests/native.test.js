import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeUsageData } from '../backend/src/dataNormalizer.js';
import { filterRecords, summarize } from '../backend/src/calculations.js';

const fixture = (changes = {}) => ({ date: '2026-10-01', service: 'Demo', region: 'us-east-1', requests: 100, errors: 5, p95_ms: 15, cost_usd: 4, ...changes });

test('removes identical duplicates after trimming and case-normalizing service names', () => {
  const result = normalizeUsageData([fixture(), fixture({ service: ' demo ' })]);
  assert.equal(result.cleanedRecords.length, 1);
  assert.equal(result.cleanedRecords[0].service, 'demo');
  assert.equal(result.qualitySummary.exactDuplicatesRemoved, 1);
});

test('quarantines conflicting records as a group instead of selecting one', () => {
  const result = normalizeUsageData([fixture(), fixture({ service: 'DEMO', requests: 101 })]);
  assert.equal(result.cleanedRecords.length, 0);
  assert.equal(result.conflictingRecords.length, 1);
  assert.equal(result.rejectedRecords.length, 2);
});

test('keeps missing latency null, flags negative costs, and excludes them from spend', () => {
  const result = normalizeUsageData([fixture({ p95_ms: null, cost_usd: -130.28 })]);
  assert.equal(result.cleanedRecords[0].p95_ms, null);
  assert.equal(summarize(result.cleanedRecords).cost, 0);
  assert.equal(result.qualitySummary.negativeCosts, 1);
});

test('uses aggregate errors over aggregate requests and filters dates inclusively', () => {
  const rows = [fixture({ requests: 100, errors: 10 }), fixture({ date: '2026-10-02', requests: 300, errors: 0 })];
  assert.equal(summarize(rows).errorRate, 2.5);
  assert.deepEqual(filterRecords(rows, { startDate: '2026-10-02', endDate: '2026-10-02' }), [rows[1]]);
});

test('handles zero requests and rejects negative request counts', () => {
  assert.equal(summarize([fixture({ requests: 0, errors: 0 })]).errorRate, null);
  assert.equal(normalizeUsageData([fixture({ requests: -1 })]).rejectedRecords.length, 1);
});

test('source snapshot normalizes chronologically and reports known anomalies', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../backend/data/service-usage.json', import.meta.url)));
  const result = normalizeUsageData(source);
  assert.equal(result.qualitySummary.totalInput, 241);
  assert.equal(result.qualitySummary.accepted, 238);
  assert.equal(result.qualitySummary.exactDuplicatesRemoved, 1);
  assert.equal(result.conflictingRecords[0].key, '2026-10-19|payments-api');
  assert.deepEqual(result.missingCombinations, [{ date: '2026-10-19', service: 'web-gateway' }]);
  assert.ok(result.cleanedRecords.every((row, index, all) => index === 0 || all[index - 1].date <= row.date));
});
