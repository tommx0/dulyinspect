#!/bin/bash
# Checks the npm packages bundled with the Edge Functions for known vulnerabilities; fails on high or critical ones.
# Runs in a container, so the host needs no Node.
set -euo pipefail
cd "$(dirname "$0")"
docker run --rm -v "$PWD:/edge:ro" -w /edge node:24-trixie-slim npm audit --omit=dev --audit-level=high
