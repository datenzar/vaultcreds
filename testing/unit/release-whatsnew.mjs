// Unit tests of .releaserc-whatsnew.cjs: the release notes of semantic-release
// become the data of the "What's new" page (#77: no commit or issue leftovers).
// Usage: node testing/unit/release-whatsnew.mjs
import whatsNew from '../../.releaserc-whatsnew.cjs'

const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}

const URL = 'https://gitlab.example/group/project'
const commit = (hash) => `[${hash}](${URL}/commit/${hash}0000)`
const issue = (id) => `[#${id}](${URL}/issues/${id})`
// The text of the only item of the notes that hold this line
const text = (line) =>
  whatsNew.parseNotes(
    `## [1.2.0](${URL}/compare/v1.1.0...v1.2.0) (2026-01-02)\n\n` +
      `### :sparkles: Features\n\n* ${line}\n`
  ).groups[0].items[0].text

const cases = [
  ['a commit link', `**a:** add it (${commit('abc1234')})`, 'add it'],
  [
    'two commit links',
    `add it (${commit('abc1234')}, ${commit('def5678')})`,
    'add it',
  ],
  [
    'a commit link and a closed issue',
    `**report:** add it (${commit('abc1234')}), closes ${issue(64)}`,
    'add it',
  ],
  [
    'several closed issues',
    `add it (${commit('abc1234')}), closes ${issue(16)} ${issue(17)}`,
    'add it',
  ],
  [
    'a reference that is not a number',
    `add it (${commit('abc1234')}), closes ${issue('import-status')}`,
    'add it',
  ],
  [
    'a reference without a link',
    `add it (${commit('abc1234')}), closes group/project#5`,
    'add it',
  ],
  [
    'brackets that belong to the text stay',
    `use the keys (WEB_EXT_*) (${commit('abc1234')}), closes ${issue(1)}`,
    'use the keys (WEB_EXT_*)',
  ],
  [
    'the word "closes" in the text stays',
    `the popup closes on Esc (${commit('abc1234')})`,
    'the popup closes on Esc',
  ],
  [
    'a text that ends with ", closes ..." in words stays',
    'save the form, closes the popup',
    'save the form, closes the popup',
  ],
]
for (const [name, line, expected] of cases) {
  const actual = text(line)
  t(name, actual === expected, actual)
}

const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
