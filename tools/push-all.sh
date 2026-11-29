#!/usr/bin/env bash
# Push the current branch to GitHub first, then Gitee.
# The pre-push hook blocks video/audio artifacts on both remotes.
set -u

cd "$(git rev-parse --show-toplevel)" || exit 1
branch="${1:-$(git rev-parse --abbrev-ref HEAD)}"
status=0

echo "==> [1/2] GitHub (github)  branch=${branch}"
if git push github "$branch"; then
  echo "==> GitHub OK"
else
  echo "==> GitHub FAILED" >&2
  status=1
fi

echo "==> [2/2] Gitee (origin)  branch=${branch}"
if git push origin "$branch"; then
  echo "==> Gitee OK"
else
  echo "==> Gitee FAILED" >&2
  status=1
fi

exit "$status"
