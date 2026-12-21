# SafeLine Deployment Kit — SafeLine WAF amader app-er shamne

**(Banglish / Bengali)** — Ei folder-e amra SafeLine (雷池) WAF deploy korar jonno
safe, ready-to-use files rakhechi. Amader Python app chole: `python3 tools/serve.py 8000`
(solely `127.0.0.1:8000`-e bind thake). SafeLine ke **app-er shamne** (reverse proxy)
boshte hobe — client → SafeLine (80/443) → `127.0.0.1:8000` → Python app.

---

## 1. SafeLine ki?

SafeLine ekta **self-hosted WAF (Web Application Firewall)** — GitHub:
<https://github.com/chaitin/SafeLine.git>. Eta reverse-proxy hishebe kaj kore:
internet-er traffic app-e jabar age filter kore. Eti protect kore:

| Feature | Ki kore |
|---|---|
| **Block Web Attacks** | SQL injection, XSS, code/command injection, CRLF, XXE, SSRF, path traversal, RCE ityadi block kore |
| **Rate Limiting** | IP-方向 / IP-fula rate-limit — DoS, brute-force, traffic surge thake raksha kore |
| **Anti-Bot Challenge** | CAPTCHA/challenge diye bot/crawler block kore, manush user pas kore |
| **Authentication Challenge** | Visitor ke password dite hoy — na dile block |
| **Dynamic Protection (HTML & JS)** | Har bar HTML/JS code dynamically encrypt kore, scrape/kopy kora kothin hoy |
| **Web ACL** | Path/IP-based allow/block rule |

(Ei tada cloned repo `README.md` "FEATURES" section theke noya.)

---

## 2. Required environment (VPS)

- **Linux VPS** (x86_64/arm64) + **root** / sudo.
- **Docker** + **Docker Compose** (`docker compose` plugin) installed.
- Firewall-e **80/tcp, 443/tcp** (public traffic) **aar 9443/tcp** (SafeLine admin UI) open rakhte hobe.
- Komech 1 GB RAM + ~5 GB free disk ( installer ei condition check kore).
- Docker compose `tengine` container **host network**-e chole, tai `127.0.0.1:8000`
  direct reachable — kono extra docker link/network lagbe na.

### Abar ekta important kotha (amader local environment)

Ei environment-e **Docker nei** — tai amra SafeLine **eta-i run korte parchi na**.
Amra repo clone korte pari (already `/data/user/.../safeline-src`-e clone achhe),
ar `version.json`, `compose.yaml`, `scripts/manage.py` porleam — kintu `docker compose up`
cholabe na. Tai ei kit-ta **user-er VPS-er jonno** ready kore rakha hoyeche.
Local-e `bash tools/safeline/setup.sh` chalaleo shudhu Docker miss korar message dekha jabe
(exit) — eta kono WAF start korbe na.

---

## 3. Install (VPS-e)

### Option A — Official installer (documented command)

Official docs: <https://docs.waf.chaitin.com/en/GetStarted/Deploy>
Official repo README-o ei link-ei dey (install guide). Bionalik installer command
(internet-e bahul prosiddho):

```bash
bash <(curl -sSL https://resource.revive.tech/safeline/install.sh)
```

> **Verify note / caveat:** cloned repo `README.md`-e eta direct likha nei — shudhu
> "Install Guide" link achhe. `scripts/manage.py`-e dekha jay download-gulo
> `https://waf-ce.chaitin.cn/release/latest/...` theke hoy (`DOMAIN = 'waf-ce.chaitin.cn'`).
> Ei environment-e Docker na thakay amra installer URL-ta live-e Test korte parlam na.
> Tai ei command-ta chalanoar age **install guide link-e giye ek bar confirm koren**
> (image-source/region depending-e URL differ hote pare). Password kono jaygay invent
> kori ni — installer/doc jeta bole ta-i use koren.

### Option B — Compose-based steps (repo source theke)

Clone + compose (official `compose.yaml` + `version.json` use kore):

