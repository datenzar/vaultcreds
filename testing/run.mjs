// Runs the tests: the unit tests first, then every browser suite, one after the
// other. A suite that fails is run once more (the browser tests wait for pages
// and can be slow on a busy machine); it is reported when it passed only then.
//
//   node testing/run.mjs                    all tests against ./dist
//   node testing/run.mjs --unit             only the unit tests (no browser)
//   node testing/run.mjs keyboard pin       the suites whose name contains one of these
//   node testing/run.mjs --list             the names of the tests
//   node testing/run.mjs --dist path --retries 0 --verbose
//   node testing/run.mjs --shard 2/3        the second of three equal parts
//
// A CI job with "parallel: N" is sharded by itself: GitLab sets CI_NODE_INDEX
// and CI_NODE_TOTAL, and every job runs its part of the tests. The tests are
// dealt out in turn, so that the parts are about equal and no test is run twice.
//
// Every run writes test-output/junit.xml (GitLab shows it in the merge request)
// and test-output/sonar-test-report.xml (SonarQube, sonar.testExecutionReportPaths);
// --report-dir changes the directory, --no-report writes nothing. A shard writes
// junit-2.xml and sonar-test-report-2.xml, so that the reports of the parts of
// one pipeline do not overwrite each other.
//
// The browser is the Chromium of Playwright; CHROMIUM_PATH selects another one.

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { junitXml, sonarXml } from './lib/report.mjs'

const root = import.meta.dirname
const { values: options, positionals: filters } = parseArgs({
  allowPositionals: true,
  options: {
    unit: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
    dist: { type: 'string', default: path.resolve(root, '../dist') },
    retries: { type: 'string', default: '1' },
    timeout: { type: 'string', default: '420' },
    'report-dir': {
      type: 'string',
      default: path.resolve(root, '../test-output'),
    },
    'no-report': { type: 'boolean', default: false },
    shard: { type: 'string' },
  },
})

// "2/3" (the option, or the variables of a parallel CI job): { index, total }.
// null when the tests are not split.
function parseShard() {
  const { CI_NODE_INDEX: nodeIndex, CI_NODE_TOTAL: nodeTotal } = process.env
  const text =
    options.shard ?? (nodeTotal ? `${nodeIndex ?? 1}/${nodeTotal}` : null)
  if (text === null) return null
  const [index, total] = text.split('/').map(Number)
  const valid =
    /^\d+\/\d+$/.test(text) && index >= 1 && total >= 1 && index <= total
  if (!valid) {
    console.error(`Invalid shard "${text}": expected N/M with 1 <= N <= M`)
    process.exit(2)
  }
  return total === 1 ? null : { index, total }
}
const shard = parseShard()

const files = (dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith('.mjs'))
    .sort()
    .map((name) => ({
      name: name.replace(/\.mjs$/, ''),
      kind: dir,
      file: path.join(root, dir, name),
    }))

let tests = [...files('unit'), ...(options.unit ? [] : files('suites'))]
if (filters.length > 0) {
  tests = tests.filter((test) =>
    filters.some((word) => test.name.includes(word))
  )
}

if (tests.length === 0) {
  console.error('No test matches', filters.join(' '))
  process.exit(2)
}
if (shard) {
  tests = tests.filter(
    (_, position) => position % shard.total === shard.index - 1
  )
  console.log(`Part ${shard.index} of ${shard.total}: ${tests.length} tests`)
}

if (options.list) {
  for (const test of tests) console.log(`${test.kind}/${test.name}`)
  process.exit(0)
}

// Runs one test file; resolves { code, output, seconds }
function execute(test) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [test.file, options.dist], {
      env: process.env,
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    const timer = setTimeout(
      () => {
        output += `\nTimed out after ${options.timeout} s\n`
        child.kill('SIGKILL')
      },
      Number(options.timeout) * 1000
    )
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, output, seconds: (Date.now() - started) / 1000 })
    })
  })
}

// "12/13 passed" printed by the suite
function summarize(output) {
  const matches = [...output.matchAll(/^(\d+)\/(\d+) passed/gm)]
  const last = matches.at(-1)
  return last ? { passed: Number(last[1]), total: Number(last[2]) } : null
}

const isGreen = ({ code, output }) => {
  const summary = summarize(output)
  return (
    code === 0 &&
    summary !== null &&
    summary.total > 0 &&
    summary.passed === summary.total
  )
}

const retries = Number(options.retries)
let checks = 0
const failed = []
const flaky = []
const results = []

for (const test of tests) {
  let attempt = 0
  let result = await execute(test)
  while (!isGreen(result) && attempt < retries) {
    attempt++
    console.log(`retry  ${test.name} (the first run did not pass)`)
    result = await execute(test)
    if (isGreen(result)) flaky.push(test.name)
  }

  const summary = summarize(result.output)
  const label = summary ? `${summary.passed}/${summary.total}` : 'no result'
  checks += summary?.passed ?? 0
  const green = isGreen(result)
  console.log(
    `${green ? 'ok  ' : 'FAIL'}  ${test.name.padEnd(24)} ${label.padStart(9)}  ${result.seconds.toFixed(0)} s`
  )
  if (options.verbose || !green) {
    const lines = result.output.split('\n')
    // The failing checks, and the end of the output (a crash shows there)
    const shown = options.verbose
      ? lines
      : [
          ...lines.filter((line) => line.startsWith('FAIL')),
          '...',
          ...lines.slice(-15),
        ]
    console.log(shown.map((line) => `      ${line}`).join('\n'))
  }
  if (!green) failed.push(test.name)
  results.push({
    name: test.name,
    file: path.relative(path.resolve(root, '..'), test.file),
    seconds: result.seconds,
    output: result.output,
  })
}

if (!options['no-report']) {
  const dir = options['report-dir']
  fs.mkdirSync(dir, { recursive: true })
  const part = shard ? `-${shard.index}` : ''
  fs.writeFileSync(path.join(dir, `junit${part}.xml`), junitXml(results))
  fs.writeFileSync(
    path.join(dir, `sonar-test-report${part}.xml`),
    sonarXml(results)
  )
}

console.log(
  `
${tests.length - failed.length}/${tests.length} test files passed, ${checks} checks`
)
if (flaky.length > 0) console.log(`Passed only on a retry: ${flaky.join(', ')}`)
if (failed.length > 0) {
  console.log(`Failed: ${failed.join(', ')}`)
  process.exit(1)
}
