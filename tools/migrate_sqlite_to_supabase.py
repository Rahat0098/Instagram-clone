#!/usr/bin/env python3
"""ReelLens Gateway — Phase 5 one-time READ-ONLY SQLite -> PostgreSQL exporter.

Reads tools/app.db in read-only mode and produces:
  1. A pre-migration report (counts, relationships, checksums, secret disposition).
  2. Deterministic, idempotent SQL (ON CONFLICT DO NOTHING) for psql.

Safety rules:
  * NEVER modifies tools/app.db (sqlite3 URI mode=ro).
  * NEVER prints or writes plaintext license keys, admin password hashes,
    session tokens, or upstream scraper secrets.
  * Skips admin_sessions, app_sessions (tokens cannot be safely carried over),
    admin_password_hash, session_secret and all scraper credentials.
  * Hashes every license key with SHA-256 and stores only a 4-char hint.
  * Preserves integer IDs (keys/devices/logs/events) and timestamps.
  * Maps integer SQLite user IDs to deterministic UUIDs so all FKs stay valid.
  * Dry-run by default; --emit-sql writes an SQL file only when asked.
  * Final production import requires explicit operator approval.
"""
import argparse
import hashlib
import json
import os
import re
import sqlite3
import sys
import uuid
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB = os.path.abspath(os.environ.get("APP_DB_PATH") or os.path.join(HERE, "app.db"))
UUID_NAMESPACE = uuid.UUID("7f3b1c2a-9d4e-5f60-8a71-b2c3d4e5f607")

EXPECTED_TABLES = (
    "users", "keys", "devices", "usage_logs", "settings",
    "admin_sessions", "app_sessions", "security_events",
)

PUBLIC_SETTINGS = {
    "brand_name", "brand_tagline", "telegram_support", "logo_url", "api_mode",
}

SKIP_SETTINGS = {
    "admin_password_hash", "session_secret",
    "scrap_api_key", "scrap_api_base", "scrap_device_fp", "scrap_api_mode",
}

KEY_RE = re.compile(r"^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$")
FP_RE = re.compile(r"^DX-[A-Z0-9]{8}$")
LEGACY_FP_RE = re.compile(r"^(DX-)?[A-Z0-9]{8}$")


def normalize_key(raw):
    digits = re.sub(r"[^A-Za-z0-9]", "", str(raw or "")).upper()
    if len(digits) != 12:
        return None
    return f"{digits[:4]}-{digits[4:8]}-{digits[8:12]}"


def key_hash(norm_key):
    return hashlib.sha256(norm_key.encode("utf-8")).hexdigest()


def key_hint(norm_key):
    return norm_key[-4:]


def user_uuid(sqlite_id):
    return str(uuid.uuid5(UUID_NAMESPACE, f"reellens-user:{int(sqlite_id)}"))


def iso_utc(raw):
    s = str(raw or "").strip()
    if not s:
        return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    try:
        s = s.replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    except ValueError:
        return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def nullable_iso(raw):
    s = str(raw or "").strip()
    if not s:
        return None
    return iso_utc(s)


def inet_or_null(raw):
    s = str(raw or "").strip()
    if not s:
        return None
    # Postgres inet rejects hostnames / empty strings; drop anything invalid.
    if re.match(r"^[0-9]{1,3}(?:\.[0-9]{1,3}){3}$", s):
        octets = [int(p) for p in s.split(".")]
        if all(0 <= o <= 255 for o in octets):
            return s
    if re.match(r"^[0-9a-fA-F:.]{2,45}$", s):
        return s
    return None


def redact_text(raw, max_len=500):
    # Scrub anything shaped like a 12-char license key from free-text columns.
    s = re.sub(r"\b[A-Za-z0-9]{4}[^A-Za-z0-9]{1,4}[A-Za-z0-9]{4}[^A-Za-z0-9]{1,4}[A-Za-z0-9]{4}\b",
               "[REDACTED_KEY]", str(raw or ""))
    return s[:max_len]


def canonical_digest(obj):
    blob = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    return hashlib.sha256(blob).hexdigest()


def sql_str(value):
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''").replace("\\", "\\\\") + "'"


def sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(value)
    return sql_str(value)


def safe_fp(raw):
    fp = str(raw or "").strip().upper()
    if not fp:
        return "DX-UNKNOWN0"
    if FP_RE.match(fp):
        return fp
    if LEGACY_FP_RE.match(fp):
        return "DX-" + fp.replace("DX-", "").zfill(8)[-8:]
    return "DX-UNKNOWN0"


