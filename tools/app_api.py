#!/usr/bin/env python3
"""Local application backend: access-key gate + admin panel API.

All data lives in tools/app.db (see app_db.py). This module is intentionally
standard-library only so `python3 tools/serve.py` works without installs.

Public endpoints used by the app login screen:
  GET  /api/app-config
  POST /api/check-key-status
  POST /api/logout-device
  POST /api/app-logout

Admin endpoints (cookie session):
  POST /api/admin/login, /api/admin/logout, GET /api/admin/me
  GET  /api/admin/overview
  GET/POST/PATCH/DELETE /api/admin/users[/<id>]
  GET/POST/PATCH/DELETE /api/admin/keys[/<id>]
  POST /api/admin/keys/<id>/reset-devices
  GET  /api/admin/devices, DELETE /api/admin/devices/<id>
  GET  /api/admin/logs
  GET/PUT /api/admin/settings, POST /api/admin/api-test, POST /api/admin/password

The scraper proxy endpoint is used when admin settings set api_mode=live.
"""
import base64
import hashlib
import hmac
import ipaddress
import json
import os
import secrets
import socket
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import app_db as db

ADMIN_COOKIE = "rl_admin_session"
APP_COOKIE = "rl_app_session"
# Short admin sessions and 30-day app sessions. Both are HTTP-only, SameSite=Strict.
ADMIN_SESSION_DAYS = 1
APP_SESSION_DAYS = 30
MAX_JSON_BODY = 1_200_000

# Rate limits are deliberately generous enough for normal polling but tight
# enough to stop brute-force and scraping.
API_PER_MINUTE = 240
KEY_STATUS_PER_MINUTE = 90
CHECK_KEY_PER_10MIN_PER_IP = 25
CHECK_KEY_PER_10MIN_PER_KEY = 12
ADMIN_LOGIN_PER_15MIN = 8

COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
ALLOW_PRIVATE_UPSTREAM = os.environ.get("ALLOW_PRIVATE_UPSTREAM", "0") == "1"
NO_STORE = "no-store, max-age=0"


class MemoryLimiter:
    """Thread-safe in-process sliding-window limiter (no DB writes)."""

    def __init__(self):
        self._events = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, name, limit, window_seconds):
        now = time.monotonic()
        with self._lock:
            q = self._events[name]
            while q and q[0] <= now - window_seconds:
                q.popleft()
            if len(q) >= limit:
                return max(1, int(q[0] + window_seconds - now))
            q.append(now)
            return 0


_LIMITER = MemoryLimiter()


class ApiError(Exception):
    def __init__(self, status, message, retry_after=0):
        super().__init__(message)
        self.status = status
        self.message = message
        self.retry_after = int(retry_after or 0)


def _now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _get_cookie(handler, name):
    raw = handler.headers.get("Cookie") or ""
    for part in raw.split(";"):
        k, sep, v = part.strip().partition("=")
        if sep and k == name:
            return v.strip()
    return ""


def _cookie_attrs(max_age, *, http_only=True):
    attrs = ["Path=/", "Max-Age=%d" % int(max_age), "SameSite=Strict" if http_only else "SameSite=Lax"]
    if http_only:
        attrs.append("HttpOnly")
    if COOKIE_SECURE:
        attrs.append("Secure")
    return "; ".join(attrs)


def _set_cookie_header(name, value, max_age, *, http_only=True):
    return "%s=%s; %s" % (name, value, _cookie_attrs(max_age, http_only=http_only))


def _clear_cookie_header(name, *, http_only=True):
    attrs = ["Path=/", "Max-Age=0", "SameSite=Strict" if http_only else "SameSite=Lax"]
    if http_only:
        attrs.append("HttpOnly")
    if COOKIE_SECURE:
        attrs.append("Secure")
    return "%s=; %s" % (name, "; ".join(attrs))


def send_json(handler, status, data, extra_headers=None):
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    handler.send_response(int(status))
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Cache-Control", NO_STORE)
    handler.send_header("X-Content-Type-Options", "nosniff")
    if extra_headers:
        for k, v in extra_headers:
            handler.send_header(k, v)
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    if getattr(handler, "command", "GET") != "HEAD":
        handler.wfile.write(body)


def _read_raw(handler, max_len=MAX_JSON_BODY):
    try:
        length = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        raise ApiError(400, "Invalid Content-Length")
    if length <= 0:
        return b""
    if length > max_len:
        raise ApiError(413, "Request body is too large")
    return handler.rfile.read(length)


def _read_json(handler, max_len=MAX_JSON_BODY):
    _require_json_content_type(handler)
    raw = _read_raw(handler, max_len)
    if not raw:
        return {}
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        raise ApiError(400, "Invalid JSON body")
    if not isinstance(data, dict):
        raise ApiError(400, "JSON object required")
    return data


def _client_ip(handler):
    try:
        return handler.client_address[0] if handler.client_address else ""
    except Exception:
        return ""


def _ua_hash(handler):
    ua = str(handler.headers.get("User-Agent") or "")
    return hashlib.sha256(ua.encode("utf-8")).hexdigest()[:24]


def _check_origin(handler):
    """Reject cross-site writes; allow non-browser clients with no Origin."""
    origin = str(handler.headers.get("Origin") or "").strip()
    fetch_site = str(handler.headers.get("Sec-Fetch-Site") or "").strip().lower()
    if fetch_site == "cross-site":
        raise ApiError(403, "Cross-site request blocked.")
    if not origin or origin == "null":
        return
    try:
        parsed = urlsplit(origin)
        host = (parsed.hostname or "").lower()
        expected = (handler.headers.get("Host") or "").split(":", 1)[0].lower()
        forwarded = str(handler.headers.get("X-Forwarded-Proto") or "").lower()
        scheme = forwarded.split(",")[0].strip() or ("https" if COOKIE_SECURE else "http")
        if parsed.scheme not in ("http", "https") or host != expected or parsed.scheme != scheme:
            raise ApiError(403, "Cross-site request blocked.")
    except ApiError:
        raise
    except Exception:
        raise ApiError(403, "Cross-site request blocked.")


def _rate_limit_memory(name, limit, window_seconds):
    retry = _LIMITER.hit(name, limit, window_seconds)
    if retry:
        raise ApiError(429, "Too many requests. Try again shortly.", retry_after=retry)


