# Tests

Run them with `npm test` (see the README, "Tests"). This file is about how they are built.

## Layout

| Path | What |
| --- | --- |
| `lib/env.mjs` | The shared environment: a fake Vault, a small web site, the unpacked extension in Chromium, and the helpers every suite uses |
| `suites/*.mjs` | One browser suite per feature. A suite is a plain script: `node testing/suites/<name>.mjs <extension dir>` |
| `unit/*.mjs` | Tests without a browser (the plain functions of `dist/passwords.js`) |
| `run.mjs` | Runs everything, retries a failed suite once, prints a summary |
| `start_dev_environment.sh`, `dev_default.hcl` | A real dev Vault with Docker, for trying the extension by hand |

A suite prints one `PASS` / `FAIL` line per check and `N/M passed` at the end; it exits with 1 when a check failed.

## Writing a suite

```js
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({ dist: process.argv[2] })
const { step, open, SITE } = env

await step('the page is open', async () => {
  const page = await open(`${SITE}/full`)
  return (await page.title()) === 'full' || 'wrong title'
})

await env.finish() // closes everything, prints "N/M passed", sets the exit code
```

`step(name, fn)`: the check holds when `fn` returns `true` (or nothing); any other value is shown as the reason of the failure.

`createEnv` options (all optional):

| Option | Meaning |
| --- | --- |
| `data` | The secrets of the fake Vault, `{ 'folder/key': { username, password, ... } }` (default: `DEFAULT_DATA`) |
| `listing` | What `LIST` returns; `''` is the root of the store (default: `DEFAULT_LISTING`) |
| `routes` | `({ method, path, json, respond }) => true` answers a request itself before the default routes; `respond(-1, {}, '')` drops the connection |
| `pages` | The web site: `FORM_PAGES` (default, split login, normal login, a form that is not a login) or `LOGIN_PAGES` (a login that submits to a second page) |
| `sync`, `local` | Changes to what is stored in `storage.sync` and `storage.local` (a `vaultToken` of `tok` is set; `{ vaultToken: null }` for none) |

What `env` gives a suite: `ctx` (the browser context), `sw` (the service worker, for `sw.evaluate`), `extId`, `VAULT` and `SITE` (the URLs), `vault.requests` (what the extension asked the fake Vault), `open(url)`, `openPopupOver(tab)`, `names(page)` / `pick(page, name)` / `icons(page)` for the quick fill list, `shot(page, name)` (saved only when `SHOTS` is set) and more; see the file.

## Reports

`run.mjs` turns the `PASS` / `FAIL` lines of every file into two reports in `test-output/` (`--report-dir` changes it, `--no-report` writes nothing):

- `junit.xml`: for GitLab. The CI job publishes it, so the tests are listed in the merge request.
- `sonar-test-report.xml`: for SonarQube ("generic test execution", `sonar.testExecutionReportPaths`).

The time of a check is not measured: the time of its file is shared out evenly between the checks of that file. A file that crashes before it prints a check is reported as one failed check, with the end of its output.

## Code coverage

`npm run test:coverage` (`run.mjs --coverage`) also measures which lines of the extension the browser tests run, and writes `test-output/lcov.info` (for SonarQube: `sonar.javascript.lcov.reportPaths`) and the line `Line coverage: N%`, which GitLab reads as the coverage of the pipeline (`coverage:` in `.gitlab-ci.yml`).

- It is the V8 of the test browser that counts. Extension pages and content scripts are read with `page.coverage` of Playwright; the service worker (`background.js`) has no such API, so the browser is started with a debugging port (`--remote-debugging-port=0`) and `lib/coverage.mjs` talks to the worker over the DevTools protocol.
- By line: a line counts as run when any code on it runs. Comment lines and blank lines are not counted.
- The unit tests do not run the extension and add nothing. The four tests with a mocked browser API are not measured.
- The service worker is measured from its start in a test file. If it were stopped and started again by the browser in the middle of a file, the lines it ran before are lost (the debugger that is attached keeps it alive).
- `fill-notice` runs on a copy of the extension; the copy keeps every offset of the code, so its lines are counted for the real files.

## Things to know

- The fake Vault is a raw TCP server because Node's HTTP parser rejects the `LIST` method that Vault uses.
- A click made by a page script on a quick fill account is ignored by the extension on purpose, so `pick` uses a real mouse click.
- The save banner and the fill notice live in closed shadow roots. `fill-notice` runs on a copy of the extension where they are open (`copyWithOpenShadowRoots`).
- The browser is the Chromium of Playwright; `CHROMIUM_PATH` selects another one. An extension needs a full Chromium, not the headless shell.
- The tests wait for pages with fixed delays; on a slow machine a suite can fail once, which is why the runner retries it.
