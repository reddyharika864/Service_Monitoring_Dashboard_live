const EXPECTED_SERVICES = ['auth-api', 'payments-api', 'search', 'notifications', 'reports', 'media-resize', 'web-gateway', 'ledger'];
const isIsoDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const identity = (row) => JSON.stringify(row);
const serviceKey = (service) => String(service).trim().toLowerCase();

export function normalizeUsageData(rawRecords) {
  const rejectedRecords = [], warnings = [], duplicatesRemoved = [], conflictingRecords = [];
  if (!Array.isArray(rawRecords)) return { cleanedRecords: [], rejectedRecords: [{ index: null, reason: 'Dataset must be a JSON array', original: rawRecords }], warnings, duplicatesRemoved, conflictingRecords, missingCombinations: [], qualitySummary: { totalInput: 0, accepted: 0, rejected: 1, exactDuplicatesRemoved: 0, conflicts: 0, invalidValues: 0, missingLatency: 0, negativeCosts: 0, missingCombinations: 0 } };
  const valid = [];
  rawRecords.forEach((original, index) => {
    const errors = [];
    if (!original || typeof original !== 'object' || Array.isArray(original)) errors.push('Record must be an object');
    else {
      if (!isIsoDate(original.date)) errors.push('Invalid ISO date');
      if (typeof original.service !== 'string' || !original.service.trim()) errors.push('Service must be a non-empty string');
      if (typeof original.region !== 'string' || !original.region.trim()) errors.push('Region must be a non-empty string');
      for (const field of ['requests', 'errors']) if (typeof original[field] !== 'number' || !Number.isFinite(original[field]) || original[field] < 0 || original[field] > Number.MAX_SAFE_INTEGER) errors.push(`${field} must be a finite safe non-negative number`);
      if (typeof original.cost_usd !== 'number' || !Number.isFinite(original.cost_usd) || Math.abs(original.cost_usd) > Number.MAX_SAFE_INTEGER) errors.push('cost_usd must be a finite safe number');
      if (original.p95_ms !== null && (typeof original.p95_ms !== 'number' || !Number.isFinite(original.p95_ms) || original.p95_ms < 0 || original.p95_ms > Number.MAX_SAFE_INTEGER)) errors.push('p95_ms must be null or a finite safe non-negative number');
      if (typeof original.requests === 'number' && typeof original.errors === 'number' && original.errors > original.requests) errors.push('errors cannot exceed requests');
    }
    if (errors.length) { rejectedRecords.push({ index, reason: errors.join('; '), original }); return; }
    const normalized = { ...original, service: serviceKey(original.service), region: original.region.trim() };
    const unexpected = Object.keys(original).filter((key) => !['date', 'service', 'region', 'requests', 'errors', 'p95_ms', 'cost_usd'].includes(key));
    if (unexpected.length) warnings.push({ index, reason: `Unexpected fields preserved: ${unexpected.join(', ')}`, original });
    if (!EXPECTED_SERVICES.includes(normalized.service)) warnings.push({ index, reason: `Unexpected service: ${normalized.service}`, original });
    valid.push({ normalized, original, index });
  });

  const groups = new Map();
  for (const item of valid) { const key = `${item.normalized.date}|${item.normalized.service}`; groups.set(key, [...(groups.get(key) || []), item]); }
  const cleanedRecords = [];
  for (const [key, group] of groups) {
    const fingerprints = new Set(group.map((item) => identity(item.normalized)));
    if (fingerprints.size === 1) {
      const { normalized } = group[0]; cleanedRecords.push(normalized);
      if (group.length > 1) duplicatesRemoved.push({ key, count: group.length - 1, records: group.slice(1).map((item) => ({ index: item.index, original: item.original })) });
    } else {
      conflictingRecords.push({ key, records: group.map(({ original, index }) => ({ index, original })) });
      rejectedRecords.push(...group.map(({ original, index }) => ({ index, reason: 'Conflicting records for normalized service/date; quarantined as a group', original })));
    }
  }
  cleanedRecords.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  const allDates = [...new Set(valid.map(({ normalized }) => normalized.date))].sort();
  const allServices = [...new Set([...EXPECTED_SERVICES, ...valid.map(({ normalized }) => normalized.service)])].sort();
  const present = new Set(cleanedRecords.map((row) => `${row.date}|${row.service}`));
  for (const conflict of conflictingRecords) present.add(conflict.key);
  const missingCombinations = allDates.flatMap((date) => allServices.filter((service) => !present.has(`${date}|${service}`)).map((service) => ({ date, service })));
  for (const row of cleanedRecords) if (row.cost_usd < 0) warnings.push({ index: valid.find((item) => item.normalized.date === row.date && item.normalized.service === row.service)?.index, reason: 'Negative cost excluded from cost calculations', original: valid.find((item) => item.normalized.date === row.date && item.normalized.service === row.service)?.original });
  for (const row of cleanedRecords) if (row.p95_ms === null) warnings.push({ reason: 'Latency is missing; excluded from latency calculations', original: row });
  const qualitySummary = {
    totalInput: rawRecords.length, accepted: cleanedRecords.length, rejected: rejectedRecords.length,
    exactDuplicatesRemoved: duplicatesRemoved.reduce((n, group) => n + group.count, 0), conflicts: conflictingRecords.length,
    invalidValues: rejectedRecords.filter((record) => !record.reason.startsWith('Conflicting')).length,
    missingLatency: cleanedRecords.filter((row) => row.p95_ms === null).length,
    negativeCosts: cleanedRecords.filter((row) => row.cost_usd < 0).length,
    missingCombinations: missingCombinations.length
  };
  return { cleanedRecords, rejectedRecords, warnings, duplicatesRemoved, conflictingRecords, missingCombinations, qualitySummary };
}

export { EXPECTED_SERVICES };
