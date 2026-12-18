import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../backend/src/app.js';

describe('usage API', () => {
  it('reports health and exposes the eight normalized services', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.records).toBe(238);
    const services = await request(app).get('/api/services').expect(200);
    expect(services.body.services).toHaveLength(8);
    expect(services.body.services).toContain('payments-api');
  });

  it('filters records by service and inclusive date range', async () => {
    const result = await request(app).get('/api/usage?service=search&startDate=2026-10-01&endDate=2026-10-02').expect(200);
    expect(result.body.records).toHaveLength(2);
    expect(result.body.records.every((row) => row.service === 'search')).toBe(true);
  });

  it('returns a weighted error rate and excludes negative cost from totals', async () => {
    const response = await request(app).get('/api/usage/summary?startDate=2026-10-01&endDate=2026-10-30').expect(200);
    expect(response.body.requests).toBeGreaterThan(0);
    expect(response.body.errorRate).toBeCloseTo(response.body.errors / response.body.requests * 100, 10);
    expect(response.body.cost).toBeGreaterThan(0);
    expect(response.body.excludedCostRecords).toBe(1);
  });

  it('rejects invalid ranges and unknown services with clear client errors', async () => {
    await request(app).get('/api/usage?startDate=2026-10-20&endDate=2026-10-01').expect(400);
    await request(app).get('/api/usage?startDate=nope').expect(400);
    await request(app).get('/api/usage?startDate=2026-99-99').expect(400);
    await request(app).get('/api/usage?service=search&service=ledger').expect(400);
    await request(app).get('/api/usage?service=unknown').expect(400);
  });

  it('delivers deterministic insights and a full data quality report', async () => {
    const insights = await request(app).get('/api/usage/insights').expect(200);
    expect(insights.body.insights.length).toBeGreaterThan(0);
    expect(insights.body.insights[0]).toMatchObject({ severity: expect.stringMatching(/critical|warning|informational/), service: expect.any(String), action: expect.any(String) });
    const quality = await request(app).get('/api/usage/data-quality').expect(200);
    expect(quality.body.qualitySummary.conflicts).toBe(1);
    expect(quality.body.qualitySummary.missingCombinations).toBe(1);
  });

  it('uses a JSON not-found response for unknown endpoints', async () => {
    const response = await request(app).get('/api/not-real').expect(404);
    expect(response.body.error).toBe('Endpoint not found.');
  });
});
