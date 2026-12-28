#!/usr/bin/env bash
# Verification before closing a pull request as superseded (gitops §11, §24).
#
# Prevents engineering work from being lost when an agent or script closes
# a PR without diff verification.
#
# Usage:
#   scripts/supraops/verify/verify-superseded.sh <branch_or_commit> [--ignore-changelog]
set -euo pipefail

cd "$(dirname "$0")/../.."

if [ $# -lt 1 ]; then
  echo "Usage: scripts/supraops/verify/verify-superseded.sh <branch_or_commit> [--ignore-changelog]" >&2
  exit 1
fi

PYTHONPATH=scripts/supraops/deliver:scripts/supraops python3 -m pr_closure "$@"

