#!/usr/bin/env bash
# Signs in as operator@hubx.co through the gateway with the demo password of the environment file and prints only the
# HTTP status code (200 expected). The request body goes on stdin, so the value is on no command line.
# Usage: make demo-sign-in   (ENV_FILE overrides .env)
set -euo pipefail
cd "$(dirname "$0")/.."

env_file="${ENV_FILE:-.env}"
value=$(sed -n 's/^DEMO_PASSWORD=//p' "$env_file" 2>/dev/null || true)
if [ -z "$value" ]; then
  echo "demo-sign-in: DEMO_PASSWORD is not set in $env_file (run make env)" >&2
  exit 1
fi
case "$value" in
  *[!A-Za-z0-9]*) echo "demo-sign-in: DEMO_PASSWORD in $env_file must contain only letters and digits" >&2; exit 1 ;;
esac

printf '{"email":"operator@hubx.co","password":"%s"}' "$value" \
  | curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' --data-binary @- \
      http://localhost:8080/api/auth/sign-in
