#!/bin/bash
# Three real builds of postmark-site, each from its own committed data (as test.yml's built-pages job builds: no read of the
# office API, which also rate-limits a burst). All three trees carry the same committed snapshot, so before and after show the
# same town.
set -euo pipefail
declare -A REF=(
  [main]=4ea73e9bf684d78a42470d3081c60393e010dc55      # postmark-town/postmark-site main
  [snail]=3228238653954ee6290a07f2b58f3d8c9f0efe92     # lovelyloro hotfix/bell-newest-first (#649)
)
fetch_tree () {
  local name=$1 sha=$2
  mkdir -p "trees/$name" && cd "trees/$name"
  git init -q
  git remote add town https://github.com/postmark-town/postmark-site
  git remote add fork https://github.com/lovelyloro/postmark-site
  GIT_LFS_SKIP_SMUDGE=1 git fetch -q --depth 1 town "$sha" 2>/dev/null || GIT_LFS_SKIP_SMUDGE=1 git fetch -q --depth 1 fork "$sha"
  git -c advice.detachedHead=false checkout -q FETCH_HEAD
  echo "$name at $(git rev-parse HEAD)"
  cd - >/dev/null
}
for n in main snail; do fetch_tree "$n" "${REF[$n]}"; done
for n in main snail; do
  (cd "trees/$n" && npm ci --no-audit --no-fund && PUBLIC_BUILD_SHA=$(git rev-parse HEAD) npm run build && test -d dist-town && echo "$n built")
done
