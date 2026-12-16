#!/bin/bash
# Three real builds of postmark-site. The data is refreshed ONCE (read-only GETs, as test.yml's build job does) in the main
# tree and copied into the others, so before and after show the same town.
set -euo pipefail
declare -A REF=(
  [main]=4ea73e9bf684d78a42470d3081c60393e010dc55      # postmark-town/postmark-site main
  [cicada]=35392d01308c931e9e41d68076ec26f5cc56af48    # lovelyloro hotfix/poll-says-what-it-checked (#650)
  [lacewing]=fb333672f7fb3effa750e5bc6de61ed86840fd59  # lovelyloro hotfix/poll-gives-up (#651)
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
for n in main cicada lacewing; do fetch_tree "$n" "${REF[$n]}"; done
(cd trees/main && npm ci --no-audit --no-fund && node tools/fetch-town.mjs)
# the refreshed data: everything the refresh changed or added in the main tree, copied as is
(cd trees/main && { git diff --name-only; git ls-files --others --exclude-standard; } | grep -v '^node_modules/' | sort -u > ../../refreshed.txt)
echo "refreshed files: $(wc -l < refreshed.txt)"
for n in cicada lacewing; do
  while read -r f; do mkdir -p "trees/$n/$(dirname "$f")"; cp "trees/main/$f" "trees/$n/$f"; done < refreshed.txt
done
for n in main cicada lacewing; do
  (cd "trees/$n" && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && PUBLIC_BUILD_SHA=$(git rev-parse HEAD) npm run build && test -d dist-town && echo "$n built")
done
