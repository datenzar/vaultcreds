// Code coverage of the extension, taken from the V8 of the test browser.
//
// It is on when COVERAGE_DIR is set (node testing/run.mjs --coverage). Every
// test file writes what it ran into that directory and the runner merges the
// files into lcov.info (see run.mjs).
//
// Where the code runs, and how it is read:
// - extension pages (popup, options, ...) and content scripts: page.coverage
//   of Playwright, for every page of the test
// - the service worker (background.js): Playwright has no API for it, so the
//   test browser is started with a debugging port and this module talks to the
//   service worker over the DevTools protocol itself
//
// Coverage is by line: a line counts as run when any of its code runs. The
// sources are read from the extension directory (the offsets of V8 are
// positions in those files).

import fs from 'node:fs'
import path from 'node:path'

export const coverageEnabled = () => Boolean(process.env.COVERAGE_DIR)

// A file of the extension that is measured; the polyfill is somebody else's code
const measured = (relative) =>
  relative.endsWith('.js') && !relative.endsWith('.min.js')

// { 'line number': hits } for the lines that hold code, from V8 ranges.
// functions: [{ ranges: [{ startOffset, endOffset, count }] }]
export function lineHits(source, functions) {
  const counts = new Int32Array(source.length)
  const ranges = functions.flatMap((fn) => fn.ranges)
  // An outer range first, the ranges inside it after: the inner count wins
  ranges.sort(
    (a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset
  )
  for (const range of ranges) {
    counts.fill(
      range.count,
      range.startOffset,
      Math.min(range.endOffset, source.length)
    )
  }

  const hits = {}
  let offset = 0
  source.split('\n').forEach((line, index) => {
    const start = offset
    offset += line.length + 1
    const text = line.trim()
    if (
      text === '' ||
      text.startsWith('//') ||
      text.startsWith('/*') ||
      text.startsWith('*')
    ) {
      return
    }
    let max = 0
    for (let i = 0; i < line.length; i++) {
      if (line[i] !== ' ' && line[i] !== '\t')
        max = Math.max(max, counts[start + i])
    }
    hits[index + 1] = max
  })
  return hits
}

// Collects the hits of a test file: addEntries() with V8 entries, then save()
export function createCollector({ extId, dist, suite }) {
  const files = {}
  const prefix = `chrome-extension://${extId}/`

  const addEntries = (entries) => {
    for (const entry of entries) {
      if (!entry.url.startsWith(prefix)) continue
      const relative = entry.url.slice(prefix.length)
      if (!measured(relative)) continue
      const file = path.join(dist, relative)
      if (!fs.existsSync(file)) continue
      const hits = lineHits(fs.readFileSync(file, 'utf8'), entry.functions)
      const known = (files[`dist/${relative}`] ??= {})
      for (const [line, count] of Object.entries(hits)) {
        known[line] = (known[line] ?? 0) + count
      }
    }
  }

  const save = () => {
    const dir = process.env.COVERAGE_DIR
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, `${suite}.json`), JSON.stringify(files))
  }
  return { addEntries, save }
}

// The pages of the test: coverage starts when a page is created and is taken
// when the page is closed by the test, or when the test ends
export function watchPages(context, collector) {
  const taken = new WeakSet()
  const take = async (page) => {
    if (taken.has(page)) return
    taken.add(page)
    collector.addEntries(await page.coverage.stopJSCoverage().catch(() => []))
  }
  const watch = (page) => {
    page.coverage.startJSCoverage({ resetOnNavigation: false }).catch(() => {})
    const close = page.close.bind(page)
    page.close = async (...args) => {
      await take(page)
      return close(...args)
    }
  }
  context.on('page', watch)
  context.pages().forEach(watch)
  return { takeAll: () => Promise.all(context.pages().map(take)) }
}

// The service worker over its own DevTools connection. The test browser has to
// be started with --remote-debugging-port=0 (the port is in DevToolsActivePort).
export async function watchServiceWorker({ profile, extId }) {
  if (typeof WebSocket === 'undefined') {
    console.log(
      'INFO  no WebSocket in this Node: the service worker is not measured'
    )
    return { take: async () => [] }
  }
  const port = Number(
    fs
      .readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8')
      .split('\n')[0]
  )
  let target
  for (let attempt = 0; attempt < 20 && !target; attempt++) {
    const targets = await (
      await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json()
    target = targets.find(
      (t) => t.type === 'service_worker' && t.url.includes(extId)
    )
    if (!target) await new Promise((resolve) => setTimeout(resolve, 250))
  }
  if (!target) throw new Error('the service worker has no DevTools target')

  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = () => reject(new Error('DevTools connection failed'))
  })
  let lastId = 0
  const waiting = new Map()
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data)
    if (data.id && waiting.has(data.id)) waiting.get(data.id)(data)
  }
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++lastId
      waiting.set(id, resolve)
      socket.send(JSON.stringify({ id, method, params }))
    })
  await send('Profiler.enable')
  await send('Profiler.startPreciseCoverage', {
    callCount: true,
    detailed: true,
  })
  return {
    take: async () => {
      const answer = await send('Profiler.takePreciseCoverage')
      socket.close()
      return answer.result?.result ?? []
    },
  }
}

// ---------------------------------------------------------------------------
// The runner: merges the files of all test files and writes lcov.info
// ---------------------------------------------------------------------------

// dir holds the JSON files of the test files; returns { files, lcov, summary }
export function mergeCoverage(dir) {
  const files = {}
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (!name.endsWith('.json')) continue
    const part = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
    for (const [file, lines] of Object.entries(part)) {
      const known = (files[file] ??= {})
      for (const [line, count] of Object.entries(lines)) {
        known[line] = (known[line] ?? 0) + count
      }
    }
  }

  const records = []
  let total = 0
  let covered = 0
  const summary = []
  for (const file of Object.keys(files).sort()) {
    const lines = Object.entries(files[file]).sort((a, b) => a[0] - b[0])
    const hit = lines.filter(([, count]) => count > 0).length
    total += lines.length
    covered += hit
    summary.push({ file, lines: lines.length, covered: hit })
    records.push(
      [
        'TN:',
        `SF:${file}`,
        ...lines.map(([line, count]) => `DA:${line},${count}`),
        `LF:${lines.length}`,
        `LH:${hit}`,
        'end_of_record',
      ].join('\n')
    )
  }
  return { lcov: records.join('\n') + '\n', summary, total, covered }
}
