#!/usr/bin/env python3
"""SQLite store for the local app: users, keys, devices, usage logs and settings.

Everything is local to this preview. No third-party service is called here.
Set APP_DB_PATH to move the database; by default it lives at tools/app.db.
"""
import hashlib
import os
import re
import secrets
import sqlite3
import string
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.abspath(os.environ.get("APP_DB_PATH") or os.path.join(HERE, "app.db"))

KEY_ALPHABET = string.ascii_uppercase + string.digits
KEY_RE = re.compile(r"^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$")
FP_RE = re.compile(r"^DX-[A-Z0-9]{8}$")
# Demo-looking keys from any earlier install are rotated on startup so no
# predictable key can ever be used to enter the app.
DEMO_KEY_RE = re.compile(r"^(?:DEV0|DEMO|TEST|XMPL|ADMIN|SAMPLE)-", re.IGNORECASE)


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def normalize_key(raw):
    s = re.sub(r"[^A-Za-z0-9]", "", str(raw or "")).upper()
    if len(s) == 12:
        return f"{s[:4]}-{s[4:8]}-{s[8:]}"
    return s


def valid_key_format(key):
    return bool(KEY_RE.match(str(key or "")))


def valid_fp(fp):
    return bool(FP_RE.match(str(fp or "").strip()))


def normalize_telegram(value):
    s = str(value or "").strip()
    if not s:
        return ""
    if s.startswith("http://") or s.startswith("https://"):
        return s
    if s.startswith("@"):
        s = s[1:]
    if re.match(r"^[A-Za-z0-9_]{3,64}$", s):
        return "https://t.me/" + s
    return s


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", str(password).encode(), salt.encode(), 120000).hex()
    return f"{salt}${digest}"


def verify_password(password, stored):
    try:
        salt, digest = str(stored or "").split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", str(password).encode(), salt.encode(), 120000).hex()
    return secrets.compare_digest(candidate, digest)