def _rate_limit_db(conn, kind, *, limit, window_seconds, ip="", subject=""):
    since = (
        datetime.now(timezone.utc) - timedelta(seconds=window_seconds)
    ).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    count = db.count_security_events(conn, kind, since=since, ip=ip, subject=subject)
    if count >= limit:
        db.record_security_event(conn, kind + "_BLOCKED", ip=ip, subject=subject)
        raise ApiError(429, "Too many attempts. Please wait before trying again.",
                       retry_after=window_seconds)


def _safe_upstream_base(value):
    """Only allow public http(s) upstreams so admin settings cannot be used for SSRF."""
    base = str(value or "").strip().rstrip("/")
    if not base:
        raise ApiError(400, "An API base URL is required.")
    parsed = urlsplit(base)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ApiError(400, "API base URL must be an http(s) URL.")
    if parsed.username or parsed.password:
        raise ApiError(400, "Credentials in the API base URL are not allowed.")
    host = parsed.hostname.lower()
    if not ALLOW_PRIVATE_UPSTREAM:
        if host in ("localhost", "127.0.0.1", "::1") or host.endswith(".localhost"):
            raise ApiError(400, "Private/local upstreams are not allowed.")
        try:
            addr = ipaddress.ip_address(host)
            if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved:
                raise ApiError(400, "Private/local upstreams are not allowed.")
        except ValueError:
            pass
        try:
            for info in socket.getaddrinfo(host, None):
                ip = ipaddress.ip_address(info[4][0])
                if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                    raise ApiError(400, "Upstream resolves to a private address.")
        except socket.gaierror as e:
            raise ApiError(400, "Could not resolve upstream host: %s" % e)
    return base