def main():
    ap = argparse.ArgumentParser(description="Read-only SQLite -> Supabase Postgres exporter")
    ap.add_argument("--db", default=DEFAULT_DB, help="Path to source SQLite DB (default: tools/app.db)")
    ap.add_argument("--emit-sql", metavar="FILE", help="Write idempotent INSERT SQL to FILE")
    ap.add_argument("--report-json", metavar="FILE", help="Write redacted pre-migration JSON report")
    ap.add_argument("--dry-run", action="store_true", default=True,
                    help="Default mode: no SQL emitted unless --emit-sql is passed")
    args = ap.parse_args()

    db_path = os.path.abspath(args.db)
    if not os.path.isfile(db_path):
        print(f"ERROR: source database not found: {db_path}", file=sys.stderr)
        return 2

    uri = "file:" + db_path.replace("?", "%3F").replace("#", "%23") + "?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        tables = {r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        missing = [t for t in EXPECTED_TABLES if t not in tables]
        if missing:
            print("ERROR: unexpected SQLite schema, missing tables: " + ", ".join(missing), file=sys.stderr)
            return 3

        src_counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in EXPECTED_TABLES}
        db_sha256 = hashlib.sha256(open(db_path, "rb").read()).hexdigest()

        warnings = []
        skipped = {
            "admin_sessions": src_counts["admin_sessions"],
            "app_sessions": src_counts["app_sessions"],
            "admin_password_hash": 1 if any(r["key"] == "admin_password_hash"
                                            for r in conn.execute("SELECT key FROM settings")) else 0,
            "session_secret": 1 if any(r["key"] == "session_secret"
                                       for r in conn.execute("SELECT key FROM settings")) else 0,
            "scraper_credentials": sum(1 for r in conn.execute("SELECT key FROM settings")
                                       if r["key"] in ("scrap_api_key", "scrap_api_base", "scrap_device_fp")),
        }

        # ---------------------------------------------------------- profiles
        profiles = {}
        for r in conn.execute("SELECT * FROM users ORDER BY id"):
            uid = user_uuid(r["id"])
            name = str(r["name"] or "").strip()[:120] or f"Imported user {r['id']}"
            status = "disabled" if r["status"] == "disabled" else "active"
            profiles[int(r["id"])] = {
                "id": uid,
                "name": name,
                "telegram": str(r["telegram"] or "")[:255],
                "email": str(r["email"] or "")[:180],
                "phone": str(r["phone"] or "")[:80],
                "notes": str(r["notes"] or "")[:1000],
                "status": status,
                "created_at": iso_utc(r["created_at"]),
            }

        # -------------------------------------------------------- access_keys
        keys = {}
        key_hash_to_id = {}
        dup_keys = 0
        bad_keys = 0
        for r in conn.execute("SELECT * FROM keys ORDER BY id"):
            norm = normalize_key(r["key_value"])
            if not norm or not KEY_RE.match(norm):
                bad_keys += 1
                warnings.append(f"key id={r['id']} skipped: invalid format (value redacted)")
                continue
            kh = key_hash(norm)
            if kh in key_hash_to_id:
                dup_keys += 1
                warnings.append(f"key id={r['id']} duplicate hash of key id={key_hash_to_id[kh]}; skipped")
                continue
            key_hash_to_id[kh] = int(r["id"])
            status = r["status"] if r["status"] in ("active", "paused", "revoked") else "active"
            user_id = profiles.get(int(r["user_id"]))["id"] if r["user_id"] and int(r["user_id"]) in profiles else None
            keys[int(r["id"])] = {
                "id": int(r["id"]),
                "key_hash": kh,
                "key_hint": key_hint(norm),
                "user_id": user_id,
                "label": str(r["label"] or "")[:120],
                "status": status,
                "max_devices": max(1, min(100, int(r["max_devices"] or 1))),
                "expires_at": nullable_iso(r["expires_at"]),
                "notes": str(r["notes"] or "")[:1000],
                "created_at": iso_utc(r["created_at"]),
            }

        # ----------------------------------------------------------- devices
        devices = {}
        seen_device_pairs = set()
        dup_devices = 0
        bad_devices = 0
        for r in conn.execute("SELECT * FROM devices ORDER BY id"):
            key_id = int(r["key_id"] or 0)
            if key_id not in keys:
                bad_devices += 1
                warnings.append(f"device id={r['id']} skipped: key_id={key_id} not migrated")
                continue
            fp = safe_fp(r["fingerprint"])
            pair = (key_id, fp)
            if pair in seen_device_pairs:
                dup_devices += 1
                continue
            seen_device_pairs.add(pair)
            first_seen = iso_utc(r["first_seen"])
            last_seen = iso_utc(r["last_seen"])
            if last_seen < first_seen:
                last_seen = first_seen
            devices[int(r["id"])] = {
                "id": int(r["id"]),
                "key_id": key_id,
                "fingerprint": fp,
                "label": str(r["label"] or "")[:120],
                "user_agent": redact_text(r["user_agent"], 500),
                "last_ip": inet_or_null(r["last_ip"]),
                "first_seen": first_seen,
                "last_seen": last_seen,
            }

        # -------------------------------------------------------- usage_logs
        usage_logs = []
        for r in conn.execute("SELECT * FROM usage_logs ORDER BY id"):
            key_id = int(r["key_id"]) if r["key_id"] and str(r["key_id"]).isdigit() else None
            key_row = keys.get(key_id)
            user_ref = profiles.get(int(r["user_id"]))["id"] if r["user_id"] and str(r["user_id"]).isdigit() and int(r["user_id"]) in profiles else None
            raw_key = normalize_key(r["key_value"])
            hint = key_row["key_hint"] if key_row else (key_hint(raw_key) if raw_key else "")
            action = str(r["action"] or "UNKNOWN").strip()[:60] or "UNKNOWN"
            usage_logs.append({
                "id": int(r["id"]),
                "key_id": key_row["id"] if key_row else None,
                "key_hint": hint,
                "user_id": user_ref or (key_row["user_id"] if key_row else None),
                "action": action,
                "path": redact_text(r["path"], 500),
                "device_fp": redact_text(r["device_fp"], 60),
                "ip": inet_or_null(r["ip"]),
                "status": max(0, min(599, int(r["status"] or 200))),
                "meta": redact_text(r["meta"], 500),
                "created_at": iso_utc(r["created_at"]),
            })

        # ------------------------------------------------------ security_events
        security_events = []
        for r in conn.execute("SELECT * FROM security_events ORDER BY id"):
            kind = str(r["kind"] or "EVENT").strip()[:60] or "EVENT"
            security_events.append({
                "id": int(r["id"]),
                "kind": kind,
                "ip": inet_or_null(r["ip"]),
                "subject": redact_text(r["subject"], 200),
                "meta": redact_text(r["meta"], 500),
                "created_at": iso_utc(r["created_at"]),
            })

        # ----------------------------------------------------------- settings
        settings = []
        for r in conn.execute("SELECT key, value FROM settings ORDER BY key"):
            if r["key"] in PUBLIC_SETTINGS:
                settings.append({"key": r["key"], "value": redact_text(r["value"], 500)})

        # --------------------------------------------------- relationship checks
        key_ids = set(keys)
        device_key_ids = {d["key_id"] for d in devices.values()}
        log_key_ids = {l["key_id"] for l in usage_logs if l["key_id"] is not None}
        orphan_devices = len(device_key_ids - key_ids)
        orphan_logs = len(log_key_ids - key_ids)
        unique_user_uuids = len({p["id"] for p in profiles.values()})

        export = {
            "schema_version": "reellens-phase5-1",
            "source_sha256": db_sha256,
            "profiles": list(profiles.values()),
            "access_keys": list(keys.values()),
            "devices": list(devices.values()),
            "usage_logs": usage_logs,
            "security_events": security_events,
            "app_settings": settings,
        }
        checksums = {
            name: canonical_digest(export[name])
            for name in ("profiles", "access_keys", "devices", "usage_logs", "security_events", "app_settings")
        }

        report = {
            "generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
            "source_db": db_path,
            "source_db_sha256": db_sha256,
            "mode": "read_only_dry_run",
            "sqlite_counts": src_counts,
            "export_counts": {
                "profiles": len(profiles),
                "access_keys": len(keys),
                "devices": len(devices),
                "usage_logs": len(usage_logs),
                "security_events": len(security_events),
                "app_settings": len(settings),
            },
            "skipped": skipped,
            "deduplication": {
                "duplicate_keys": dup_keys,
                "invalid_keys": bad_keys,
                "duplicate_devices": dup_devices,
                "invalid_devices": bad_devices,
            },
            "relationships": {
                "unique_profile_uuids": unique_user_uuids,
                "orphan_device_key_refs": orphan_devices,
                "orphan_usage_log_key_refs": orphan_logs,
                "ok": orphan_devices == 0 and orphan_logs == 0 and unique_user_uuids == len(profiles),
            },
            "checksums_sha256": checksums,
            "warnings": warnings[:50],
            "never_imported": [
                "admin_sessions (shared password sessions; replaced by Supabase Auth)",
                "app_sessions (legacy plaintext tokens; customers log in again after cutover)",
                "admin_password_hash, session_secret (local-only secrets)",
                "scrap_api_key, scrap_api_base, scrap_device_fp (move to Supabase Edge Secrets)",
                "plaintext license keys (only SHA-256 hash + 4-char hint exported)",
            ],
            "rollback": (
                "Import into a dedicated disposable Supabase project first. To roll back, "
                "delete that project or connect with psql and run: "
                "TRUNCATE public.app_sessions, public.devices, public.usage_logs, "
                "public.security_events, public.access_keys, public.profiles, public.app_settings CASCADE; "
                "Local tools/app.db is untouched (read-only export), so the existing Python backend keeps working."
            ),
        }

        print("=== ReelLens Phase 5 pre-migration report (READ-ONLY / NO CHANGES MADE) ===")
        print(f"Source DB: {db_path}")
        print(f"Source SHA-256: {db_sha256}")
        print("SQLite counts:", json.dumps(src_counts))
        print("Export counts:", json.dumps(report["export_counts"]))
        print("Skipped:", json.dumps(skipped))
        print("Dedupe:", json.dumps(report["deduplication"]))
        print("Relationships OK:", report["relationships"]["ok"])
        print("Checksums:", json.dumps(checksums, indent=2))
        if warnings:
            print("Warnings (first 50):")
            for w in warnings[:50]:
                print("  - " + w)
        print("NOTICE: No plaintext license keys, tokens or secrets are printed or exported.")

        if args.report_json:
            with open(args.report_json, "w", encoding="utf-8") as fh:
                json.dump(report, fh, indent=2)
            print("Report written:", args.report_json)

        if args.emit_sql:
            # Idempotent SQL; caller must set ON_ERROR_STOP=1 inside a transaction.
            with open(args.emit_sql, "w", encoding="utf-8") as fh:
                fh.write("-- ReelLens Phase 5 idempotent import (generated read-only from SQLite)\n")
                fh.write("-- Review first. Run ONLY after explicit operator approval:\n")
                fh.write("--   psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -1 -f <file>\n")
                fh.write("-- No plaintext license keys or secrets are present in this file.\n")
                fh.write("-- Source SHA-256: " + db_sha256 + "\n\n")
                fh.write("BEGIN;\n")
                for table, rows, cols in (
                    ("profiles", list(profiles.values()),
                     ("id", "name", "telegram", "email", "phone", "notes", "status", "created_at")),
                    ("access_keys", list(keys.values()),
                     ("id", "key_hash", "key_hint", "user_id", "label", "status", "max_devices",
                      "expires_at", "notes", "created_at")),
                    ("devices", list(devices.values()),
                     ("id", "key_id", "fingerprint", "label", "user_agent", "last_ip", "first_seen", "last_seen")),
                    ("usage_logs", usage_logs,
                     ("id", "key_id", "key_hint", "user_id", "action", "path", "device_fp",
                      "ip", "status", "meta", "created_at")),
                    ("security_events", security_events,
                     ("id", "kind", "ip", "subject", "meta", "created_at")),
                    ("app_settings", settings, ("key", "value")),
                ):
                    conflict = "id" if table != "app_settings" else "key"
                    for row in rows:
                        vals = ", ".join(sql_literal(row[c]) for c in cols)
                        fh.write(
                            f"INSERT INTO public.{table} ({', '.join(cols)}) VALUES ({vals}) "
                            f"ON CONFLICT ({conflict}) DO NOTHING;\n"
                        )
                fh.write("SELECT setval(pg_get_serial_sequence('public.access_keys','id'), "
                         "coalesce((select max(id) from public.access_keys), 1), true);\n")
                fh.write("SELECT setval(pg_get_serial_sequence('public.devices','id'), "
                         "coalesce((select max(id) from public.devices), 1), true);\n")
                fh.write("SELECT setval(pg_get_serial_sequence('public.usage_logs','id'), "
                         "coalesce((select max(id) from public.usage_logs), 1), true);\n")
                fh.write("SELECT setval(pg_get_serial_sequence('public.security_events','id'), "
                         "coalesce((select max(id) from public.security_events), 1), true);\n")
                fh.write("COMMIT;\n")
            print("SQL written:", args.emit_sql)
        else:
            print("Dry run only: pass --emit-sql <file> to generate the import SQL.")

        print("Rollback:", report["rollback"])
        return 0 if report["relationships"]["ok"] else 4
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
