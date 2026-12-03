#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  echo 'Expected deploy followed by a commit SHA.' >&2
  exit 2
fi
revision=${BASH_REMATCH[1]}

base=/opt/steam-estimator-deploy
releases=$base/releases
repo=$base/repo.git
origin=https://github.com/Molostov-A/steam-revenue-estimator.git
service=steam-estimator.service

exec 9>"$base/deploy.lock"
flock --exclusive 9

git --git-dir="$repo" fetch --no-tags "$origin" '+refs/heads/main:refs/heads/main'
if [[ $(git --git-dir="$repo" rev-parse refs/heads/main) != "$revision" ]]; then
  echo "Skipped $revision because main has moved."
  exit 0
fi

previous=$(readlink -f -- "$base/current")
if [[ -f $previous/.release-commit && $(cat -- "$previous/.release-commit") == "$revision" ]] \
    && curl --fail --silent --max-time 3 http://127.0.0.1:3001/api/health >/dev/null; then
  echo "Already running $revision."
  exit 0
fi

candidate=$(mktemp -d -- "$releases/release-$revision.XXXXXX")
cleanup() {
  if [[ $(readlink -f -- "$base/current") != "$candidate" ]]; then
    rm -rf -- "$candidate"
  fi
}
trap cleanup EXIT

git --git-dir="$repo" archive "$revision" | tar -xf - -C "$candidate"
(cd "$candidate" && npm test)
printf '%s\n' "$revision" > "$candidate/.release-commit"
chmod 0755 "$candidate"

activate() {
  ln -sfn -- "$1" "$base/current.next"
  mv -Tf -- "$base/current.next" "$base/current"
}

wait_for_health() {
  local attempt
  for attempt in {1..15}; do
    if curl --fail --silent --max-time 2 http://127.0.0.1:3001/api/health >/dev/null; then
      return
    fi
    sleep 1
  done
  return 1
}

activate "$candidate"
if ! sudo -n /usr/bin/systemctl restart "$service" || ! wait_for_health; then
  echo "Deployment failed. Restoring $previous." >&2
  activate "$previous"
  sudo -n /usr/bin/systemctl restart "$service"
  exit 1
fi

backup=$(readlink -- "$base/previous" || true)
ln -sfn -- "$previous" "$base/previous"
if [[ $backup == "$releases"/release-* && $backup != "$previous" && $backup != "$candidate" ]]; then
  rm -rf -- "$backup"
fi
echo "Deployed $revision."
