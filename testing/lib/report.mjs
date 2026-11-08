// Test reports for GitLab (JUnit) and SonarQube ("generic test execution").
//
// A suite prints one "PASS  name" or "FAIL  name  [reason]" line per check; the
// runner turns those lines into the two XML files. The time of a check is not
// measured: the time of the whole file is shared out evenly between its checks.

const escapeXml = (text) =>
  String(text)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// The checks that a test file printed: [{ ok, name, reason }]
export function parseChecks(output) {
  const checks = []
  for (const line of output.split('\n')) {
    const match = /^(PASS|FAIL) {2}(.*)$/.exec(line)
    if (!match) continue
    const text = match[2].trimEnd()
    const bracket = /^(.*?) {2}\[(.*)\]$/.exec(text)
    checks.push({
      ok: match[1] === 'PASS',
      name: bracket ? bracket[1] : text,
      reason: bracket ? bracket[2] : '',
    })
  }
  return checks
}

// results: [{ name, file, seconds, green, output }]
// A file that printed no checks (a crash) is one failed check.
function withChecks(results) {
  return results.map((result) => {
    let checks = parseChecks(result.output)
    if (checks.length === 0) {
      const tail = result.output.trim().split('\n').slice(-12).join('\n')
      checks = [{ ok: false, name: 'the test file ran', reason: tail }]
    }
    return { ...result, checks }
  })
}

export function junitXml(results, title = 'VaultCreds tests') {
  const files = withChecks(results)
  const checks = files.flatMap((file) => file.checks)
  const failures = checks.filter((check) => !check.ok).length
  const seconds = files.reduce((sum, file) => sum + file.seconds, 0)
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="${escapeXml(title)}" tests="${checks.length}" failures="${failures}" time="${seconds.toFixed(3)}">`,
  ]
  for (const file of files) {
    const failed = file.checks.filter((check) => !check.ok).length
    lines.push(
      `  <testsuite name="${escapeXml(file.name)}" tests="${file.checks.length}" failures="${failed}" time="${file.seconds.toFixed(3)}" file="${escapeXml(file.file)}">`
    )
    const each = file.seconds / file.checks.length
    for (const check of file.checks) {
      const head = `    <testcase classname="${escapeXml(file.name)}" name="${escapeXml(check.name)}" time="${each.toFixed(3)}"`
      if (check.ok) lines.push(`${head}/>`)
      else {
        lines.push(
          `${head}>`,
          `      <failure message="${escapeXml(check.reason.slice(0, 300))}">${escapeXml(check.reason)}</failure>`,
          '    </testcase>'
        )
      }
    }
    lines.push('  </testsuite>')
  }
  lines.push('</testsuites>', '')
  return lines.join('\n')
}

// SonarQube: sonar.testExecutionReportPaths
export function sonarXml(results) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<testExecutions version="1">',
  ]
  for (const file of withChecks(results)) {
    lines.push(`  <file path="${escapeXml(file.file)}">`)
    const each = Math.max(
      1,
      Math.round((file.seconds * 1000) / file.checks.length)
    )
    for (const check of file.checks) {
      const head = `    <testCase name="${escapeXml(check.name)}" duration="${each}"`
      if (check.ok) lines.push(`${head}/>`)
      else {
        lines.push(
          `${head}>`,
          `      <failure message="${escapeXml(check.reason.slice(0, 300))}">${escapeXml(check.reason)}</failure>`,
          '    </testCase>'
        )
      }
    }
    lines.push('  </file>')
  }
  lines.push('</testExecutions>', '')
  return lines.join('\n')
}
