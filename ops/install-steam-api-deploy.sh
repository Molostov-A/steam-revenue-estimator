#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || $EUID != 0 ]]; then
  echo "Usage as root: $0 DEPLOY_PUBLIC_KEY_FILE" >&2
  exit 2
fi

public_key=$(tr -d '\r' < "$1")
if [[ ! $public_key =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ [^[:cntrl:]]*)?$ ]]; then
  echo 'Expected a single Ed25519 public key.' >&2
  exit 2
fi

deploy_home=/var/lib/steam-estimator-deploy
base=/opt/steam-estimator-deploy
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
bash -n "$script_dir/deploy-steam-api.sh"
if [[ ! -f $base/current/server.js && ! -f /opt/steam-estimator/server.js ]]; then
  echo 'Could not locate the existing Steam API installation.' >&2
  exit 1
fi

staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT

id steam-deploy >/dev/null 2>&1 || useradd --system --user-group --home-dir "$deploy_home" --no-create-home --shell /bin/bash steam-deploy
id steam-estimator >/dev/null 2>&1 || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin steam-estimator

install -d -m 0755 -o root -g root "$deploy_home" "$deploy_home/.ssh"
install -d -m 0755 -o steam-deploy -g steam-deploy "$base" "$base/releases"
if [[ ! -d $base/repo.git ]]; then
  runuser -u steam-deploy -- git init --quiet --bare "$base/repo.git"
fi
if [[ ! -L $base/current ]]; then
  runuser -u steam-deploy -- ln -s /opt/steam-estimator "$base/current"
fi

cat > "$staging/sudoers" <<'EOF'
steam-deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart steam-estimator.service
EOF
visudo -cf "$staging/sudoers"
install -m 0440 -o root -g root "$staging/sudoers" /etc/sudoers.d/steam-api-deploy

install -m 0755 -o root -g root "$script_dir/deploy-steam-api.sh" /usr/local/bin/steam-api-deploy
printf 'restrict,command="/usr/local/bin/steam-api-deploy" %s\n' "$public_key" > "$staging/authorized_keys"
install -m 0644 -o root -g root "$staging/authorized_keys" "$deploy_home/.ssh/authorized_keys"

cat > "$staging/20-deploy.conf" <<'EOF'
[Service]
User=steam-estimator
Group=steam-estimator
WorkingDirectory=/opt/steam-estimator-deploy/current
NoNewPrivileges=true
EOF
drop_in=/etc/systemd/system/steam-estimator.service.d
install -d -m 0755 "$drop_in"
install -m 0644 -o root -g root "$staging/20-deploy.conf" "$drop_in/20-deploy.conf"
systemd-analyze verify steam-estimator.service
systemctl daemon-reload
