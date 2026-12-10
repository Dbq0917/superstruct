#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import {
  ACTIVITY_PERFORMANCE_BUDGET_MS,
  createActivityDataset,
  runActivityParity,
} from '../../dist/index.mjs'

function printHelp() {
  process.stdout.write(`Usage:
  node task/activity/cli.mjs parity [--threshold-ms <ms>] [--out <path>]
  node task/activity/cli.mjs check --input <path> [--threshold-ms <ms>] [--out <path>]

Commands:
  parity       Run the deterministic 200-record fixture through draft, publish,
               and scheduled routes.
  check        Run a JSON array or {"cases"|"rows"|"orders": [...]} document.

Options:
  --input <path>       JSON input for the check command.
  --threshold-ms <ms>  Per-route budget for 200 records (default: 50).
  --out <path>         Write the full JSON report to this path.
  --help               Show this help.
`)
}

function parseCliArguments(argv) {
  const parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', default: false },
      demo: { type: 'boolean', default: false },
      input: { type: 'string' },
      out: { type: 'string' },
      'threshold-ms': {
        type: 'string',
        default: String(ACTIVITY_PERFORMANCE_BUDGET_MS),
      },
    },
  })

  const thresholdMs = Number(parsed.values['threshold-ms'])
  if (!Number.isFinite(thresholdMs) || thresholdMs <= 0) {
    throw new RangeError(
      `Invalid --threshold-ms: ${String(parsed.values['threshold-ms'])}`
    )
  }

  return {
    command: parsed.positionals[0] ?? 'parity',
    help: parsed.values.help,
    input: parsed.values.input,
    out: parsed.values.out,
    thresholdMs,
  }
}

async function loadRecords(arguments_) {
  if (arguments_.command === 'parity') {
    return createActivityDataset().cases
  }

  if (arguments_.command !== 'check') {
    throw new Error(
      `Unknown command: ${arguments_.command}. Use "parity" or "check".`
    )
  }
  if (!arguments_.input) {
    throw new Error('check requires --input <path>')
  }

  const document = JSON.parse(await readFile(arguments_.input, 'utf8'))
  if (Array.isArray(document)) {
    return document
  }
  if (typeof document === 'object' && document !== null) {
    for (const key of ['cases', 'rows', 'orders']) {
      if (Array.isArray(document[key])) {
        return document[key]
      }
    }
  }
  throw new Error(
    'Input JSON must be an array or an object with a cases, rows, or orders array'
  )
}

function summarizeReport(report, memory) {
  const lines = [
    `version: ${report.version}`,
    `total: ${report.total}`,
    `consistent: ${report.consistent ? 'yes' : 'no'}`,
    `mismatches: ${report.mismatches.length}`,
    `expectation_mismatches: ${report.expectationMismatches.length}`,
    `budget_ms: ${report.thresholdMs}`,
    `budget_passed: ${report.budgetPassed ? 'yes' : 'no'}`,
    `max_route_elapsed_ms: ${report.maxRouteElapsedMs.toFixed(3)}`,
    `route_elapsed_ms: draft=${report.routeElapsedMs.draft.toFixed(3)} publish=${report.routeElapsedMs.publish.toFixed(3)} scheduled=${report.routeElapsedMs.scheduled.toFixed(3)}`,
    `counts: draft=${report.routes.draft.acceptedCount}/${report.routes.draft.total} accepted; publish=${report.routes.publish.acceptedCount}/${report.routes.publish.total} accepted; scheduled=${report.routes.scheduled.acceptedCount}/${report.routes.scheduled.total} accepted`,
    `conclusion_digest: ${report.conclusionDigest}`,
    `memory_rss_bytes: ${memory.rssBytes}`,
    `memory_max_rss_bytes: ${memory.maxRssBytes}`,
  ]

  if (report.mismatches.length > 0) {
    lines.push('first_mismatches:')
    for (const mismatch of report.mismatches.slice(0, 10)) {
      lines.push(
        `  #${mismatch.index} ${mismatch.id ?? '<no-id>'} ${mismatch.reason}`
      )
    }
  }

  return lines.join('\n')
}

async function main(argv = process.argv.slice(2)) {
  const arguments_ = parseCliArguments(argv)
  if (arguments_.help || argv.includes('--help') || argv.includes('-h')) {
    printHelp()
    return 0
  }

  const records = await loadRecords(arguments_)
  const report = runActivityParity(records, {
    budgetMs: arguments_.thresholdMs,
  })
  const memory = {
    rssBytes: process.memoryUsage().rss,
    maxRssBytes: process.resourceUsage().maxRSS * 1024,
  }
  const cliReport = { ...report, memory, nodeVersion: process.version }

  if (arguments_.out) {
    await writeFile(
      arguments_.out,
      `${JSON.stringify(cliReport, null, 2)}\n`,
      'utf8'
    )
  }

  process.stdout.write(`${summarizeReport(report, memory)}\n`)

  return report.consistent &&
    report.budgetPassed &&
    report.expectationMismatches.length === 0
    ? 0
    : 1
}

main().catch((error) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error)
  process.stderr.write(`activity parity failed: ${message}\n`)
  process.exitCode = 1
})
