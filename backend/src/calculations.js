export function summarize(records) {
  const requests = records.reduce((sum, row) => sum + row.requests, 0);
  const errors = records.reduce((sum, row) => sum + row.errors, 0);
  const cost = records.reduce((sum, row) => sum + (row.cost_usd >= 0 ? row.cost_usd : 0), 0);
  return { requests, errors, errorRate: requests === 0 ? null : errors / requests * 100, cost: Math.round(cost * 100) / 100, excludedCostRecords: records.filter((row) => row.cost_usd < 0).length };
}

export function filterRecords(records, { service, startDate, endDate, search } = {}) {
  return records.filter((row) => (!service || service === 'all' || row.service === service.toLowerCase().trim()) && (!startDate || row.date >= startDate) && (!endDate || row.date <= endDate) && (!search || `${row.service} ${row.region} ${row.date}`.toLowerCase().includes(search.toLowerCase().trim())));
}

const day = (date) => new Date(`${date}T00:00:00Z`).getTime();
export function getSummaryWithComparison(allRecords, filters) {
  const rows = filterRecords(allRecords, filters); const current = summarize(rows);
  if (!filters.startDate || !filters.endDate) return { ...current, previous: null, changes: null };
  const days = Math.round((day(filters.endDate) - day(filters.startDate)) / 86400000) + 1;
  const prevEnd = new Date(day(filters.startDate) - 86400000).toISOString().slice(0, 10);
  const prevStart = new Date(day(prevEnd) - (days - 1) * 86400000).toISOString().slice(0, 10);
  const previousRows = filterRecords(allRecords, { ...filters, startDate: prevStart, endDate: prevEnd });
  const expectedServices = filters.service && filters.service !== 'all' ? 1 : new Set(allRecords.map((row) => row.service)).size;
  const completeDates = new Set(previousRows.map((row) => row.date)).size === days;
  const completeRows = previousRows.length === days * expectedServices;
  const previous = completeDates && completeRows ? summarize(previousRows) : null;
  const change = (now, before) => before === null || before === 0 ? null : (now - before) / before * 100;
  return { ...current, previous, changes: previous ? { requests: change(current.requests, previous.requests), errorRate: change(current.errorRate, previous.errorRate), cost: change(current.cost, previous.cost) } : null, comparisonPeriod: { startDate: prevStart, endDate: prevEnd, complete: Boolean(previous) } };
}

export function buildInsights(records) {
  const services = [...new Set(records.map((r) => r.service))];
  const insights = [];
  for (const service of services) {
    const rows = records.filter((r) => r.service === service).sort((a, b) => a.date.localeCompare(b.date));
    const latest = rows.at(-1); if (!latest) continue;
    const errRate = latest.requests ? latest.errors / latest.requests * 100 : 0;
    if (errRate >= 2) insights.push({ service, severity: errRate >= 4 ? 'critical' : 'warning', metric: 'Error rate', currentValue: errRate, baselineValue: 2, percentageChange: null, reason: `Latest daily error rate is ${errRate.toFixed(2)}%, above the 2% warning heuristic.`, date: latest.date, action: 'Inspect recent error classes and upstream dependencies.' });
    const validLatency = rows.filter((r) => r.p95_ms !== null); const latency = validLatency.at(-1);
    if (latency && latency.p95_ms >= 500) insights.push({ service, severity: latency.p95_ms >= 1200 ? 'critical' : 'warning', metric: 'P95 latency', currentValue: latency.p95_ms, baselineValue: 500, percentageChange: null, reason: `Latest valid p95 is ${latency.p95_ms} ms, above the 500 ms warning heuristic.`, date: latency.date, action: 'Check service traces, saturation, and recent deployments.' });
  }
  return insights.sort((a, b) => ({ critical: 0, warning: 1, informational: 2 }[a.severity] - { critical: 0, warning: 1, informational: 2 }[b.severity] || Number(b.currentValue) - Number(a.currentValue)));
}
