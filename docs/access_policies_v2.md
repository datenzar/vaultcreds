# Example access policies using Vault KV version 2

VaultCreds works with the second version of the Vault KV store, which separates policies into data and metadata access.
The extension reads the secrets from `<mount>/data/...` and lists the folders on `<mount>/metadata/...`, so a token needs `read` on the data paths and `list` on the metadata paths. Without `list` the popup shows "No permission" for the folder. KV version 1 is not supported.

VaultCreds already expects you to separate credentials by the different organisations/teams/groups that want to access them.
The full path that VaultCreds expects inside of your Vault installation looks like this: `/secret/vaultCreds/[ORG]/[REGEX]` where org represents the mentioned groups and the regex should match "something" in your URL. Paths are case sensitive.

In the following I will show you how to restrict access to your VaultCreds credentials to groups in Vault. The extension logs in with LDAP, Userpass, the Vault web UI (any auth method) or a token. If you use LDAP, I recommend the LDAP group mapping mechanism explained in the [Vault Documentation](https://developer.hashicorp.com/vault/docs/auth/ldap#group-membership-resolution)

Additionally I assume that you are familiar with the model of [Policies in Vault](https://www.vaultproject.io/docs/concepts/policies.html).

## Disclaimer

This document is only meant to be a quick getting started for people generally knowledgable in Vault.
The files provided here are solely meant as examples and very likely do not express best practice or a secure installation.

## Default Policy

default.hcl:
```hcl
[...]

# Allow listing orgs in VaultCreds
path "secret/metadata/vaultCreds" {
  capabilities = [
    "list",
  ]
}

# Deny any access to vaultCreds credentials by default
path "secret/data/vaultCreds/*" {
  capabilities = [
    "deny",
  ]
}
```
`vault write /sys/policy/default policy=@default.hcl`

## Organsational policy

Assuming that `org1` is a group in your Vault installation - this would be the policy you need to allow them access to their credentials.
Repeat this for every group that needs access to VaultCreds.

org1.hcl:
```hcl
# Allow org1 full access to their credentials
path "secret/data/vaultCreds/org1/*" {
  capabilities = [
    "create",
    "read",
    "update",
    "delete",
  ]
}

path "secret/metadata/vaultCreds/org1/" {
  capabilities = [
    "list",
  ]
}
```

`vault write /sys/policy/org1 policy=@org1.hcl`

## Example credentials

Here is an example of how to fill your new group with a test credential:

testcreds.json:
```json
{
  "title": "Just testing",
  "username": "testUser",
  "password": "abc123",
  "comment": "This is a test entry"
}
```

`vault kv put secret/vaultCreds/org1/e @testcreds.json`

This will result in a "file" at the path vaultCreds/org1/e which will match all URLs that contain at least one 'e'.
