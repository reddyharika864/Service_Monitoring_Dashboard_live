# ServicePulse

A compact operations dashboard for a 30-day service usage snapshot. It helps an operations lead spot elevated error rates and latency, compare request, reliability, and cost metrics with a complete preceding period, and inspect the underlying service-day records.

## Stack and architecture

- **API:** Node.js and Express, with a centralized deterministic normalizer and calculation layer.
- **UI:** React, Vite, and Recharts.
- **Tests:** Vitest for data normalization and calculations.
- **Data:** `backend/data/service-usage.json` is the supplied source snapshot. No database or external service is needed.

The API loads and normalizes the source once at startup. Routes validate filters and delegate filtering, summaries, and insights to the calculation layer. The browser uses API results for KPI calculations and charts, and shares one filter state across the page. Vite proxies `/api` to the backend during development.

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The API listens on port 3001. For production, `npm run build` creates the frontend bundle and `npm start` serves both the bundle and API from the port supplied in `PORT` (3001 locally if unset).

### Render web service

Configure the existing Render Web Service with:

- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`

The start process binds to `0.0.0.0` and Render’s `PORT`, serves `dist/`, and handles `/api/*` routes. Do not use `npm run build` as the start command: building is a finite task that exits and does not open a web port.

## Project layout

```text
backend/
  data/service-usage.json
  src/app.js
  src/server.js
  src/dataNormalizer.js
  src/calculations.js
src/main.jsx
src/styles.css
tests/data.test.js
```

## API

All endpoints return JSON. Usage endpoints accept optional `service`, `startDate`, `endDate`, and `search` query parameters. Dates use `YYYY-MM-DD`; date endpoints are inclusive. Unknown services, malformed dates, and reversed ranges receive HTTP 400 with a short error message.

| Endpoint | Response |
| --- | --- |
| `GET /api/health` | Status, accepted record count, processing timestamp |
| `GET /api/services` | Available normalized services |
| `GET /api/usage` | Filtered normalized records |
| `GET /api/usage/summary` | Requests, errors, weighted error rate, nonnegative cost, and prior period comparison when complete |
| `GET /api/usage/insights` | Explainable severity, metric, value, date, reason, and action |
| `GET /api/usage/data-quality` | Accepted/rejected records, warnings, duplicates, conflicts, and missing combinations |

## Metrics and operational rules

- **Requests:** sum of `requests` across selected valid records.
- **Error rate:** total errors divided by total requests, multiplied by 100. If requests are zero, rate is `null`.
- **Cost:** sum of nonnegative `cost_usd`. Negative values stay traceable in the data-quality response and are excluded from totals.
- **Latency:** displayed per service-day, with null observations omitted; the headline is the maximum valid observed p95. Per-service p95 values are never averaged into an overall percentile.
- **Period comparison:** compares against an immediately preceding equal-length period only when every selected service has an observation for each previous day. Missing/partial history is shown as unavailable.
- **Insights:** latest daily error rate warnings begin at 2% (critical at 4%); latest valid p95 warnings begin at 500 ms (critical at 1,200 ms). These are configurable operational heuristics, not SLAs.

## Dataset inspection and cleaning

The source contains 241 records spanning 30 dates (2026-10-01 through 2026-10-30) and eight expected services. The raw order has an out-of-order section; accepted records are sorted chronologically. The normalizer validates required fields, ISO dates, finite numeric values, nonnegative requests/errors/latency, and preserves null latency and legitimate zeros. Malformed rows are rejected with their original values and reason.

- October 12 `payments-api` has one identical duplicate. One copy is retained and the duplicate is reported.
- October 19 has two different rows for `payments-api` after case/whitespace normalization. Both rows are preserved in the conflict report and quarantined from calculations rather than choosing one.
- October 19 has no `web-gateway` row. The missing service-day is reported; no data is inferred.
- `search` on October 9 has a cost of -$130.28. The source row remains intact, is flagged, and does not reduce spending totals.
- Null p95 values on October 5 (`media-resize`) and October 15 (`auth-api`) remain null and are excluded from latency calculations.
- All service names are trimmed and case-normalized. The source JSON itself is not modified by the normalizer.

## Tests and build

```bash
npm test
npm run build
```

Tests use Node’s built-in runner for core normalization and Vitest with Supertest for API routes. They cover identical duplicate removal, conflicting duplicate quarantine, normalized names, negative cost exclusion, null latency, weighted error rate, inclusive date filtering, zero-request behavior, malformed filters, and the fixture’s known quality issues.

## Limitations and next improvement

This is a static snapshot, not a live telemetry collector; insights evaluate the latest available records and simple documented thresholds. If given more time, I would add rolling baseline trend rules and an explicit alert history so a lead can distinguish a new regression from a sustained condition.

The provided dataset was supplied for this assignment and is included as the application’s local fixture. No credentials, employer code, or secrets are required.