def _require_json_content_type(handler):
    ctype = str(handler.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
    if ctype and ctype != "application/json":
        raise ApiError(415, "JSON body required.")


def _conn():
    return db.connect()


def _get_secret(conn):
    secret = db.get_setting(conn, "session_secret", "")
    if not secret:
        secret = secrets.token_urlsafe(48)
        db.set_setting(conn, "session_secret", secret)
        conn.commit()
    return secret


def _app_cookie_header(conn, key_row, fp, handler=None):
    """Opaque, server-side session: the cookie never contains the access key."""
    token = db.create_app_session(
        conn,
        key_row,
        fp,
        ua_hash=_ua_hash(handler) if handler else "",
        ip=_client_ip(handler) if handler else "",
    )
    return _set_cookie_header(APP_COOKIE, token, APP_SESSION_DAYS * 86400)


def verify_app_cookie(handler):
    """Return {key, fp} for a valid server-side app session, else None."""
    token = _get_cookie(handler, APP_COOKIE)
    conn = _conn()
    try:
        session = db.get_app_session(conn, token, ua_hash=_ua_hash(handler))
        if not session:
            return None
        key_row = conn.execute("SELECT * FROM keys WHERE id=?", (session["key_id"],)).fetchone()
        if not key_row or key_row["status"] != "active" or db.key_is_expired(key_row):
            db.delete_app_session(conn, token)
            return None
        if key_row["user_id"]:
            owner = conn.execute(
                "SELECT status FROM users WHERE id=?", (key_row["user_id"],)
            ).fetchone()
            if owner and owner["status"] != "active":
                db.delete_app_session(conn, token)
                return None
        device = conn.execute(
            "SELECT 1 FROM devices WHERE key_id=? AND fingerprint=?",
            (key_row["id"], session["fingerprint"]),
        ).fetchone()
        if not device:
            db.delete_app_session(conn, token)
            return None
        db.touch_app_session(conn, token)
        return {"key": key_row["key_value"], "fp": session["fingerprint"]}
    finally:
        conn.close()


# --------------------------------------------------------------- app config
def public_app_config(handler):
    conn = _conn()
    try:
        cfg = db.public_settings(conn)
    finally:
        conn.close()
    send_json(handler, 200, cfg)


def mock_api_enabled():
    """True while the local mock scraper should be used instead of live proxy."""
    conn = _conn()
    try:
        mode = (db.get_setting(conn, "api_mode", "mock") or "mock").strip().lower()
        base = (db.get_setting(conn, "scrap_api_base", "") or "").strip()
        return not (mode == "live" and bool(base))
    finally:
        conn.close()


# --------------------------------------------------------------- login gate
def _device_label(ua):
    ua = str(ua or "")
    low = ua.lower()
    if "android" in low:
        os_name = "Android"
    elif "iphone" in low or "ipad" in low or "ios" in low:
        os_name = "iOS"
    elif "windows" in low:
        os_name = "Windows"
    elif "mac os" in low or "macintosh" in low:
        os_name = "macOS"
    elif "linux" in low:
        os_name = "Linux"
    else:
        os_name = ""
    if "edg/" in low:
        browser = "Edge"
    elif "chrome/" in low and "cri" not in low:
        browser = "Chrome"
    elif "firefox/" in low:
        browser = "Firefox"
    elif "safari/" in low:
        browser = "Safari"
    else:
        browser = ""
    parts = [p for p in (browser, os_name) if p]
    return " on ".join(parts) if parts else "Web device"


def api_check_key_status(handler):
    _check_origin(handler)
    data = _read_json(handler)
    raw_key = data.get("key") or handler.headers.get("x-access-key") or ""
    raw_fp = (
        data.get("deviceFingerprint")
        or data.get("device_fp")
        or handler.headers.get("x-device-fp")
        or ""
    )
    fp = str(raw_fp).strip().upper()
    ua = handler.headers.get("User-Agent", "")
    ip = _client_ip(handler)
    key_guess = db.normalize_key(raw_key)
    conn = _conn()
    try:
        _rate_limit_db(
            conn, "KEY_LOGIN", limit=CHECK_KEY_PER_10MIN_PER_IP,
            window_seconds=600, ip=ip,
        )
        if db.valid_key_format(key_guess):
            _rate_limit_db(
                conn, "KEY_LOGIN_KEY", limit=CHECK_KEY_PER_10MIN_PER_KEY,
                window_seconds=600, subject=key_guess,
            )
        ok, status, payload, key_row, device_row = db.validate_and_bind(
            conn,
            raw_key,
            raw_fp,
            bind=True,
            user_agent=ua,
            ip=ip,
            label=_device_label(ua),
        )
        if ok:
            db.log_usage(
                conn,
                key_row,
                "LOGIN",
                path="/api/check-key-status",
                device_fp=fp,
                ip=ip,
                status=200,
                meta="device=%s" % fp,
            )
            extra = [("Set-Cookie", _app_cookie_header(conn, key_row, fp, handler))]
            payload["valid"] = True
            send_json(handler, 200, payload, extra_headers=extra)
        else:
            db.record_security_event(conn, "KEY_LOGIN", ip=ip, subject=key_guess,
                                     meta=str(payload.get("code") or "failed"))
            db.log_usage(
                conn,
                key_row,
                "AUTH_FAILED",
                path="/api/check-key-status",
                device_fp=fp,
                ip=ip,
                status=status,
                meta=str(payload.get("code") or "login_failed"),
            )
            send_json(handler, status, payload)
    finally:
        conn.close()


def api_key_status(handler):
    """Read-only status check used by the app shell to kick invalid keys fast.

    Unlike /api/check-key-status this never binds devices and never writes
    usage logs, so polling it every few seconds does not inflate request stats.
    """
    _check_origin(handler)
    _rate_limit_memory("key-status:%s" % _client_ip(handler), KEY_STATUS_PER_MINUTE, 60)
    data = _read_json(handler)
    raw_key = data.get("key") or handler.headers.get("x-access-key") or ""
    raw_fp = (
        data.get("deviceFingerprint")
        or data.get("device_fp")
        or handler.headers.get("x-device-fp")
        or ""
    )
    key_value = db.normalize_key(raw_key)
    fp = str(raw_fp or "").strip().upper()
    if not db.valid_key_format(key_value):
        send_json(handler, 200, {"valid": False, "code": "invalid_key", "error": "Invalid access key."})
        return
    if not db.valid_fp(fp):
        send_json(handler, 200, {"valid": False, "code": "invalid_device", "error": "Device fingerprint is missing or invalid."})
        return
    conn = _conn()
    try:
        row = conn.execute("SELECT * FROM keys WHERE key_value=?", (key_value,)).fetchone()
        if not row:
            send_json(handler, 200, {
                "valid": False,
                "code": "invalid_key",
                "reason": "deleted",
                "error": "This access key has been deleted.",
            })
            return
        if row["status"] != "active":
            send_json(handler, 200, {
                "valid": False,
                "code": "deactivated",
                "reason": row["status"],
                "error": "This access key has been deactivated.",
            })
            return
        if db.key_is_expired(row):
            send_json(handler, 200, {
                "valid": False,
                "code": "expired",
                "expires_at": row["expires_at"],
                "error": "This access key has expired.",
            })
            return
        if row["user_id"]:
            owner = conn.execute("SELECT status FROM users WHERE id=?", (row["user_id"],)).fetchone()
            if owner and owner["status"] != "active":
                send_json(handler, 200, {
                    "valid": False,
                    "code": "deactivated",
                    "reason": "user_disabled",
                    "error": "This user account has been disabled.",
                })
                return
        devices = conn.execute(
            "SELECT fingerprint FROM devices WHERE key_id=?", (row["id"],)
        ).fetchall()
        if not any(d["fingerprint"] == fp for d in devices):
            send_json(handler, 200, {
                "valid": False,
                "code": "device_limit",
                "reason": "unbound" if not devices else "other_device",
                "error": "This access key is not active on this device.",
            })
            return
        send_json(handler, 200, {
            "valid": True,
            "label": row["label"] or "",
            "expires_at": row["expires_at"],
            "max_devices": row["max_devices"],
        })
    finally:
        conn.close()


def api_logout_device(handler):
    _check_origin(handler)
    data = _read_json(handler)
    raw_key = data.get("key") or handler.headers.get("x-access-key") or ""
    raw_fp = data.get("device_fp") or data.get("deviceFingerprint") or handler.headers.get("x-device-fp") or ""
    key = db.normalize_key(raw_key)
    fp = str(raw_fp or "").strip().upper()
    ip = _client_ip(handler)
    conn = _conn()
    try:
        key_row = conn.execute("SELECT * FROM keys WHERE key_value=?", (key,)).fetchone()
        if key_row and fp:
            cur = conn.execute(
                "DELETE FROM devices WHERE key_id=? AND fingerprint=?", (key_row["id"], fp)
            )
            db.revoke_app_sessions(conn, key_row["id"], fp)
            db.log_usage(
                conn,
                key_row,
                "LOGOUT",
                path="/api/logout-device",
                device_fp=fp,
                ip=ip,
                status=200,
                meta="unbound=%d" % (cur.rowcount or 0),
            )
        db.delete_app_session(conn, _get_cookie(handler, APP_COOKIE))
        send_json(
            handler,
            200,
            {"ok": True},
            extra_headers=[("Set-Cookie", _clear_cookie_header(APP_COOKIE))],
        )
    finally:
        conn.close()


def api_app_logout(handler):
    _check_origin(handler)
    conn = _conn()
    try:
        db.delete_app_session(conn, _get_cookie(handler, APP_COOKIE))
    finally:
        conn.close()
    send_json(
        handler,
        200,
        {"ok": True},
        extra_headers=[("Set-Cookie", _clear_cookie_header(APP_COOKIE))],
    )


# --------------------------------------------------------------- admin auth
def _create_admin_session(conn, handler=None):
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = _now()
    expires = (
        datetime.now(timezone.utc) + timedelta(days=ADMIN_SESSION_DAYS)
    ).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    ua_hash = _ua_hash(handler) if handler else ""
    ip = _client_ip(handler) if handler else ""
    conn.execute(
        """INSERT INTO admin_sessions(token,created_at,expires_at,ua_hash,ip,last_seen)
           VALUES(?,?,?,?,?,?)""",
        (token_hash, now, expires, ua_hash, ip, now),
    )
    conn.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (now,))
    conn.commit()
    return token


def _admin_cookie_header(token):
    return _set_cookie_header(ADMIN_COOKIE, token, ADMIN_SESSION_DAYS * 86400)


def _is_admin(handler):
    token = _get_cookie(handler, ADMIN_COOKIE)
    if not token:
        return False
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    conn = _conn()
    try:
        row = conn.execute(
            "SELECT ua_hash FROM admin_sessions WHERE token=? AND expires_at > ?",
            (token_hash, _now()),
        ).fetchone()
        if not row:
            return False
        if row["ua_hash"] and not secrets.compare_digest(str(row["ua_hash"]), _ua_hash(handler)):
            return False
        conn.execute("UPDATE admin_sessions SET last_seen=? WHERE token=?", (_now(), token_hash))
        conn.commit()
        return True
    finally:
        conn.close()


def _password_is_default(conn):
    # There is no built-in default password any more; this is kept only so the
    # admin UI's legacy "change password" banner stays hidden.
    return False


