#!/usr/bin/env sh
set -eu

repository_root="$(git rev-parse --show-toplevel)"
commit="$(git rev-parse --short=12 HEAD)"
message="$(git log -1 --pretty=%s)"

node -e 'require("node:fs").writeFileSync(process.argv[1], JSON.stringify({ commit: process.argv[2], message: process.argv[3] }))' \
  "$repository_root/frontend/build-metadata.json" \
  "$commit" \
  "$message"

echo "Prepared frontend build metadata for commit $commit."
