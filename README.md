# VaultCreds

A Browser extension to leverage HashiCorp Vault as Credential Storage for teams.



**Get it:**\
&nbsp;&nbsp; [![VaultCreds in the Chrome Web Store](https://img.shields.io/chrome-web-store/v/ffinancpjakjcadlpiohnjncgleefmpj?logo=googlechrome&logoColor=white&label=Chrome%20Web%20Store)](https://chrome.google.com/webstore/detail/vaultcreds/ffinancpjakjcadlpiohnjncgleefmpj)
[![VaultCreds in Firefox Add-ons](https://img.shields.io/amo/v/vaultcreds?logo=firefoxbrowser&logoColor=white&label=Firefox%20Add-ons)](https://addons.mozilla.org/firefox/addon/vaultcreds/)

**Firefox** needs version 128 or newer, see [Firefox](#firefox).

## Current features

1. Connect to Vault via multiple authentication methods: LDAP, Userpass, Web Login, a periodic Token, or Token Grabber
2. Status badges on the extension icon — a lock (🔒) while the extension is locked by the PIN, a red `!` when the Vault token could not be renewed
3. Badge on the extension icon when credentials exist for the current page: a `*`, or the number of accounts
4. Search and select credentials from popup
5. Fill credentials into login forms with one click
6. Auto-login option — automatically submits the form after filling credentials
7. Copy username & password to clipboard
8. Save new credentials directly from the popup
9. Offer to save credentials — when you submit a login/registration form on an unknown site, VaultCreds detects it and offers to save the credentials to Vault via an animated banner; when the password of a known account has changed, it offers to update it
10. Password generator with strength indicator — the ⚙️ button next to the generator in the save form opens its options: the length (12-64) and the character groups (a-z, A-Z, 0-9, symbols); every chosen group gives at least one character. The choice is remembered and is also used by "Generate and save" of the password check. The indicator follows the same rules as the password check: a common password (`Password1`) is "Very weak" whatever its length
11. Multiple credential sets per site (username, username.1, username.2...)
12. Auto token renewal — keeps your Vault token alive in the background
13. Quick fill — inline VaultCreds icon appears inside password fields, click to pick credentials without opening the popup. The list is drawn in a closed shadow root, so the page cannot read the account names or change the list. On split logins (username on one step, password on the next) the icon is also offered next to the username field when Vault has a secret for the site, and it follows the form to the password step; the account chosen on the first step is listed first on the second. With Auto login on, the icon also presses Next, and the password of the account chosen on the first step is filled on the second step without another click (kept in page memory for 60 seconds only; never when Auto login is off)
14. Highlight filled fields — filled username and password fields are briefly highlighted in blue to confirm autofill
15. Auto-clear clipboard — copied passwords are automatically cleared from clipboard after a configurable delay
16. Export credentials — download the credentials of the selected folders as a file encrypted with a passphrase, or as a plain CSV file (Settings → Data)
17. Import credentials — upload an encrypted export, a VaultCreds CSV, or a Bitwarden or KeePass CSV to bulk import credentials into Vault (Settings → Data), with a preview for Bitwarden and KeePass
18. Settings page — grouped into General, Autofill, Saving, Security and Data (one group open at a time): popup timeout, dark theme, autofill delay, inline icon, list on focus, fill notice, save banner, default save path, PIN, clipboard clear and more
19. Optional PIN — nothing is shown, copied or filled until the PIN is entered (see [PIN protection](#pin-protection))
20. Last used first — when a site has several accounts, the one you used last on that site is listed first (popup and quick fill) with a "last used" mark. Only the host, the secret path and the login are remembered, on this device; Logout clears them
21. Password check — a report of weak and reused passwords in the selected folders, with links to the site and to the secret in Vault, and a way to replace a weak or reused password (see [Password check](#password-check))
22. Keyboard navigation — popup: the search field is focused when it opens, Up and Down move through the accounts, Enter fills, Esc clears the search and then closes the popup. Quick fill list: Alt+Down in a login field opens it (the icon works too), Up, Down, Home and End move, Enter or Space fills, Esc or Tab closes it and returns to the field
23. List accounts on focus — optional, off by default (Settings → Autofill): the quick fill list opens when you click or Tab into a login field, not when a page focuses the field by script. Only the account names are loaded; the password is requested after you pick an account
24. Folder messages — when a selected folder is empty, not found, not readable (the token lacks `list` on its `metadata` path) or the token is rejected, the popup says so for that folder and Options marks it
25. Fill notice — a short message on the page after a fill ("Filled: …"); can be turned off in Settings → Autofill
26. What's new — after an update to a new minor or major version the popup shows a banner with a link to the release notes (also under About)
27. Dark theme (Settings → General)


## Authentication Methods

VaultCreds supports multiple ways to authenticate with Vault:

### 1. LDAP / Userpass
Traditional username/password authentication using Vault's LDAP or Userpass auth methods. Enter your credentials directly in the extension.

### 2. Web Login
**New!** Authenticate using any Vault auth method through the Vault web UI:
1. Select "Web Login" as your auth method
2. Enter your Vault server URL
3. Click "Login via Web"
4. The extension opens Vault UI in a new tab
5. Log in using any available method (OIDC, GitHub, SAML, etc.)
6. The extension automatically grabs your token after successful login

This method supports **all Vault authentication backends** including:
- OIDC / OAuth2
- GitHub
- SAML
- Okta
- JWT
- Kubernetes
- And any other auth method configured in your Vault

### 3. Token Grabber
Manually grab an existing token from an open Vault tab. Useful if you're already logged into Vault in your browser.

### 4. Token (periodic token)
Paste a Vault token that you created yourself. If it is a **periodic** token, the extension renews it in the background, so you do not have to log in again every 24 hours and it survives a browser restart.

1. Select "Token", enter the Vault server URL and paste the token
2. The extension checks it with `auth/token/lookup-self` and warns if the token is not renewable or not periodic

Create such a token, if your policy allows it (needs `sudo` on `auth/token/create`):

```bash
vault token create -period=168h -orphan -policy=<your-policy>
```

or let a Vault admin configure a token role once and create the token from it:

```bash
vault write auth/token/roles/vaultcreds period=168h orphan=true allowed_policies=<your-policy>
vault token create -role=vaultcreds
```

Notes:
- The token needs the same policy as a normal login (read access to your KV store) and permission to renew itself: `auth/token/renew-self` and `auth/token/lookup-self` are part of the `default` policy.
- Choose a `period` longer than the longest time the browser stays closed. If the browser is closed for longer than the period, the token expires and you must create a new one.
- The extension renews a periodic token once half of its period has passed. A red `!` badge on the extension icon means the renewal failed.
- The token is kept in `storage.local` (plain text in your browser profile), so give it a narrow policy.

### Token grabber

The token grabber feature allows this plugin to effectively use any Vault authentication method, including ones that don't use a username-password (such as OIDC or GitHub). In order to use this feature, log into Vault via your preferred authentication method, and press the **Get token from Vault** button in Options **while on the Vault browser window**. All login-related fields of the plugin can be left empty, even the Vault URL.

### Where the token is stored

A token from a LDAP / Userpass login is kept in `storage.session` and is gone when you close the browser, so you have to log in again after a restart. A token from Web Login, Token Grabber or the Token method is kept in `storage.local` and survives a restart.

### Save credentials banner

When you submit a login or registration form on a site that is not yet in your Vault, VaultCreds will show a banner in the top-right corner of the page offering to save the credentials. The banner persists across redirects (e.g. after a successful login). You can choose which Vault path (subPath) to save to directly from the banner.

When the site is already in your Vault and you submit the same username with a **different password**, the banner asks "Update password?" instead. Accepting it writes the new password as a new version of the secret (Vault KV v2 keeps the old one, so you can get it back); the other accounts and fields of the secret are kept. The stored password is compared in the extension's background and is never sent to the page. In a password change form (current password, new password, its copy) the new password is the one typed twice. Nothing is offered while the extension is locked by the PIN, when the password is the same, when **Show save banner** is off, or when your token may only read the secret (the right is checked with Vault's `sys/capabilities-self`; if Vault cannot tell, no update is offered). A change form without a username field is not detected.

A new account is offered only when your token may write the default folder: `create` for a new secret, `update` when the secret of the site already exists (checked with `sys/capabilities-self`; if Vault cannot tell, nothing is offered). If you pick another folder in the banner, or use **Save New Secret** in the popup, and the token may not write there, saving stops with a message that names the secret, before anything is sent.

### PIN protection

An optional PIN (4–8 digits) keeps credentials hidden from someone who sits down at your unlocked browser. Turn it on in **Settings → Security**.

While the extension is locked:
- the popup shows only the PIN prompt, and asks Vault for nothing
- the in-page icon shows "VaultCreds is locked" instead of credentials (the PIN is never typed into a web page, unlock it in the popup)
- the extension icon shows a lock badge, and no save offers appear
- Export (encrypted and CSV) and Import ask for the PIN first, before any passphrase

After the PIN is entered the extension stays unlocked for the **Unlock time** from Settings (120 seconds (2 minutes) by default, 10–3600). It locks again when the time runs out, even if the popup is open. The popup has a **Lock now** button that also shows the time left (for example `Lock now · 1:42`), and closing the browser locks it too. After 5 wrong PINs the PIN is blocked for 15 minutes; the Vault token is kept.

If you forget the PIN, log out on the Options page. That removes the PIN together with the Vault token, and you log in again.

The PIN is stored only as a salted PBKDF2-SHA256 hash. **What it does not do:** it is a lock on the extension's screens, not encryption. The Vault token stays in the browser profile, so it does not protect against someone who can read your profile files or use the token directly. Use your operating system's lock screen and a narrow Vault policy for that. The list of paths on the Options page is not hidden.

### Password check

**Options → Check passwords** opens a report of weak and reused passwords in the selected folders. Nothing is read until you press **Check passwords** on that page, and with the PIN on, the PIN is asked first.

- **Weak:** a password whose strength is *Fair* or lower, or that is on a built-in list of 220 common passwords. So `Password1` or `qwerty123` are reported although they have a length, both cases and a digit. The list is part of the extension; no service is asked.
- **Reused:** entries that share the same password, grouped. An entry stored twice is simply a reused password.
- **Generate and save:** next to a weak or reused entry. After you confirm (the entry is named), a new 20-character password is generated with the browser's secure random generator and written as a new version of the secret (KV v2 keeps the old one). Only the chosen account of the secret is changed. The new password is shown once, with a *Copy* button and the link to the site, so that you can set it there; it is not stored by the extension and disappears when you press *Hide* or leave the page. The write needs the `update` right on the secret (checked with `sys/capabilities-self`); without it, or while the PIN lock is on, nothing is written and a message says why. Afterwards the list is checked again.
- **Links:** *Open site* (only when the key of the secret is a plain host name; a key that is a pattern has no link) and *Edit in Vault*, which opens the edit page of the secret in the Vault web UI, so that a password can be changed on the site and in Vault. *Edit in Vault* needs the KV UI of **Vault 1.15 or newer**; everything else in the check works with any supported version.

The check runs in the extension page. Passwords are compared by a SHA-256 digest in memory and are never shown, logged, stored or sent anywhere (the one exception is a password generated by *Generate and save*, see above); the only requests are the `LIST` and `GET` calls to your Vault that read the secrets. A secret that cannot be read is counted and mentioned, it does not stop the check.

### Export/Import credentials

**Export encrypted (recommended):** Download the credentials of the selected folders as a file protected with a passphrase (**Settings → Data → Export encrypted**). You type the passphrase twice (at least 8 characters); the file `vaultcreds-export-<date>.vaultcreds` holds no path, username or password in clear text.

> **A lost passphrase cannot be recovered.** Without it the file cannot be opened: there is no reset and no copy of the passphrase. The passphrase is not stored or logged by the extension.

**Export CSV:** The same credentials as a plain CSV file. The CSV contains paths, usernames, passwords, and URLs in plain text — keep it secure.

**Import:** Upload an encrypted export or a CSV file to bulk import credentials into Vault (**Settings → Data → Import**). For an encrypted file the passphrase is asked first; a wrong passphrase or a damaged file gives an error and imports nothing. The format of the file is detected from its header: a VaultCreds CSV (or an encrypted export), or an export of Bitwarden or KeePass (see below). For a VaultCreds CSV the import function:
- Validates CSV format (requires columns: path, username, password, url)
- Merges with existing credentials (doesn't overwrite)
- Automatically numbers multiple credentials per site
- Shows detailed import results (success/failure counts)

**CSV Format:**
```csv
path,username,password,url
main/github.com,user@example.com,mypassword123,github.com
admin/gitlab.com,admin@company.com,secretpass456,gitlab.com
```

**Import from Bitwarden or KeePass:** Export your vault from the other program as CSV (Bitwarden: *Tools → Export vault → .csv*; KeePass or KeePassXC: *File → Export → CSV*; the plain, not the encrypted, export) and import the file the same way. A **preview** comes first and nothing is written until you press **Import** in it:
- It shows the detected format, how many logins will be imported, the host and the username of each (never a password), and the rows that are left out with the reason.
- You choose one of the folders selected on the Options page; the default save path is offered first. The folders and groups of the other program are not carried over.
- Each login goes into the secret of its host in that folder: `https://www.github.com/login` becomes `github.com`. The extension finds the logins of a site by that name. Several web addresses of one entry (Bitwarden) count as the first web address.
- A login that the secret already has (the same username and password) is not added again; a login with a known username and another password is added as one more account of the host. The result says how many were imported, how many were already there and how many failed.
- Left out, with the reason: entries that are not logins (notes, cards, identities), entries without a web address or with the address of an app or a program (`androidapp://`, `cmd://`), entries without a username or a password, rows that are broken, and the same login twice in the file. TOTP secrets, notes, custom fields and attachments are not imported.
- The file holds your passwords in plain text: delete it after the import.

**Encrypted file format:** JSON with the fields `format` (`vaultcreds-export`), `version` (`1`), `kdf` (PBKDF2 with SHA-256, 600 000 iterations, a random salt), `cipher` (AES-GCM, a random IV) and `data` (the encrypted CSV, base64). The header is authenticated together with the data, so a changed file is refused.

## Firefox

The extension works in Firefox 128 or newer. Install it from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/vaultcreds/): Mozilla signs that package, so it stays installed and Firefox updates it. A new release appears there after the review of Mozilla.

Firefox needs another manifest than Chrome (an event page instead of a service worker, and an id of the extension), so the Firefox variant is built from `dist/`; the code is the same.

```bash
npm run build:firefox   # writes firefox-dist/ (dist/ with the manifest for Firefox)
```

To try a local build: open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on...** and choose `firefox-dist/manifest.json`. A temporary add-on stays until Firefox is closed. Every release on GitLab also has the Firefox package as a zip (`vaultcreds-firefox.zip`, not signed, so a normal Firefox does not install it for good).

The id of the extension in Firefox is `afteroot@gmail.com`; the settings (`storage.sync`) belong to it. The permissions are the same as in Chrome.

## Requirements

1. Vault needs to be prepared to use this extension.
   Usernames and passwords we wish to retrieve from Vault need to be defined in a KV store of **version 2**: the extension reads `<mount>/data/...` and lists `<mount>/metadata/...`. KV version 1 is not supported.
   The token needs `read` on the data paths and `list` on the metadata paths (see [Example policies](#example-policies)).

2. By default, secrets should be created using the following path template:
   `/secret/vaultCreds/[someOrg]/[url]` where:

   - `someOrg` is an organisational level in your company to separate access levels
     - You can activate and deactivate these folders in Options
   - `url` is a RegEx used to match the website URL that the credentials are for
     - Be aware that `*`, `?`, `.`, `\\`, `^`, `$` have special meaning in regular expressions. Use a tool like [regex101.com](https://regex101.com) if in doubt.

Examples:
`/secret/vaultCreds/marketing/github.com` — credentials for any URL containing `github.com`
`/secret/vaultCreds/accounting/api.*.github.com(.au){0,1}` — credentials for URLs matching `api.*github.com` or `github.com.au`

3. Each secret should have at least one `username` key and one `password` key.

Example:

```json
{
  "username": "john.smith@internet.com",
  "password": "mySecretPassword"
}
```

4. Multiple credential sets per site are supported. Add pairs with a numeric suffix:

```json
{
  "username": "myusername",
  "password": "mypassword",
  "username.1": "other username",
  "password.1": "other password"
}
```

5. Get a Token via the Options page of this extension.

6. Optional: the **Edit in Vault** link of the [password check](#password-check) opens the Vault web UI and needs **Vault 1.15 or newer** (the KV secrets UI of that version). All other features work with the versions listed under [Notes](#notes).

> **Note:** You can store credentials in any KV store within your Vault instance, not just `/secret/vaultCreds`. Specify your custom secrets path in the Options page.

## Example policies

A short doc to get you started with access policies for KV version 2: [access_policies_v2.md](docs/access_policies_v2.md).

If the popup says a folder has "No permission", the token lacks `list` on the `metadata` path of that folder.

## Permissions

Every permission in `dist/manifest.json` and why it is there:

| Permission | Reason |
| --- | --- |
| `storage` | Settings and the Vault address in `storage.sync`, the token in `storage.local`, the pending "save credentials" offer in `storage.session` |
| `clipboardWrite` | Copying a username or password and clearing the clipboard afterwards |
| `alarms` | Periodic token check and renewal in the background |
| `idle` | Renew the token when the browser becomes active again |
| `host_permissions: <all_urls>` | Credentials are filled in on, and saved from, whichever site the user opens, and the Vault server can be any URL, so the sites cannot be listed in advance. It also lets the extension read the URL of the current tab, which is why the `tabs` and `activeTab` permissions are not needed |
| content script on `<all_urls>` | Detects login forms, fills in credentials, shows the save banner and the quick-fill icon |

The extension exposes no `web_accessible_resources`, so a web page cannot probe for its presence through extension URLs.

## Roadmap

- TOTP/2FA support — store and display OTP codes from Vault's TOTP secret engine
- Password history — view previous credential versions stored in Vault
- Keyboard shortcuts — quick copy without opening popup
- Vault namespace support (Vault Enterprise)

## Notes

Tested with Vault 1.0.x and above. The **Edit in Vault** link of the password check needs the web UI of Vault 1.15 or newer.

## Report a problem

Use **About → Report Issue** in the extension, or write to vaultcreds@afteroot.info. Each email becomes an issue in this project, so no GitLab account is needed. The prefilled email contains only the extension version and the browser; never send tokens, passwords or Vault addresses.

## Contribute

### Pre-Commit Hook

If you contribute, please install the [pre-commit hook](https://pre-commit.com/):

```bash
pip install pre-commit
pre-commit install
```

This will run [checks](.pre-commit-config.yaml) before every commit.

### Tests

The browser tests start the unpacked extension in a real Chromium against a fake Vault (no real Vault, token or password is needed) and check what the extension does on small test pages. They live in [testing/](testing/README.md): a shared environment (`testing/lib/env.mjs`), one suite per feature in `testing/suites/`, and unit tests that need no browser in `testing/unit/`.

```bash
npm ci
npx playwright-core install chromium   # once: the browser (or set CHROMIUM_PATH to a Chromium)
npm test                               # all tests
npm run test:unit                      # only the unit tests
npm test -- keyboard pin               # the suites whose name contains one of these words
node testing/suites/keyboard.mjs dist  # one suite on its own
SHOTS=/tmp/shots npm test -- whats-new # also save the screenshots a suite takes
```

A suite that fails is run once more; the summary names the suites that passed only on the retry. In CI the `test` job is split over 5 parallel jobs (`parallel: 5`; `run.mjs` reads `CI_NODE_INDEX` and `CI_NODE_TOTAL`, or `--shard N/M` locally, and deals the tests out in turn) and runs `npm test` in the Playwright image whose version matches `playwright-core` in `package.json` (keep the two in step), and keeps the screenshots as artifacts. Every run writes `test-output/junit.xml` (`junit-N.xml` for a part of a split run) (GitLab shows it in the merge request) and `test-output/sonar-test-report.xml` (the format that SonarQube reads with `sonar.testExecutionReportPaths`). `npm run lint` checks the tests too.

**Firefox:** `npm run test:firefox` builds the Firefox variant, installs it into a headless Firefox (the `firefox` of the `PATH`, or `FIREFOX_PATH`) the way `about:debugging` does, and walks through the main flows: login on the Options page, the quick fill icon and list, the popup, the save banner. In CI it is the `test-firefox` job.

### Release

A release is started by hand: the `release` job of a pipeline on `main` (semantic-release, `.releaserc.js`). The steps of the extension are in `build/`:

- `build/package.mjs` writes the version of the release into `dist/manifest.json` and builds two zips: `vaultcreds.zip` (Chrome) and `vaultcreds-firefox.zip` (the Firefox variant). The same files always give the same zip. Both are attached to the GitLab release.
- `build/webstore.mjs` uploads `vaultcreds.zip` to the Chrome Web Store (API v2) and sends it for publishing. The tag and the GitLab release exist before it.
- `build/amo.mjs` sends the Firefox variant to addons.mozilla.org (AMO) as a new version of the listed add-on, with `web-ext`. It is the last step. The release waits until AMO has validated the package, not for the review of Mozilla. The add-on must already exist on AMO: its first version is submitted by hand.

```bash
npm run package                        # the dry run: both zips from a copy of dist/, nothing is uploaded
npm run package -- --version 1.2.3 --out /tmp/packages
```

The upload needs the protected CI variables `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REFRESH_TOKEN`; their values are never written to the job log. The item of the store is named in `.releaserc.js` by the id of the extension and the id of the publisher account (the Account page of the Developer Dashboard); neither is a secret. The sending to AMO needs the protected CI variables `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` (the API keys of the Mozilla account: the JWT issuer and the JWT secret).

A release with the variable `WEBSTORE_UPLOAD=skip` builds the zips and makes the GitLab release, but does not talk to the Chrome Web Store; `AMO_UPLOAD=skip` does the same for AMO. AMO never takes the same version number twice, so a version that AMO refused needs a new release.

### Setup development Vault instance

Set up a local dev Vault instance using the `./testing/start_dev_environment.sh` script. The script uses Docker (or Podman: `CONTAINER_ENGINE=podman ./testing/start_dev_environment.sh`) to start Vault 1.21 in dev mode (KV version 2) and configure a user `admin` with password `foo` for the userpass module. Example secrets for `google.com` are included: `admin/google.com` with two accounts and `denied/google.com`.

Vault Web UI is available at http://localhost:8200/ui — login with the `myroot` token.

The script also starts an openLDAP test server based on [docker-test-openldap](https://github.com/rroemhild/docker-test-openldap) next to Vault (it shares the network of the Vault container, so Vault reaches it on `localhost`) and configures Vault to use it.

After running the script, log in to the extension like this (choose **Userpass**, the Vault server URL is `http://127.0.0.1:8200`, the password is `foo`):

![VaultCreds dev login](docs/VaultCredsDevLogin.png 'VaultCreds dev login')

This user has access to secrets in the `admin` folder and no access to the `denied` folder, as defined in [dev_default.hcl](testing/dev_default.hcl).

You can also choose **LDAP** and log in as one of the [Futurama users](https://github.com/rroemhild/docker-test-openldap) of the openLDAP test server, for example `professor` with the password `professor` or `bender` with the password `bender`. Both get the `admin` policy. On the command line:

```bash
docker exec -it --env 'VAULT_ADDR=http://127.0.0.1:8200' dev-vault vault login -method=ldap username=professor
```

To stop and delete the dev Vault instance (use `podman` instead of `docker` for Podman):

```bash
docker rm -f dev-vault dev-ldap
```

Afterwards it can be recreated with the [start_dev_environment.sh](testing/start_dev_environment.sh) script.
