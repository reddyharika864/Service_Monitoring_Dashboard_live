import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeUsageData } from './dataNormalizer.js';
import { buildInsights, filterRecords, getSummaryWithComparison } from './calculations.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.join(here, '../data/service-usage.json');
const clientBuildPath = path.resolve(here, '../../dist');
let data;
try { data = normalizeUsageData(JSON.parse(fs.readFileSync(sourcePath, 'utf8'))); }
catch { data = normalizeUsageData(null); }

export const app = express();
app.use(cors()); app.use(express.json());
const isIsoDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
function validateQuery(req, res, next) {
  const { service, startDate, endDate } = req.query;
  for (const key of ['service', 'startDate', 'endDate', 'search']) if (req.query[key] !== undefined && typeof req.query[key] !== 'string') return res.status(400).json({ error: `Query parameter '${key}' must have one value.` });
  if ((startDate && !isIsoDate(startDate)) || (endDate && !isIsoDate(endDate))) return res.status(400).json({ error: 'Dates must be valid calendar dates in YYYY-MM-DD format.' });
  if (startDate && endDate && startDate > endDate) return res.status(400).json({ error: 'startDate must be on or before endDate.' });
  if (service && service.trim().toLowerCase() !== 'all' && ![...new Set(data.cleanedRecords.map((r) => r.service))].includes(service.trim().toLowerCase())) return res.status(400).json({ error: 'Unknown service.' });
  next();
}
function filters(req) { return { service: req.query.service?.trim(), startDate: req.query.startDate, endDate: req.query.endDate, search: req.query.search }; }

app.get('/api/health', (_req, res) => res.json({ status: data.rejectedRecords.length ? 'degraded' : 'ok', service: 'ServicePulse API', records: data.cleanedRecords.length, processedAt: new Date().toISOString() }));
app.get('/api/services', (_req, res) => res.json({ services: [...new Set(data.cleanedRecords.map((row) => row.service))].sort() }));
app.get('/api/usage', validateQuery, (req, res) => res.json({ records: filterRecords(data.cleanedRecords, filters(req)) }));
app.get('/api/usage/summary', validateQuery, (req, res) => res.json(getSummaryWithComparison(data.cleanedRecords, filters(req))));
app.get('/api/usage/insights', validateQuery, (req, res) => res.json({ insights: buildInsights(filterRecords(data.cleanedRecords, filters(req))) }));
app.get('/api/usage/data-quality', (_req, res) => res.json(data));
app.use(express.static(clientBuildPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(clientBuildPath, 'index.html'), (error) => { if (error) next(); });
});
app.use((_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
app.use((err, _req, res, _next) => { res.status(500).json({ error: 'An unexpected server error occurred.' }); });

