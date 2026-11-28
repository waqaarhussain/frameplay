#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
revision=5e7e0a4625135851eeb4d034988886dd1fe2dbb2
if test -d native/Plozz; then
  python3 tools/brand-plozz.py native/Plozz
  echo 'Applied FramePlay overlay to existing native source.'
  exit 0
fi
git fetch --no-tags --depth=1 https://github.com/brandomoore/Plozz.git "$revision"
test "$(git rev-parse FETCH_HEAD)" = "$revision"
mkdir -p native
git read-tree --prefix=native/Plozz/ -u FETCH_HEAD
python3 tools/brand-plozz.py native/Plozz
# Preserve the exact upstream identity independently of the FramePlay commit.
printf '%s\n' "$revision" > native/UPSTREAM_REVISION