def admin_login(handler):
    _check_origin(handler)
    data = _read_json(handler)
    password = str(data.get("password") or "")
    ip = _client_ip(handler)
    conn = _conn()
    try:
        _rate_limit_db(conn, "ADMIN_LOGIN", limit=ADMIN_LOGIN_PER_15MIN,
                       window_seconds=900, ip=ip)
        stored = db.get_setting(conn, "admin_password_hash", "")
        if not password or not db.verify_password(password, stored):
            db.record_security_event(conn, "ADMIN_LOGIN", ip=ip, meta="failed")
            # Constant-ish delay slows guessing without a timing side channel.
            time.sleep(0.35)
            send_json(handler, 401, {"ok": False, "error": "Wrong password."})
            return
        token = _create_admin_session(conn, handler)
        send_json(
            handler,
            200,
            {"ok": True, "default_password": False},
            extra_headers=[("Set-Cookie", _admin_cookie_header(token))],
        )
    finally:
        conn.close()


def admin_logout(handler):
    _check_origin(handler)
    token = _get_cookie(handler, ADMIN_COOKIE)
    conn = _conn()
    try:
        if token:
            token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
            conn.execute("DELETE FROM admin_sessions WHERE token=?", (token_hash,))
            conn.commit()
        send_json(
            handler,
            200,
            {"ok": True},
            extra_headers=[("Set-Cookie", _clear_cookie_header(ADMIN_COOKIE))],
        )
    finally:
        conn.close()


def admin_me(handler):
    conn = _conn()
    try:
        send_json(
            handler,
            200,
            {
                "ok": True,
                "username": "admin",
                "default_password": _password_is_default(conn),
                "brand_name": db.get_setting(conn, "brand_name", "ReelLens"),
            },
        )
    finally:
        conn.close()


def _log_row(row):
    return {
        "id": row["id"],
        "key_id": row["key_id"],
        "key_value": row["key_value"] or "",
        "user_id": row["user_id"],
        "user_name": row["user_name"] if "user_name" in row.keys() else "",
        "action": row["action"],
        "path": row["path"] or "",
        "device_fp": row["device_fp"] or "",
        "ip": row["ip"] or "",
        "status": row["status"],
        "meta": row["meta"] or "",
        "created_at": row["created_at"],
    }


def admin_overview(handler):
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_iso = today_start.isoformat().replace("+00:00", "Z")
    conn = _conn()
    try:
        stats = {
            "users": conn.execute("SELECT COUNT(*) c FROM users").fetchone()["c"],
            "keys": conn.execute("SELECT COUNT(*) c FROM keys").fetchone()["c"],
            "active_keys": conn.execute(
                "SELECT COUNT(*) c FROM keys WHERE status='active'"
            ).fetchone()["c"],
            "devices": conn.execute("SELECT COUNT(*) c FROM devices").fetchone()["c"],
            "requests": conn.execute("SELECT COUNT(*) c FROM usage_logs").fetchone()["c"],
            "requests_today": conn.execute(
                "SELECT COUNT(*) c FROM usage_logs WHERE created_at >= ?", (today_iso,)
            ).fetchone()["c"],
        }
        top_keys = conn.execute(
            """SELECT k.id, k.key_value, k.label, k.status, u.name AS user_name,
                      (SELECT COUNT(*) FROM devices d WHERE d.key_id=k.id) AS devices_count,
                      (SELECT COUNT(*) FROM usage_logs l WHERE l.key_id=k.id) AS requests_count,
                      (SELECT MAX(created_at) FROM usage_logs l WHERE l.key_id=k.id) AS last_request_at
               FROM keys k LEFT JOIN users u ON u.id=k.user_id
               ORDER BY requests_count DESC, k.id DESC LIMIT 6"""
        ).fetchall()
        recent = conn.execute(
            """SELECT l.*, u.name AS user_name FROM usage_logs l
               LEFT JOIN users u ON u.id=l.user_id
               ORDER BY l.id DESC LIMIT 12"""
        ).fetchall()
        send_json(
            handler,
            200,
            {
                "stats": stats,
                "top_keys": [dict(r) for r in top_keys],
                "recent_logs": [_log_row(r) for r in recent],
            },
        )
    finally:
        conn.close()


# ------------------------------------------------------------------- users
def _user_payload(row):
    data = {
        "id": row["id"],
        "name": row["name"],
        "telegram": row["telegram"] or "",
        "email": row["email"] or "",
        "phone": row["phone"] or "",
        "notes": row["notes"] or "",
        "status": row["status"],
        "created_at": row["created_at"],
    }
    if "keys_count" in row.keys():
        data["keys_count"] = row["keys_count"]
    if "devices_count" in row.keys():
        data["devices_count"] = row["devices_count"]
    return data


