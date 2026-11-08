#!/bin/sh

# Starts a dev Vault (KV version 2) and an OpenLDAP test server for the extension.
#
#   ./testing/start_dev_environment.sh                          (Docker)
#   CONTAINER_ENGINE=podman ./testing/start_dev_environment.sh  (Podman)
#
# Afterwards the userpass user admin (password foo) and the LDAP test users can
# log in. Stop and remove everything with:  <engine> rm -f dev-vault dev-ldap

set -eu

ENGINE=${CONTAINER_ENGINE:-docker}
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
VAULT_IMAGE=docker.io/hashicorp/vault:1.21.4
LDAP_IMAGE=docker.io/rroemhild/test-openldap:latest

# Remove the containers of an earlier run
"$ENGINE" rm -f dev-vault dev-ldap >/dev/null 2>&1 || true

"$ENGINE" run \
    --cap-add=IPC_LOCK \
    --detach \
    --env 'VAULT_DEV_ROOT_TOKEN_ID=myroot' \
    --name=dev-vault \
    --publish 8200:8200/tcp \
    --publish 10389:10389 \
    --publish 10636:10636 \
    --rm \
    "$VAULT_IMAGE" >/dev/null

# The LDAP server shares the network of the Vault container, so that Vault
# reaches it on localhost and its ports are published together with Vault's
"$ENGINE" run \
    --rm \
    --detach \
    --name=dev-ldap \
    --network container:dev-vault \
    "$LDAP_IMAGE" >/dev/null

printf 'Waiting for Vault'
tries=0
until "$ENGINE" exec --env 'VAULT_ADDR=http://127.0.0.1:8200' dev-vault vault status >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ]; then
        printf '\nVault did not become ready\n' >&2
        exit 1
    fi
    printf '.'
    sleep 1
done
printf ' ready\n'

VAULT_SETUP="
# Login to Vault
vault login myroot

# Create example secrets for google.com domains
vault kv put secret/vaultCreds/admin/google.com username=testUser password=unsafe username2=testUser2 password2=unsafe2
vault kv put secret/vaultCreds/denied/google.com username=testUser password=unsafe

# Enable userpass auth and create example user
vault auth enable userpass
vault write \
    auth/userpass/users/admin \
    password=foo \
    policies=admins
vault write sys/policy/default policy=@/dev_default.hcl

# Enable LDAP auth
vault auth enable ldap
# Configure LDAP for test-openldap server
vault write auth/ldap/config \
    url='ldaps://localhost:10636' \
    userattr=uid \
    userdn='ou=people,dc=planetexpress,dc=com' \
    groupdn='ou=people,dc=planetexpress,dc=com' \
    groupfilter='(objectClass=group)' \
    groupattr='cn' \
    binddn='cn=admin,dc=planetexpress,dc=com' \
    bindpass='GoodNewsEveryone' \
    insecure_tls=true \
    starttls=true
vault write auth/ldap/groups/admin_staff policies=admin
"

"$ENGINE" cp "$SCRIPT_DIR/dev_default.hcl" dev-vault:/

"$ENGINE" exec -i --env 'VAULT_ADDR=http://127.0.0.1:8200' dev-vault sh -c "$VAULT_SETUP"

printf "\n\nDEV ENVIRONMENT STARTED!\n  Root token: myroot\n  Vault web address: http://127.0.0.1:8200/ui\n\n  Userpass user: admin\n  Userpass password: foo\n\n  LDAP test user: bender\n  LDAP test user password: bender\n  LDAP test admin: professor\n  LDAP test admin password: professor\n"
