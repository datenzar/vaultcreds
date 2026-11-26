# Tests

Run them with `npm test` (see the README, "Tests"). This file is about how they are built.

## Layout

| Path | What |
| --- | --- |
| `lib/env.mjs` | The shared environment: a fake Vault, a small web site, the unpacked extension in Chromium, and the helpers every suite uses |
| `suites/*.mjs` | One browser suite per feature. A suite is a plain script: `node testing/suites/<name>.mjs <extension dir>` |
| `unit/*.mjs` | Tests without a browser: the plain functions of `dist/passwords.js`, the Firefox manifest, the import formats of Bitwarden and KeePass, the data of the "What's new" page, the release packages, the upload to the Chrome Web Store and the sending to addons.mozilla.org (`build/`, with a fake store and a fake AMO) |
| `firefox/smoke.mjs` | The main flows in a real Firefox, with the Firefox variant of the extension (`npm run test:firefox`) |
| `lib/firefox.mjs` | A headless Firefox with the extension, for `firefox/smoke.mjs` |
| `lib/zip.mjs` | Reads a zip back, for the tests of the release packages |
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
- A run that is split (`--shard N/M`, or a parallel CI job, see below) writes `junit-N.xml` and `sonar-test-report-N.xml`, so the parts do not overwrite each other.
- `sonar-test-report.xml`: for SonarQube ("generic test execution", `sonar.testExecutionReportPaths`).

The time of a check is not measured: the time of its file is shared out evenly between the checks of that file. A file that crashes before it prints a check is reported as one failed check, with the end of its output.

## Things to know

- The fake Vault is a raw TCP server because Node's HTTP parser rejects the `LIST` method that Vault uses.
- A click made by a page script on a quick fill account is ignored by the extension on purpose, so `pick` uses a real mouse click.
- The save banner, the fill notice and the quick fill list live in closed shadow roots. `createEnv` runs a copy of the extension where they are open (`copyWithOpenShadowRoots`), so a suite can look into them: in the page, `__qf.list()` is the quick fill list, `__qf.all(selector)` the elements in it, `__qf.host()` its host and `__qf.active()` the element with the focus. `quickfill-closed-shadow` passes `realShadowRoots: true` and tests the real, closed roots.
- The browser is the Chromium of Playwright; `CHROMIUM_PATH` selects another one. An extension needs a full Chromium, not the headless shell.
- Playwright cannot load an extension into Firefox, so `lib/firefox.mjs` talks to Marionette, the remote control built into Firefox (no package is needed). A page of the extension (`moz-extension:`) cannot be the target of a remote navigation: the browser itself opens it, which is why Firefox is started with `--remote-allow-system-access`. `evaluate` of a Firefox page sees the DOM and `browser`, not the `let` and `const` variables of the page scripts. The Firefox suite is not part of `npm test` (the Playwright image has no Firefox).
- The tests wait for pages with fixed delays; on a slow machine a suite can fail once, which is why the runner retries it.