```bash
git clone --depth 1 https://github.com/chaitin/SafeLine.git safeline-src
cd safeline-src
cat version.json          # latest_version, e.g. v9.2.7
cp compose.yaml docker-compose.yaml
cp /path/to/Instagram-clone/tools/safeline/.env.example .env
# .env edited koren (PASSWORD kothao hardcode korben na — setup.sh random generate kore)
# Manual compose-e IMAGE_PREFIX=chaitin (Docker Hub) set korte hote pare;
# official installer/manage.py eta auto-detect kore.
docker compose --env-file .env up -d
docker compose ps
```

Amar kit-er `setup.sh` ei kaj-gulo already kore (Docker check, clone, version.json
theke IMAGE_TAG, random password, `.env` 0600 perms) — VPS-e:

```bash
bash tools/safeline/setup.sh
```

Admin UI: `https://<VPS-IP>:9443/` (first-run-e admin account/password set korte hoy —
kono default/fake password ei kit-e nei).

---

## 4. SafeLine UI-te app add kora (exact steps)

1. Login: `https://<VPS-IP>:9443/`.
2. **Application Management → Applications → Add Application**.
3. **Name:** `instagram-clone` (ja), **Protocol:** `HTTP`,
   **Domain/Port:** `example.com` (apnar domain bokse) / port `80`.
4. **Upstream (backend address):**
   - `http://127.0.0.1:8000` — tengine host-mode-e thakay ei loopback-i kaj kore;
   - **ba** host gateway (docker bridge) `http://<host-gateway-ip>:8000` jodi
     app container-e chole. Amader case-e app host-e (`127.0.0.1:8000`) — tai
     **`http://127.0.0.1:8000`** use koren.
5. **Save** → status "online/healthy" na dekha porjonto wait koren.
6. Ei application-er **Protection / Policies** tab-e nicher gulo **ON** koren:

| Setting | Action |
|---|---|
| **Anti-Bot Challenge** | Enable — bot/crawler-e challenge dekhabey, human pas hobey |
| **Rate Limiting** | Enable + reasonable limit (e.g. per-IP 100 req/min) — brute-force/DoS raksha |
| **Authentication Challenge** | Enable — visitor-e password dite hobey (secret set koren, ei file-e likhben na) |
| **Dynamic Protection** | Enable — HTML/JS har visit-e encrypt hobey |
| **Web ACL** | Nicher rule-gulo add koren ⬇ |

### ACL rules (exact)

| # | Rule | Path | Action | Rationale |
|---|---|---|---|---|
| 1 | Block | `/admin*` | **Block / Deny** | Amader app already `/admin`, `/admin/`, `/admin.css`, `/admin.js` → **404** dey (`tools/serve.py` dekhechen). WAF-te-o block rakha hoy — double safety. |
| 2 | Allow | `/panel-*` | **Allow / Pass** | Amader secret admin panel path default-e random `/panel-<hex>` (DB-e save hoy) boshle `ADMIN_PATH=/secret-path` diye customize kora jay. Ei path-i allow korte hobe. |

**Caution:** API endpoints `/api/admin/*` alada (cookie-based auth) — `/admin*`-er
sathe match kore na (`/api/admin` ≠ `/admin`), tai block rule-e oti abaichhe na.
Kintu **Authentication Challenge / Anti-Bot** chalale admin panel-er JS API call-oj
challenge-e pora jay — tai `/panel-*` (ar lagbe hole `/api/admin/*`) ke
ACL-**allowlist**-e rakha recommended. Apnar actual ADMIN_PATH kothao share korben na.

---

## 5. Files ei kit-e

- `README.md` — ei document.
- `.env.example` — shudhu placeholder; kono real secret nei.
- `setup.sh` — safe, idempotent-ish shell script (make executable already).
- `app-compose.snippet.yaml` — comment-only example: host-mode tengine → local Python app.

> **Security:** `.env` (generated) kothao commit korben na — already `.gitignore`-e
> rakha uchit. Password/token kakhono README-ba source-e likhben na.