def admin_users(handler, method, tail, query=None):
    conn = _conn()
    try:
        if method == "GET" and not tail:
            rows = conn.execute(
                """SELECT u.*,
                    (SELECT COUNT(*) FROM keys k WHERE k.user_id=u.id) AS keys_count,
                    (SELECT COUNT(*) FROM devices d JOIN keys k2 ON d.key_id=k2.id
                      WHERE k2.user_id=u.id) AS devices_count
                   FROM users u ORDER BY u.id DESC"""
            ).fetchall()
            send_json(handler, 200, {"users": [_user_payload(r) for r in rows]})
            return

        if method == "POST" and not tail:
            data = _read_json(handler)
            name = str(data.get("name") or "").strip()[:120]
            if not name:
                raise ApiError(400, "User name is required.")
            status = str(data.get("status") or "active")
            if status not in ("active", "disabled"):
                status = "active"
            cur = conn.execute(
                """INSERT INTO users(name,telegram,email,phone,notes,status,created_at)
                   VALUES(?,?,?,?,?,?,?)""",
                (
                    name,
                    db.normalize_telegram(data.get("telegram"))[:255],
                    str(data.get("email") or "").strip()[:180],
                    str(data.get("phone") or "").strip()[:80],
                    str(data.get("notes") or "").strip()[:1000],
                    status,
                    _now(),
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
            send_json(handler, 201, {"ok": True, "user": _user_payload(row)})
            return

        if not tail.isdigit():
            raise ApiError(404, "User not found.")
        user_id = int(tail)
        existing = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not existing:
            raise ApiError(404, "User not found.")

        if method == "PATCH" or method == "PUT":
            data = _read_json(handler)
            name = str(data.get("name", existing["name"]) or "").strip()[:120]
            if not name:
                raise ApiError(400, "User name is required.")
            status = str(data.get("status", existing["status"]) or "active")
            if status not in ("active", "disabled"):
                status = "active"
            conn.execute(
                """UPDATE users SET name=?, telegram=?, email=?, phone=?, notes=?, status=?
                   WHERE id=?""",
                (
                    name,
                    db.normalize_telegram(data.get("telegram", existing["telegram"]))[:255],
                    str(data.get("email", existing["email"]) or "").strip()[:180],
                    str(data.get("phone", existing["phone"]) or "").strip()[:80],
                    str(data.get("notes", existing["notes"]) or "").strip()[:1000],
                    status,
                    user_id,
                ),
            )
            conn.commit()
            row = conn.execute(
                """SELECT u.*,
                    (SELECT COUNT(*) FROM keys k WHERE k.user_id=u.id) AS keys_count,
                    (SELECT COUNT(*) FROM devices d JOIN keys k2 ON d.key_id=k2.id
                      WHERE k2.user_id=u.id) AS devices_count
                   FROM users u WHERE u.id=?""",
                (user_id,),
            ).fetchone()
            send_json(handler, 200, {"ok": True, "user": _user_payload(row)})
            return

        if method == "DELETE":
            key_count = conn.execute(
                "SELECT COUNT(*) c FROM keys WHERE user_id=?", (user_id,)
            ).fetchone()["c"]
            if key_count:
                raise ApiError(
                    409,
                    "This user still owns %d key(s). Move or delete the keys first." % key_count,
                )
            conn.execute("DELETE FROM users WHERE id=?", (user_id,))
            conn.commit()
            send_json(handler, 200, {"ok": True})
            return

        raise ApiError(405, "Method not allowed.")
    finally:
        conn.close()


# -------------------------------------------------------------------- keys
def _key_payload(row):
    data = {
        "id": row["id"],
        "key": row["key_value"],
        "user_id": row["user_id"],
        "label": row["label"] or "",
        "status": row["status"],
        "max_devices": row["max_devices"],
        "expires_at": row["expires_at"],
        "notes": row["notes"] or "",
        "created_at": row["created_at"],
        "expired": db.key_is_expired(row),
    }
    keys = row.keys()
    for field in ("user_name", "user_telegram", "devices_count", "requests_count", "last_request_at"):
        if field in keys:
            data[field] = row[field]
    return data


def _normalize_expires(value):
    s = str(value or "").strip()
    if not s:
        return None
    if len(s) == 10 and s[4] == "-" and s[7] == "-":
        s = s + "T23:59:59Z"
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    except Exception:
        raise ApiError(400, "Expiry date is invalid. Use YYYY-MM-DD or an ISO timestamp.")


def _key_select(conn, key_id=None):
    sql = """SELECT k.*, u.name AS user_name, u.telegram AS user_telegram,
                (SELECT COUNT(*) FROM devices d WHERE d.key_id=k.id) AS devices_count,
                (SELECT COUNT(*) FROM usage_logs l WHERE l.key_id=k.id) AS requests_count,
                (SELECT MAX(created_at) FROM usage_logs l WHERE l.key_id=k.id) AS last_request_at
             FROM keys k LEFT JOIN users u ON u.id=k.user_id"""
    if key_id is not None:
        return conn.execute(sql + " WHERE k.id=?", (key_id,)).fetchone()
    return conn.execute(sql + " ORDER BY k.id DESC").fetchall()


def admin_keys(handler, method, tail, query):
    conn = _conn()
    try:
        if method == "GET" and not tail:
            user_filter = (query.get("user_id") or [""])[0]
            if str(user_filter).isdigit():
                rows = conn.execute(
                    """SELECT k.*, u.name AS user_name, u.telegram AS user_telegram,
                        (SELECT COUNT(*) FROM devices d WHERE d.key_id=k.id) AS devices_count,
                        (SELECT COUNT(*) FROM usage_logs l WHERE l.key_id=k.id) AS requests_count,
                        (SELECT MAX(created_at) FROM usage_logs l WHERE l.key_id=k.id) AS last_request_at
                       FROM keys k LEFT JOIN users u ON u.id=k.user_id
                       WHERE k.user_id=? ORDER BY k.id DESC""",
                    (int(user_filter),),
                ).fetchall()
            else:
                rows = _key_select(conn)
            send_json(handler, 200, {"keys": [_key_payload(r) for r in rows]})
            return

        if method == "POST" and not tail:
            data = _read_json(handler)
            raw_custom = str(data.get("key") or "").strip()
            if raw_custom:
                key_value = db.normalize_key(raw_custom)
                if not db.valid_key_format(key_value):
                    raise ApiError(400, "Custom key must be in XXXX-XXXX-XXXX format.")
                if conn.execute("SELECT 1 FROM keys WHERE key_value=?", (key_value,)).fetchone():
                    raise ApiError(409, "That key already exists.")
            else:
                key_value = db.generate_key(conn)

            user_id = data.get("user_id")
            if user_id in ("", None):
                user_id = None
            else:
                try:
                    user_id = int(user_id)
                except Exception:
                    raise ApiError(400, "Invalid user.")
                if not conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone():
                    raise ApiError(404, "Selected user does not exist.")
            try:
                max_devices = int(data.get("max_devices") or 1)
            except Exception:
                max_devices = 1
            max_devices = max(1, min(100, max_devices))
            expires_at = _normalize_expires(data.get("expires_at"))
            cur = conn.execute(
                """INSERT INTO keys(key_value,user_id,label,status,max_devices,expires_at,notes,created_at)
                   VALUES(?,?,?,?,?,?,?,?)""",
                (
                    key_value,
                    user_id,
                    str(data.get("label") or "").strip()[:120],
                    "active",
                    max_devices,
                    expires_at,
                    str(data.get("notes") or "").strip()[:1000],
                    _now(),
                ),
            )
            conn.commit()
            row = _key_select(conn, cur.lastrowid)
            send_json(handler, 201, {"ok": True, "key": _key_payload(row)})
            return

        if not tail.isdigit():
            raise ApiError(404, "Key not found.")
        key_id = int(tail)
        existing = conn.execute("SELECT * FROM keys WHERE id=?", (key_id,)).fetchone()
        if not existing:
            raise ApiError(404, "Key not found.")

        if method == "PATCH" or method == "PUT":
            data = _read_json(handler)
            user_id = data.get("user_id", existing["user_id"])
            if user_id in ("", None):
                user_id = None
            else:
                try:
                    user_id = int(user_id)
                except Exception:
                    raise ApiError(400, "Invalid user.")
                if not conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone():
                    raise ApiError(404, "Selected user does not exist.")
            status = str(data.get("status", existing["status"]) or "active")
            if status not in ("active", "paused", "revoked"):
                raise ApiError(400, "Key status must be active, paused or revoked.")
            try:
                max_devices = int(data.get("max_devices", existing["max_devices"]) or 1)
            except Exception:
                max_devices = 1
            max_devices = max(1, min(100, max_devices))
            expires_at = _normalize_expires(data.get("expires_at", existing["expires_at"]))
            conn.execute(
                """UPDATE keys SET user_id=?, label=?, status=?, max_devices=?, expires_at=?, notes=?
                   WHERE id=?""",
                (
                    user_id,
                    str(data.get("label", existing["label"]) or "").strip()[:120],
                    status,
                    max_devices,
                    expires_at,
                    str(data.get("notes", existing["notes"]) or "").strip()[:1000],
                    key_id,
                ),
            )
            conn.commit()
            if status != "active" or db.key_is_expired(
                conn.execute("SELECT * FROM keys WHERE id=?", (key_id,)).fetchone()
            ):
                db.revoke_app_sessions(conn, key_id)
            row = _key_select(conn, key_id)
            send_json(handler, 200, {"ok": True, "key": _key_payload(row)})
            return

        if method == "DELETE":
            db.revoke_app_sessions(conn, key_id)
            conn.execute("DELETE FROM keys WHERE id=?", (key_id,))
            conn.commit()
            send_json(handler, 200, {"ok": True})
            return

        raise ApiError(405, "Method not allowed.")
    finally:
        conn.close()


def admin_key_reset_devices(handler, key_id):
    conn = _conn()
    try:
        row = conn.execute("SELECT * FROM keys WHERE id=?", (key_id,)).fetchone()
        if not row:
            raise ApiError(404, "Key not found.")
        cur = conn.execute("DELETE FROM devices WHERE key_id=?", (key_id,))
        db.revoke_app_sessions(conn, key_id)
        db.log_usage(
            conn,
            row,
            "ADMIN_RESET_DEVICES",
            path="/api/admin/keys/%d/reset-devices" % key_id,
            ip=_client_ip(handler),
            status=200,
            meta="removed=%d" % (cur.rowcount or 0),
        )
        send_json(handler, 200, {"ok": True, "removed": cur.rowcount or 0})
    finally:
        conn.close()


# ----------------------------------------------------------------- devices
def admin_devices(handler, method, tail):
    conn = _conn()
    try:
        if method == "GET" and not tail:
            rows = conn.execute(
                """SELECT d.*, k.key_value, k.label AS key_label, u.name AS user_name
                   FROM devices d
                   JOIN keys k ON k.id=d.key_id
                   LEFT JOIN users u ON u.id=k.user_id
                   ORDER BY d.last_seen DESC, d.id DESC"""
            ).fetchall()
            devices = []
            for r in rows:
                devices.append(
                    {
                        "id": r["id"],
                        "key_id": r["key_id"],
                        "key_value": r["key_value"],
                        "key_label": r["key_label"] or "",
                        "user_name": r["user_name"] or "",
                        "fingerprint": r["fingerprint"],
                        "label": r["label"] or "",
                        "user_agent": r["user_agent"] or "",
                        "last_ip": r["last_ip"] or "",
                        "first_seen": r["first_seen"],
                        "last_seen": r["last_seen"],
                    }
                )
            send_json(handler, 200, {"devices": devices})
            return

        if method == "DELETE" and tail.isdigit():
            device_id = int(tail)
            existing = conn.execute("SELECT * FROM devices WHERE id=?", (device_id,)).fetchone()
            if not existing:
                raise ApiError(404, "Device not found.")
            db.revoke_app_sessions(conn, existing["key_id"], existing["fingerprint"])
            conn.execute("DELETE FROM devices WHERE id=?", (device_id,))
            conn.commit()
            send_json(handler, 200, {"ok": True})
            return

        raise ApiError(404, "Device not found.")
    finally:
        conn.close()


# -------------------------------------------------------------------- logs
def admin_logs(handler, query):
    limit = 100
    try:
        limit = max(1, min(300, int((query.get("limit") or ["100"])[0])))
    except Exception:
        limit = 100
    where = []
    params = []
    key_id = (query.get("key_id") or [""])[0]
    if str(key_id).isdigit():
        where.append("l.key_id=?")
        params.append(int(key_id))
    action = (query.get("action") or [""])[0].strip()
    if action:
        where.append("l.action=?")
        params.append(action)
    clause = (" WHERE " + " AND ".join(where)) if where else ""
    conn = _conn()
    try:
        total = conn.execute(
            "SELECT COUNT(*) c FROM usage_logs l" + clause, tuple(params)
        ).fetchone()["c"]
        rows = conn.execute(
            """SELECT l.*, u.name AS user_name FROM usage_logs l
               LEFT JOIN users u ON u.id=l.user_id"""
            + clause
            + " ORDER BY l.id DESC LIMIT ?",
            tuple(params + [limit]),
        ).fetchall()
        send_json(handler, 200, {"logs": [_log_row(r) for r in rows], "total": total, "limit": limit})
    finally:
        conn.close()


# ---------------------------------------------------------------- settings
def _mask_secret(secret):
    secret = str(secret or "")
    if not secret:
        return ""
    if len(secret) <= 6:
        return "•" * len(secret)
    return "•" * 6 + secret[-4:]


def admin_get_settings(handler):
    conn = _conn()
    try:
        settings = {
            "brand_name": db.get_setting(conn, "brand_name", "ReelLens"),
            "brand_tagline": db.get_setting(conn, "brand_tagline", ""),
            "telegram_support": db.normalize_telegram(db.get_setting(conn, "telegram_support", "")),
            "logo_url": db.get_setting(conn, "logo_url", "/brand-logo.svg"),
            "api_mode": db.get_setting(conn, "api_mode", "mock"),
            "scrap_api_base": db.get_setting(conn, "scrap_api_base", ""),
            "scrap_api_key_set": bool(db.get_setting(conn, "scrap_api_key", "")),
            "scrap_api_key_hint": _mask_secret(db.get_setting(conn, "scrap_api_key", "")),
            "scrap_device_fp": db.get_setting(conn, "scrap_device_fp", "DX-DEMO0000"),
            "default_password": _password_is_default(conn),
        }
        send_json(handler, 200, settings)
    finally:
        conn.close()


def admin_put_settings(handler):
    data = _read_json(handler)
    conn = _conn()
    try:
        if "brand_name" in data:
            name = str(data.get("brand_name") or "").strip()[:60] or "ReelLens"
            db.set_setting(conn, "brand_name", name)
        if "brand_tagline" in data:
            db.set_setting(conn, "brand_tagline", str(data.get("brand_tagline") or "").strip()[:140])
        if "telegram_support" in data:
            db.set_setting(
                conn, "telegram_support", db.normalize_telegram(data.get("telegram_support"))[:300]
            )
        if "logo_url" in data:
            logo = str(data.get("logo_url") or "").strip()
            if len(logo) > 400_000:
                raise ApiError(413, "Logo image is too large (max ~300 KB).")
            if logo and not (
                logo.startswith("http://")
                or logo.startswith("https://")
                or logo.startswith("/")
                or logo.startswith("data:image/")
            ):
                raise ApiError(400, "Logo URL must be an http(s) URL, /path or uploaded image.")
            db.set_setting(conn, "logo_url", logo or "/brand-logo.svg")
        if "api_mode" in data:
            mode = str(data.get("api_mode") or "mock").strip().lower()
            if mode not in ("mock", "live"):
                raise ApiError(400, "API mode must be mock or live.")
            db.set_setting(conn, "api_mode", mode)
        if "scrap_api_base" in data:
            raw_base = str(data.get("scrap_api_base") or "").strip().rstrip("/")
            if len(raw_base) > 500:
                raise ApiError(400, "API base URL is too long.")
            base = _safe_upstream_base(raw_base) if raw_base else ""
            db.set_setting(conn, "scrap_api_base", base)
        if data.get("clear_scrap_api_key"):
            db.set_setting(conn, "scrap_api_key", "")
        elif "scrap_api_key" in data and str(data.get("scrap_api_key") or "").strip():
            db.set_setting(conn, "scrap_api_key", str(data.get("scrap_api_key")).strip())
        if "scrap_device_fp" in data:
            fp = str(data.get("scrap_device_fp") or "").strip().upper()
            if fp and not db.valid_fp(fp):
                raise ApiError(400, "Device fingerprint must look like DX-XXXXXXXX.")
            db.set_setting(conn, "scrap_device_fp", fp)
        conn.commit()
        admin_get_settings(handler)
    finally:
        conn.close()


def admin_api_test(handler):
    data = _read_json(handler)
    conn = _conn()
    try:
        base = str(
            data.get("scrap_api_base")
            or db.get_setting(conn, "scrap_api_base", "")
            or ""
        ).strip().rstrip("/")
    finally:
        conn.close()
    if not base:
        raise ApiError(400, "Enter and save an API base URL first.")
    base = _safe_upstream_base(base)
    started = time.time()
    req = urllib.request.Request(base, method="GET", headers={"User-Agent": "ReelLens-Admin/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read(600)
            send_json(
                handler,
                200,
                {
                    "ok": True,
                    "reachable": True,
                    "status": resp.status,
                    "content_type": resp.headers.get("Content-Type", ""),
                    "preview": raw.decode("utf-8", "replace")[:400],
                    "ms": int((time.time() - started) * 1000),
                },
            )
    except urllib.error.HTTPError as e:
        raw = e.read(600)
        send_json(
            handler,
            200,
            {
                "ok": True,
                "reachable": True,
                "status": e.code,
                "content_type": e.headers.get("Content-Type", "") if e.headers else "",
                "preview": raw.decode("utf-8", "replace")[:400],
                "ms": int((time.time() - started) * 1000),
            },
        )
    except Exception as e:
        send_json(
            handler,
            200,
            {
                "ok": False,
                "reachable": False,
                "error": str(e)[:300],
                "ms": int((time.time() - started) * 1000),
            },
        )


def admin_change_password(handler):
    data = _read_json(handler)
    current = str(data.get("current_password") or "")
    new = str(data.get("new_password") or "")
    if len(new) < 8:
        raise ApiError(400, "New password must be at least 8 characters.")
    conn = _conn()
    try:
        stored = db.get_setting(conn, "admin_password_hash", "")
        if not db.verify_password(current, stored):
            raise ApiError(403, "Current password is wrong.")
        db.set_setting(conn, "admin_password_hash", db.hash_password(new))
        conn.execute("DELETE FROM admin_sessions")
        conn.execute("DELETE FROM app_sessions")
        conn.commit()
        token = _create_admin_session(conn, handler)
        send_json(
            handler,
            200,
            {"ok": True},
            extra_headers=[("Set-Cookie", _admin_cookie_header(token))],
        )
    finally:
        conn.close()


# ---------------------------------------------------------------- scraper
def _upstream_scraper_url(base):
    base = str(base or "").strip().rstrip("/")
    if base.endswith("/instagram-scraper"):
        return base
    if base.endswith("/api"):
        return base + "/instagram-scraper"
    return base + "/api/instagram-scraper"


def api_instagram_scraper(handler):
    raw_body = _read_raw(handler, 2_000_000)
    try:
        payload = json.loads(raw_body.decode("utf-8") or "{}")
    except Exception:
        raise ApiError(400, "Invalid JSON body")
    raw_key = handler.headers.get("x-access-key") or payload.get("key") or ""
    fp = handler.headers.get("x-device-fp") or payload.get("device_fp") or ""
    ip = _client_ip(handler)
    conn = _conn()
    try:
        ok, status, resp_payload, key_row, _device = db.validate_and_bind(
            conn, raw_key, fp, bind=False, ip=ip
        )
        if not ok:
            db.log_usage(
                conn,
                key_row,
                "SCRAPER_DENIED",
                path="/api/instagram-scraper",
                device_fp=str(fp or "").upper(),
                ip=ip,
                status=status,
                meta=str(resp_payload.get("code") or ""),
            )
            send_json(handler, status, resp_payload)
            return
        mode = (db.get_setting(conn, "api_mode", "mock") or "mock").strip().lower()
        base = (db.get_setting(conn, "scrap_api_base", "") or "").strip()
        if mode == "live" and base:
            base = _safe_upstream_base(base)
        stored_key = (db.get_setting(conn, "scrap_api_key", "") or "").strip()
        stored_fp = (db.get_setting(conn, "scrap_device_fp", "") or "").strip()
        action = "SCRAPER"
        meta = "discover" if payload.get("discover") else str(payload.get("username") or "")[:80]
        if mode != "live" or not base:
            db.log_usage(
                conn,
                key_row,
                "SCRAPER",
                path="/api/instagram-scraper",
                device_fp=str(fp or "").upper(),
                ip=ip,
                status=503,
                meta="api_not_configured",
            )
            send_json(
                handler,
                503,
                {"error": "Scraper API is not configured. Set it in Admin → API & Settings."},
            )
            return

        url = _upstream_scraper_url(base)
        req = urllib.request.Request(url, data=raw_body, method="POST")
        req.add_header("Content-Type", "application/json")
        for h in ("apikey", "x-trace-id", "Authorization"):
            v = handler.headers.get(h)
            if v:
                req.add_header(h, v)
        upstream_key = stored_key or key_row["key_value"]
        if upstream_key:
            req.add_header("x-access-key", upstream_key)
            if not handler.headers.get("Authorization"):
                req.add_header("Authorization", "Bearer " + upstream_key)
        if stored_fp or fp:
            req.add_header("x-device-fp", stored_fp or str(fp).upper())
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = resp.read()
                status_code = resp.status
                ctype = resp.headers.get("Content-Type", "application/json")
                passthrough = []
                for h in ("x-cache", "x-cache-age", "x-duration-ms", "x-trace-id"):
                    v = resp.headers.get(h)
                    if v:
                        passthrough.append((h, v))
                db.log_usage(
                    conn, key_row, action, path="/api/instagram-scraper",
                    device_fp=str(fp or "").upper(), ip=ip, status=status_code, meta=meta,
                )
                handler.send_response(status_code)
                handler.send_header("Content-Type", ctype)
                handler.send_header("Cache-Control", NO_STORE)
                for k, v in passthrough:
                    handler.send_header(k, v)
                handler.send_header("Content-Length", str(len(body)))
                handler.end_headers()
                handler.wfile.write(body)
        except urllib.error.HTTPError as e:
            body = e.read()
            db.log_usage(
                conn, key_row, action, path="/api/instagram-scraper",
                device_fp=str(fp or "").upper(), ip=ip, status=e.code, meta=meta,
            )
            handler.send_response(e.code)
            handler.send_header("Content-Type", e.headers.get("Content-Type", "application/json"))
            handler.send_header("Cache-Control", NO_STORE)
            handler.send_header("Content-Length", str(len(body)))
            handler.end_headers()
            handler.wfile.write(body)
        except Exception as e:
            db.log_usage(
                conn, key_row, action, path="/api/instagram-scraper",
                device_fp=str(fp or "").upper(), ip=ip, status=502, meta=str(e)[:200],
            )
            send_json(handler, 502, {"error": "Scraper API request failed: %s" % str(e)[:200]})
    finally:
        conn.close()


# --------------------------------------------------------------- dispatcher
def _dispatch(handler):
    method = handler.command
    parsed = urlsplit(handler.path)
    path = parsed.path.rstrip("/") or "/"
    query = parse_qs(parsed.query)

    if path == "/api/app-config" and method == "GET":
        public_app_config(handler)
        return True
    if path == "/api/check-key-status" and method == "POST":
        api_check_key_status(handler)
        return True
    if path == "/api/key-status" and method == "POST":
        api_key_status(handler)
        return True
    if path == "/api/logout-device" and method == "POST":
        api_logout_device(handler)
        return True
    if path == "/api/app-logout" and method == "POST":
        api_app_logout(handler)
        return True
    if path == "/api/instagram-scraper" and method == "POST":
        api_instagram_scraper(handler)
        return True

    if path.startswith("/api/admin"):
        if path == "/api/admin/login" and method == "POST":
            admin_login(handler)
            return True
        if path == "/api/admin/logout" and method == "POST":
            admin_logout(handler)
            return True
        if not _is_admin(handler):
            send_json(handler, 401, {"ok": False, "error": "Admin login required."})
            return True
        if path == "/api/admin/me" and method == "GET":
            admin_me(handler)
            return True
        if path == "/api/admin/overview" and method == "GET":
            admin_overview(handler)
            return True

        for prefix, api_func in (("/api/admin/users", admin_users), ("/api/admin/keys", admin_keys)):
            if path == prefix or path.startswith(prefix + "/"):
                tail = path[len(prefix):].lstrip("/")
                api_func(handler, method, tail, query)
                return True

        if path == "/api/admin/devices" or path.startswith("/api/admin/devices/"):
            tail = path[len("/api/admin/devices"):].lstrip("/")
            admin_devices(handler, method, tail)
            return True
        if path == "/api/admin/logs" and method == "GET":
            admin_logs(handler, query)
            return True
        if path == "/api/admin/settings" and method == "GET":
            admin_get_settings(handler)
            return True
        if path == "/api/admin/settings" and method in ("PUT", "PATCH"):
            admin_put_settings(handler)
            return True
        if path == "/api/admin/api-test" and method == "POST":
            admin_api_test(handler)
            return True
        if path == "/api/admin/password" and method == "POST":
            admin_change_password(handler)
            return True
        send_json(handler, 404, {"ok": False, "error": "Unknown admin endpoint."})
        return True
    return False


def handle(handler):
    """Handle /api/* requests. Returns True if this module wrote the response."""
    parsed = urlsplit(handler.path)
    path = parsed.path
    if not path.startswith("/api/"):
        return False
    try:
        _check_origin(handler)
        _rate_limit_memory("api:%s" % _client_ip(handler), API_PER_MINUTE, 60)
        if path == "/api/telegram":
            # Never send key/device/IP alerts to the old operator.
            handler.send_response(204)
            handler.send_header("Cache-Control", NO_STORE)
            handler.end_headers()
            return True
        # Special sub-route: /api/admin/keys/<id>/reset-devices
        parts = [p for p in path.split("/") if p]
        if (
            len(parts) == 5
            and parts[:3] == ["api", "admin", "keys"]
            and parts[3].isdigit()
            and parts[4] == "reset-devices"
            and handler.command == "POST"
        ):
            if not _is_admin(handler):
                send_json(handler, 401, {"ok": False, "error": "Admin login required."})
                return True
            admin_key_reset_devices(handler, int(parts[3]))
            return True
        return _dispatch(handler)
    except ApiError as e:
        extra = [("Retry-After", str(e.retry_after))] if e.retry_after else None
        send_json(handler, e.status, {"ok": False, "error": e.message}, extra_headers=extra)
        return True
    except Exception as e:  # noqa: BLE001 - keep API errors as JSON
        print("[app-api] error:", repr(e))
        try:
            send_json(handler, 500, {"ok": False, "error": "Internal server error."})
        except Exception:
            pass
        return True
