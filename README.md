# VaultCreds

A Browser extension to leverage HashiCorp Vault as Credential Storage for teams.



**Get it:**\
&nbsp;&nbsp; [VaultCreds - Chrome Store](https://chrome.google.com/webstore/detail/vaultcreds/ffinancpjakjcadlpiohnjncgleefmpj)

## Current features

1. Connect to Vault via multiple authentication methods: LDAP, Userpass, Web Login, a periodic Token, or Token Grabber
2. Visual status indicators — green checkmark badge on successful login, red dot on logout
3. Automatic badge on extension icon when credentials exist for current page
4. Search and select credentials from popup
5. Fill credentials into login forms with one click
6. Auto-login option — automatically submits the form after filling credentials
7. Copy username & password to clipboard
8. Save new credentials directly from the popup
9. Offer to save credentials — when you submit a login/registration form on an unknown site, VaultCreds detects it and offers to save the credentials to Vault via an animated banner
10. Password generator with strength indicator
11. Multiple credential sets per site (username, username.1, username.2...)
12. Auto token renewal — keeps your Vault token alive in the background
13. Quick fill — inline VaultCreds icon appears inside password fields, click to pick credentials without opening the popup. On split logins (username on one step, password on the next) the icon is also offered next to the username field when Vault has a secret for the site, and it follows the form to the password step; the account chosen on the first step is listed first on the second. With Auto login on, the icon also presses Next, and the password of the account chosen on the first step is filled on the second step without another click (kept in page memory for 60 seconds only; never when Auto login is off)
14. Highlight filled fields — filled username and password fields are briefly highlighted in blue to confirm autofill
15. Auto-clear clipboard — copied passwords are automatically cleared from clipboard after a configurable delay
16. Export credentials to CSV — download all Vault credentials as a CSV file directly from Settings
17. Import credentials from CSV — upload a CSV file to bulk import credentials into Vault
18. Settings page — configure popup timeout, autofill delay, clipboard clear delay, save banner behavior and more
19. Optional PIN — nothing is shown, copied or filled until the PIN is entered (see [PIN protection](#pin-protection))
20. Last used first — when a site has several accounts, the one you used last on that site is listed first (popup and quick fill) with a "last used" mark. Only the host, the secret path and the login are remembered, on this device; Logout clears them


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

A token from a LDAP / Userpass login is kept in `storage.session` and is gone when you close the browser, so you have to log in again after a restart. A token from Web Login or Token Grabber is kept in `storage.local` and survives a restart.

### Save credentials banner

When you submit a login or registration form on a site that is not yet in your Vault, VaultCreds will show a banner in the top-right corner of the page offering to save the credentials. The banner persists across redirects (e.g. after a successful login). You can choose which Vault path (subPath) to save to directly from the banner.

### PIN protection

An optional PIN (4–8 digits) keeps credentials hidden from someone who sits down at your unlocked browser. Turn it on in **Settings → PIN protection**.

While the extension is locked:
- the popup shows only the PIN prompt, and asks Vault for nothing
- the in-page icon shows "VaultCreds is locked" instead of credentials (the PIN is never typed into a web page, unlock it in the popup)
- the extension icon shows a lock badge, and no save offers appear
- Export CSV and Import CSV ask for the PIN first

After the PIN is entered the extension stays unlocked for the **Unlock time** from Settings (120 seconds (2 minutes) by default, 10–3600). It locks again when the time runs out, even if the popup is open. The popup has a **Lock now** button that also shows the time left (for example `Lock now · 1:42`), and closing the browser locks it too. After 5 wrong PINs the PIN is blocked for 15 minutes; the Vault token is kept.

If you forget the PIN, log out on the Options page. That removes the PIN together with the Vault token, and you log in again.

The PIN is stored only as a salted PBKDF2-SHA256 hash. **What it does not do:** it is a lock on the extension's screens, not encryption. The Vault token stays in the browser profile, so it does not protect against someone who can read your profile files or use the token directly. Use your operating system's lock screen and a narrow Vault policy for that. The list of paths on the Options page is not hidden.

### Export/Import credentials

**Export:** Download all your Vault credentials as a CSV file from the Settings page. The CSV contains paths, usernames, passwords, and URLs in plain text — keep it secure.

**Import:** Upload a CSV file to bulk import credentials into Vault. The import function:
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

## Requirements

1. Vault needs to be prepared to use this extension.
   Usernames and passwords we wish to retrieve from Vault need to be defined in a KV store.
   Version 1 and 2 of the KV store are supported — only differences are the Vault policies you will have to write.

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

> **Note:** You can store credentials in any KV store within your Vault instance, not just `/secret/vaultCreds`. Specify your custom secrets path in the Options page.

## Example policies

There are two short docs to get you started with access policies:

- [KV version 1](docs/access_policies_v1.md)
- [KV version 2](docs/access_policies_v2.md)

If you just installed Vault — you probably have Version 2.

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
- Firefox: update manifestV2 to v2.4.0

## Notes

Tested with Vault 1.0.x and above.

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

### Setup development Vault instance

Set up a local dev Vault instance using the `./start_dev_environment.sh` script. The script uses Docker (also works with Podman) to start Vault in dev mode and configure a user `admin` with password `foo` for the userpass module. A default VaultCreds secret for `google.com` is included.

Vault Web UI is available at http://localhost:8200/ui — login with the `myroot` token.

The script also spins up an openLDAP test server based on [docker-test-openldap](https://github.com/rroemhild/docker-test-openldap) and configures Vault to use it.

After running the script, log in to the extension like this:

![VaultCreds dev login](docs/VaultCredsDevLogin.png 'VaultCreds dev login')

Use `foo` as the password for the `admin` user.

This user has access to secrets in the `Admin` folder and no access to the `Denied` folder, as defined in [dev_default.hcl](dev_default.hcl).

You can also log in as any [Futurama user](https://github.com/rroemhild/docker-test-openldap) from the openLDAP test server. Users from the `admin_staff` group get the `admin` policy applied:

```bash
docker exec -it --env 'VAULT_ADDR=http://127.0.0.1:8200' dev-vault sh -c 'vault login -method=ldap username=admin'
```

To stop and delete the dev Vault instance:

**For Docker:**
```bash
docker stop dev-vault dev-ldap
docker rm dev-vault dev-ldap
```

**For Podman:**
```bash
podman pod rm -f vaultcreds-dev
```

Afterwards it can be recreated with the [start_dev_environment.sh](start_dev_environment.sh) script.
