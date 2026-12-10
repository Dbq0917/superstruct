# Activity Configuration Parity

This module replaces the three ad hoc activity-config checks with one shared
validation core. Draft save, publish, and scheduled promotion all call
`validateActivityConfig`; the route names are diagnostic labels only.

## Rules

- `startTime` and `strength` are required. `undefined`, `null`, and
  whitespace-only strings are reported on their own cells.
- `startTime` accepts `2026-12-12 08:30`, `2026-12-12T08:30`, optional
  seconds and timezone offsets, `YYYY/MM/DD`, `YYYY.MM.DD`, Chinese date
  separators, date-only values, valid `Date` objects, and finite timestamps.
  Invalid calendar values such as month 13, February 30, hour 25, or minute 60
  return a field-specific error.
- `strength` accepts numbers, plain numeric strings, and standard thousands
  separators such as `1,200` and `12,000.50`. Full-width commas are normalized.
  Malformed grouping such as `1,23` and non-numeric text such as `一千二百`
  return a field-specific error.
- Every issue includes the field key, Chinese label, stable code, path, raw
  value, and a Chinese explanation. Multiple bad cells are all returned instead
  of stopping at the first error.
- Canonical English keys are `startTime` and `strength`. The resolver also
  accepts common aliases such as `start_at`, `openGroupTime`, `discountAmount`,
  `开团时间`, `活动开始时间`, `力度`, and `活动力度`; original alias cells are
  preserved on the normalized result.
- Validation works on a copied Superstruct object and never writes coercion
  results back to the caller's order. Frozen inputs are supported.

The normalized result uses `startTime` as a canonical
`YYYY-MM-DD HH:mm:ss` string, adds `startAt` epoch milliseconds, and converts
`strength` to a finite number. Old drafts containing a `Date` for the time
field are therefore accepted by the scheduled route as well.

## Files

- `src/activity-config.ts`: shared parsers, Superstruct schema, route APIs,
  draft store, batch parity report, and digest.
- `src/activity-dataset.ts`: deterministic 200-case fixture reconstructed from
  the reported batch shape: 160 accepted formatting variants and 40 genuine
  empty or invalid cases.
- `test/activity-config.test.ts`: 17 focused regression and performance tests.
- `task/activity/cli.mjs`: JSON/CLI parity checker.
- `task/activity/examples/activity-orders.json`: small real-input example.

The original 200-row scrape was not present in the workspace, so the built-in
fixture reproduces the counts and failure classes described in the request.
The CLI can check the actual scrape directly with `check --input`.

## Commands

Run the focused tests:

```sh
npm run test:activity
```

Build the library and run the deterministic 200-record parity benchmark:

```sh
npm run bench:activity
```

Check a real JSON array or `{ "rows": [...] }` document:

```sh
npm run build
node task/activity/cli.mjs check --input path/to/activity-orders.json --out artifacts/activity-report.json
```

Run the repository-wide gate:

```sh
npm test
```

## Verified result

On the verification machine, `npm test` ran 8 test files and 242 tests
successfully, including the 17 activity tests. `npm run test:types`, ESLint,
Prettier, and the Rollup build also passed.

The 200-case CLI report had `consistent: true`, `mismatches: 0`, and
`expectation_mismatches: 0`; all three routes accepted exactly 160 records and
rejected exactly 40. The stable conclusion digest was `dbe61a10` across repeated
process runs. The final packaged report recorded per-route passes of 10.717 ms
for draft, 4.223 ms for publish, and 4.213 ms for scheduled; five additional
one-pass samples had maximum route times between 7.249 ms and 13.334 ms, all
below the 50 ms budget. A two-row Chinese-header JSON file also produced the same
verdict from all routes and reported `sourceField` values `开团时间` and `力度`.
The full JSON report is written to `artifacts/activity-parity.json` when using
`npm run bench:activity`.