# Deliberately credential-free: nothing here grants access by default.
DEFAULT_SETTINGS = {
    "brand_name": os.environ.get("BRAND_NAME", "ReelLens"),
    "brand_tagline": os.environ.get("BRAND_TAGLINE", "Private reel insights & analytics"),
    "telegram_support": os.environ.get("TELEGRAM_SUPPORT", ""),
    "logo_url": os.environ.get("BRAND_LOGO_URL", "/brand-logo.svg"),
    "api_mode": os.environ.get("SCRAP_API_MODE", "mock"),
    "scrap_api_base": os.environ.get("SCRAP_API_BASE", "").rstrip("/"),
    "scrap_api_key": os.environ.get("SCRAP_API_KEY", ""),
    "scrap_device_fp": os.environ.get("SCRAP_DEVICE_FP", ""),
}


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = connect()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              telegram TEXT DEFAULT '',
              email TEXT DEFAULT '',
              phone TEXT DEFAULT '',
              notes TEXT DEFAULT '',
              status TEXT NOT NULL DEFAULT 'active',
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS keys (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              key_value TEXT NOT NULL UNIQUE,
              user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              label TEXT DEFAULT '',
              status TEXT NOT NULL DEFAULT 'active',
              max_devices INTEGER NOT NULL DEFAULT 1,
              expires_at TEXT,
              notes TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS devices (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              key_id INTEGER NOT NULL REFERENCES keys(id) ON DELETE CASCADE,
              fingerprint TEXT NOT NULL,
              label TEXT DEFAULT '',
              user_agent TEXT DEFAULT '',
              last_ip TEXT DEFAULT '',
              first_seen TEXT NOT NULL,
              last_seen TEXT NOT NULL,
              UNIQUE(key_id, fingerprint)
            );

            CREATE TABLE IF NOT EXISTS usage_logs (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              key_id INTEGER,
              key_value TEXT DEFAULT '',
              user_id INTEGER,
              action TEXT NOT NULL,
              path TEXT DEFAULT '',
              device_fp TEXT DEFAULT '',
              ip TEXT DEFAULT '',
              status INTEGER DEFAULT 200,
              meta TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS admin_sessions (
              token TEXT PRIMARY KEY,
              created_at TEXT NOT NULL,
              expires_at TEXT NOT NULL,
              ua_hash TEXT DEFAULT '',
              ip TEXT DEFAULT '',
              last_seen TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS app_sessions (
              token TEXT PRIMARY KEY,
              key_id INTEGER NOT NULL REFERENCES keys(id) ON DELETE CASCADE,
              fingerprint TEXT NOT NULL,
              ua_hash TEXT DEFAULT '',
              ip TEXT DEFAULT '',
              created_at TEXT NOT NULL,
              expires_at TEXT NOT NULL,
              last_seen TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS security_events (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              kind TEXT NOT NULL,
              ip TEXT DEFAULT '',
              subject TEXT DEFAULT '',
              meta TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_devices_key ON devices(key_id);
            CREATE INDEX IF NOT EXISTS idx_logs_key ON usage_logs(key_id);
            CREATE INDEX IF NOT EXISTS idx_logs_created ON usage_logs(created_at);
            CREATE INDEX IF NOT EXISTS idx_app_sessions_key ON app_sessions(key_id);
            CREATE INDEX IF NOT EXISTS idx_security_created ON security_events(created_at);
            CREATE INDEX IF NOT EXISTS idx_security_kind ON security_events(kind, created_at);
            """
        )
        _ensure_column(conn, "admin_sessions", "ua_hash", "TEXT DEFAULT ''")
        _ensure_column(conn, "admin_sessions", "ip", "TEXT DEFAULT ''")
        _ensure_column(conn, "admin_sessions", "last_seen", "TEXT DEFAULT ''")

        now = now_iso()
        for k, v in DEFAULT_SETTINGS.items():
            row = conn.execute("SELECT value FROM settings WHERE key=?", (k,)).fetchone()
            if row is None:
                conn.execute("INSERT INTO settings(key,value) VALUES(?,?)", (k, str(v)))

        generated_admin_password = ""
        if conn.execute("SELECT 1 FROM settings WHERE key='admin_password_hash'").fetchone() is None:
            configured = os.environ.get("ADMIN_PASSWORD", "").strip()
            if not configured:
                generated_admin_password = secrets.token_urlsafe(18)
            stored_password = configured or generated_admin_password
            conn.execute(
                "INSERT INTO settings(key,value) VALUES(?,?)",
                ("admin_password_hash", hash_password(stored_password)),
            )
        if conn.execute("SELECT 1 FROM settings WHERE key='session_secret'").fetchone() is None:
            conn.execute(
                "INSERT INTO settings(key,value) VALUES(?,?)",
                ("session_secret", secrets.token_urlsafe(48)),
            )

        row = conn.execute("SELECT id FROM users WHERE name=? ORDER BY id LIMIT 1", ("Owner",)).fetchone()
        if row:
            owner_id = row["id"]
        else:
            cur = conn.execute(
                "INSERT INTO users(name,telegram,notes,status,created_at) VALUES(?,?,?,?,?)",
                ("Owner", os.environ.get("TELEGRAM_SUPPORT", ""), "Default app owner", "active", now),
            )
            owner_id = cur.lastrowid

        rotated_keys = []
        for old in conn.execute("SELECT id, key_value FROM keys").fetchall():
            if DEMO_KEY_RE.match(str(old["key_value"] or "")):
                fresh = generate_key(conn)
                conn.execute("UPDATE keys SET key_value=? WHERE id=?", (fresh, old["id"]))
                conn.execute(
                    "UPDATE usage_logs SET key_value=? WHERE key_value=?",
                    (fresh, old["key_value"]),
                )
                conn.execute("DELETE FROM app_sessions WHERE key_id=?", (old["id"],))
                rotated_keys.append(fresh)

        created_owner_key = ""
        if not conn.execute("SELECT 1 FROM keys LIMIT 1").fetchone():
            env_owner = normalize_key(os.environ.get("OWNER_KEY", ""))
            owner_key = env_owner if valid_key_format(env_owner) else generate_key(conn)
            if not env_owner:
                created_owner_key = owner_key
            conn.execute(
                "INSERT INTO keys(key_value,user_id,label,status,max_devices,notes,created_at) VALUES(?,?,?,?,?,?,?)",
                (owner_key, owner_id, "Owner key", "active", 1, "Created on first run", now),
            )
        conn.commit()
        return {
            "generated_admin_password": generated_admin_password,
            "rotated_keys": rotated_keys,
            "created_owner_key": created_owner_key,
        }
    finally:
        conn.close()


def _ensure_column(conn, table, column, declaration):
    columns = {row["name"] for row in conn.execute("PRAGMA table_info(%s)" % table)}
    if column not in columns:
        conn.execute("ALTER TABLE %s ADD COLUMN %s %s" % (table, column, declaration))


def get_setting(conn, key, default=None):
    row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def set_setting(conn, key, value):
    conn.execute(
        "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, str(value if value is not None else "")),
    )


def public_settings(conn):
    return {
        "brand_name": get_setting(conn, "brand_name", "ReelLens"),
        "brand_tagline": get_setting(conn, "brand_tagline", ""),
        "telegram_support": normalize_telegram(get_setting(conn, "telegram_support", "")),
        "logo_url": get_setting(conn, "logo_url", "/brand-logo.svg"),
    }


def generate_key(conn):
    while True:
        parts = []
        for _ in range(3):
            parts.append("".join(secrets.choice(KEY_ALPHABET) for _ in range(4)))
        candidate = "-".join(parts)
        if conn.execute("SELECT 1 FROM keys WHERE key_value=?", (candidate,)).fetchone() is None:
            return candidate


def key_row_payload(row):
    if not row:
        return None
    return {
        "id": row["id"],
        "key": row["key_value"],
        "label": row["label"] or "",
        "status": row["status"],
        "max_devices": row["max_devices"],
        "expires_at": row["expires_at"],
    }


def key_is_expired(key_row):
    exp = key_row["expires_at"]
    if not exp:
        return False
    try:
        dt = datetime.fromisoformat(str(exp).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt <= datetime.now(timezone.utc)
    except Exception:
        return False


def validate_and_bind(conn, raw_key, fp, *, bind=True, user_agent="", ip="", label=""):
    """Verify key + device binding. Returns (ok, http_status, payload, key_row, device_row)."""
    key_value = normalize_key(raw_key)
    fp = str(fp or "").strip().upper()
    if not valid_key_format(key_value):
        return False, 400, {"valid": False, "code": "invalid_key", "error": "Please enter a valid access key."}, None, None
    if not valid_fp(fp):
        return False, 400, {"valid": False, "code": "invalid_device", "error": "Device fingerprint is missing or invalid."}, None, None
    row = conn.execute("SELECT * FROM keys WHERE key_value=?", (key_value,)).fetchone()
    if not row:
        return False, 404, {"valid": False, "code": "invalid_key", "error": "Invalid access key."}, None, None
    if row["status"] != "active":
        return False, 403, {"valid": False, "code": "deactivated", "error": "This access key has been deactivated."}, row, None
    if key_is_expired(row):
        return False, 403, {"valid": False, "code": "expired", "error": "This access key has expired."}, row, None
    if row["user_id"]:
        owner = conn.execute("SELECT status FROM users WHERE id=?", (row["user_id"],)).fetchone()
        if owner and owner["status"] != "active":
            return False, 403, {"valid": False, "code": "deactivated", "error": "This user account has been disabled."}, row, None

    now = now_iso()
    devices = conn.execute(
        "SELECT * FROM devices WHERE key_id=? ORDER BY id", (row["id"],)
    ).fetchall()
    same = next((d for d in devices if d["fingerprint"] == fp), None)
    if same:
        conn.execute(
            "UPDATE devices SET last_seen=?, last_ip=?, user_agent=?, label=CASE WHEN ?<>'' THEN ? ELSE label END WHERE id=?",
            (now, ip or "", user_agent or "", label or "", label or "", same["id"]),
        )
        conn.commit()
        same = conn.execute("SELECT * FROM devices WHERE id=?", (same["id"],)).fetchone()
        return True, 200, {"valid": True, **key_row_payload(row)}, row, same

    max_devices = max(1, int(row["max_devices"] or 1))
    if len(devices) >= max_devices:
        return (
            False,
            403,
            {
                "valid": False,
                "code": "device_limit",
                "error": "This key is already active on another device. Contact admin to reset the device.",
            },
            row,
            None,
        )
    if not bind:
        return False, 403, {"valid": False, "code": "device_not_bound", "error": "This device is not registered for this key."}, row, None
    cur = conn.execute(
        "INSERT INTO devices(key_id,fingerprint,label,user_agent,last_ip,first_seen,last_seen) VALUES(?,?,?,?,?,?,?)",
        (row["id"], fp, label or "", user_agent or "", ip or "", now, now),
    )
    conn.commit()
    device = conn.execute("SELECT * FROM devices WHERE id=?", (cur.lastrowid,)).fetchone()
    return True, 200, {"valid": True, **key_row_payload(row)}, row, device


def log_usage(conn, key_row, action, *, path="", device_fp="", ip="", status=200, meta=""):
    conn.execute(
        "INSERT INTO usage_logs(key_id,key_value,user_id,action,path,device_fp,ip,status,meta,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
        (
            key_row["id"] if key_row else None,
            key_row["key_value"] if key_row else "",
            key_row["user_id"] if key_row else None,
            action,
            path,
            device_fp or "",
            ip or "",
            int(status),
            str(meta or "")[:500],
            now_iso(),
        ),
    )
    conn.commit()


# ---------------------------------------------------------------- sessions
def _token_hash(token):
    return hashlib.sha256(str(token or "").encode("utf-8")).hexdigest()


def create_app_session(conn, key_row, fingerprint, *, ua_hash="", ip=""):
    """Create an opaque app session. Only its SHA-256 hash is stored."""
    token = secrets.token_urlsafe(32)
    now_dt = datetime.now(timezone.utc)
    expires = (now_dt + timedelta(days=30)).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    conn.execute(
        """INSERT INTO app_sessions(token,key_id,fingerprint,ua_hash,ip,created_at,expires_at,last_seen)
           VALUES(?,?,?,?,?,?,?,?)""",
        (
            _token_hash(token), key_row["id"], str(fingerprint or "").upper(),
            str(ua_hash or ""), str(ip or ""), now_iso(), expires, now_iso(),
        ),
    )
    conn.commit()
    return token


def get_app_session(conn, token, *, ua_hash=""):
    if not token:
        return None
    row = conn.execute(
        "SELECT * FROM app_sessions WHERE token=? AND expires_at>?",
        (_token_hash(token), now_iso()),
    ).fetchone()
    if not row:
        return None
    if row["ua_hash"] and ua_hash and not secrets.compare_digest(str(row["ua_hash"]), str(ua_hash)):
        return None
    return row


def touch_app_session(conn, token):
    conn.execute("UPDATE app_sessions SET last_seen=? WHERE token=?", (now_iso(), _token_hash(token)))
    conn.commit()


def delete_app_session(conn, token):
    conn.execute("DELETE FROM app_sessions WHERE token=?", (_token_hash(token),))
    conn.commit()


def revoke_app_sessions(conn, key_id, fingerprint=""):
    if fingerprint:
        conn.execute(
            "DELETE FROM app_sessions WHERE key_id=? AND fingerprint=?",
            (key_id, str(fingerprint).upper()),
        )
    else:
        conn.execute("DELETE FROM app_sessions WHERE key_id=?", (key_id,))
    conn.commit()


# ------------------------------------------------------------ rate limiting
def record_security_event(conn, kind, *, ip="", subject="", meta=""):
    conn.execute(
        "INSERT INTO security_events(kind,ip,subject,meta,created_at) VALUES(?,?,?,?,?)",
        (str(kind), str(ip or ""), str(subject or "")[:200], str(meta or "")[:200], now_iso()),
    )
    conn.execute(
        "DELETE FROM security_events WHERE created_at < ?",
        ((datetime.now(timezone.utc) - timedelta(days=2)).replace(microsecond=0)
         .isoformat().replace("+00:00", "Z"),),
    )
    conn.commit()


def count_security_events(conn, kind, *, since, ip="", subject=""):
    sql = "SELECT COUNT(*) c FROM security_events WHERE kind=? AND created_at>=?"
    params = [kind, since]
    if ip:
        sql += " AND ip=?"
        params.append(ip)
    if subject:
        sql += " AND subject=?"
        params.append(subject)
    return conn.execute(sql, tuple(params)).fetchone()["c"]
