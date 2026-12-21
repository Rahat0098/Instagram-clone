#!/usr/bin/env bash
# SafeLine deployment helper — prepares files ONLY; does NOT install/start Docker
# or run any downloaded/untrusted code. Run this on the VPS (Linux + Docker).
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

REPO_URL="https://github.com/chaitin/SafeLine.git"
SRC_DIR="$SCRIPT_DIR/safeline-src"
ENV_FILE="$SCRIPT_DIR/.env"
EXAMPLE_FILE="$SCRIPT_DIR/.env.example"

log()  { printf '[safeline] %s\n' "$*"; }
fail() { printf '[safeline] ERROR: %s\n' "$*" >&2; exit 1; }

# (a) Docker + Compose precheck. Exit early with a clear message if unavailable.
command -v docker >/dev/null 2>&1 \
  || fail "Docker not found. Install Docker on this Linux VPS first, then re-run. SafeLine cannot run without Docker; this kit only prepares files."
if ! docker compose version >/dev/null 2>&1 && ! command -v docker-compose >/dev/null 2>&1; then
  fail "Docker Compose not found (tried 'docker compose version' and 'docker-compose'). Install the Compose plugin, then re-run."
fi
command -v git >/dev/null 2>&1     || fail "git not found (needed to clone the SafeLine source)."
command -v python3 >/dev/null 2>&1 || fail "python3 not found (needed to read version.json safely)."
log "Docker + Compose + git + python3 present."

# (b) Clone SafeLine into ./safeline-src if missing. Never delete/clobber user data.
if [ -d "$SRC_DIR/.git" ]; then
  log "$SRC_DIR already exists — skipping clone."
elif [ -e "$SRC_DIR" ]; then
  fail "$SRC_DIR exists but is not a git repository; move it aside before re-running (refusing to overwrite)."
else
  log "Cloning SafeLine source -> $SRC_DIR"
  git clone --depth 1 "$REPO_URL" "$SRC_DIR"
fi

VERSION_FILE="$SRC_DIR/version.json"
[ -f "$VERSION_FILE" ] || fail "version.json not found in $SRC_DIR (unexpected source layout)."

# (c) Read latest_version from version.json via a JSON parser — NOT eval, NOT source.
IMAGE_TAG="$(python3 - "$VERSION_FILE" <<'PY'
import json, re, sys
with open(sys.argv[1], encoding='utf-8') as fh:
    data = json.load(fh)
tag = data.get('latest_version') or data.get('rec_version') or ''
if not re.fullmatch(r'[A-Za-z0-9._-]+', tag):
    raise SystemExit('bad or empty IMAGE_TAG in version.json: %r' % tag)
print(tag)
PY
)"
[ -n "$IMAGE_TAG" ] || fail "Could not determine IMAGE_TAG from version.json."
log "IMAGE_TAG = $IMAGE_TAG (from version.json)"

# (d) Generate a random 20-char alphanumeric POSTGRES_PASSWORD and write .env.
#     If .env already exists, leave it untouched so existing secrets are preserved.
if [ -e "$ENV_FILE" ]; then
  log ".env already exists — leaving it untouched (remove it to regenerate). Keep it out of git."
else
  [ -f "$EXAMPLE_FILE" ] || fail "Missing $EXAMPLE_FILE"
  # secrets is cryptographically strong; avoids the tr|head SIGPIPE trap under pipefail.
  POSTGRES_PASSWORD="$(python3 - <<'PY'
import secrets, string
alphabet = string.ascii_letters + string.digits
print(''.join(secrets.choice(alphabet) for _ in range(20)))
PY
)"
  [ "${#POSTGRES_PASSWORD}" -eq 20 ] || fail "Failed to generate a 20-char password."
  # All substituted values are alnum or [A-Za-z0-9._-], so sed delimiters are safe.
  umask 077
  sed \
    -e "s|^SAFELINE_DIR=.*|SAFELINE_DIR=/opt/safeline|" \
    -e "s|^SUBNET_PREFIX=.*|SUBNET_PREFIX=10.255.0|" \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${POSTGRES_PASSWORD}|" \
    -e "s|^MGT_PORT=.*|MGT_PORT=9443|" \
    -e "s|^IMAGE_TAG=.*|IMAGE_TAG=${IMAGE_TAG}|" \
    -e "s|^SAFELINE_UPSTREAM=.*|SAFELINE_UPSTREAM=http://127.0.0.1:8000|" \
    -e "s|^WAF_DOMAIN=.*|WAF_DOMAIN=example.com|" \
    "$EXAMPLE_FILE" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  unset POSTGRES_PASSWORD
  log "Wrote $ENV_FILE with mode 0600 and a freshly generated password."
fi

# (e) Next steps. We never pipe curl to bash and never execute manage.py here.
cat <<EOF

[safeline] NEXT STEPS (run manually on the VPS):
  1. Review .env:        cat "$ENV_FILE"     # set SAFELINE_DIR / WAF_DOMAIN to your values
  2. Install SafeLine (confirm the command on the official guide before running):
       bash <(curl -sSL https://resource.revive.tech/safeline/install.sh)
     Guide: https://docs.waf.chaitin.com/en/GetStarted/Deploy
     OR manual compose from $SRC_DIR:
       # set IMAGE_PREFIX=chaitin (Docker Hub) in .env; installer/manage.py picks this automatically
       cp compose.yaml docker-compose.yaml
       docker compose --env-file "$ENV_FILE" up -d
  3. Admin UI:           https://<VPS-IP>:9443/   (choose your own admin password)
  4. Add Application:    upstream http://127.0.0.1:8000 , domain = WAF_DOMAIN
  5. Enable:             Anti-Bot Challenge, Rate Limiting, Authentication Challenge, Dynamic Protection
  6. Web ACL:            Block /admin*  (our app already returns 404 there)
                         Allow  /panel-*  (secret admin path / ADMIN_PATH)
  7. Start our app:      python3 tools/serve.py 8000   (127.0.0.1:8000)

[safeline] Done. This script did not start Docker, did not run any downloaded script,
[safeline] and did not hardcode or invent any password/token.
EOF
