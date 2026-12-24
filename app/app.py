import csv
import io
import math
import os
import re
import secrets
import time
import zipfile
from datetime import date, datetime, timedelta
from functools import wraps

import pymysql
from flask import Flask, Response, g, jsonify, render_template, request, session
from pymysql.cursors import DictCursor
from werkzeug.security import check_password_hash, generate_password_hash

DB_CONFIG = {
    "host": os.environ.get("DB_HOST", "db"),
    "port": int(os.environ.get("DB_PORT", "3306")),
    "user": os.environ.get("DB_USER", "falconry"),
    "password": os.environ.get("DB_PASSWORD", "falconry"),
    "database": os.environ.get("DB_NAME", "falconry"),
    "charset": "utf8mb4",
    "cursorclass": DictCursor,
    "autocommit": False,
    "connect_timeout": 5,
}

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "local-dev-secret-change-me")
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=30)


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


@app.errorhandler(ApiError)
def handle_api_error(exc):
    return jsonify({"error": exc.message}), exc.status


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

SCHEMA = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        email VARCHAR(190) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('falconer', 'apprentice') NOT NULL DEFAULT 'falconer',
        sponsor_id INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_users_sponsor FOREIGN KEY (sponsor_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS birds (
        id INT AUTO_INCREMENT PRIMARY KEY,
        owner_id INT NOT NULL,
        name VARCHAR(80) NOT NULL,
        species VARCHAR(80) NOT NULL DEFAULT '',
        band VARCHAR(80) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_birds_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_birds_owner (owner_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS weighings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        bird_id INT NOT NULL,
        day DATE NOT NULL,
        pre_weight DOUBLE NOT NULL,
        food_weight DOUBLE NOT NULL,
        post_weight DOUBLE NOT NULL,
        notes VARCHAR(500) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_weighings_bird FOREIGN KEY (bird_id) REFERENCES birds(id) ON DELETE CASCADE,
        INDEX idx_weighings_bird_day (bird_id, day)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS biometrics (
        id INT AUTO_INCREMENT PRIMARY KEY,
        weighing_id INT NOT NULL,
        name VARCHAR(80) NOT NULL,
        metric_value DOUBLE NOT NULL,
        unit VARCHAR(20) NOT NULL DEFAULT '',
        CONSTRAINT fk_biometrics_weighing FOREIGN KEY (weighing_id) REFERENCES weighings(id) ON DELETE CASCADE,
        INDEX idx_biometrics_weighing (weighing_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS invites (
        id INT AUTO_INCREMENT PRIMARY KEY,
        kind ENUM('apprentice', 'share') NOT NULL,
        created_by INT NOT NULL,
        token VARCHAR(64) NOT NULL UNIQUE,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        accepted_at DATETIME NULL,
        accepted_by INT NULL,
        revoked_at DATETIME NULL,
        CONSTRAINT fk_invites_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_invites_acceptor FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_invites_creator (created_by, kind)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
    """
    CREATE TABLE IF NOT EXISTS shares (
        id INT AUTO_INCREMENT PRIMARY KEY,
        owner_id INT NOT NULL,
        viewer_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        revoked_at DATETIME NULL,
        CONSTRAINT fk_shares_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_shares_viewer FOREIGN KEY (viewer_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_shares_owner_viewer (owner_id, viewer_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """,
]


def connect_db():
    return pymysql.connect(**DB_CONFIG)


def get_db():
    db = g.get("db")
    if db is None or not db.open:
        db = connect_db()
        g.db = db
    return db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        try:
            db.close()
        except Exception:
            pass


# Older databases used DECIMAL columns, which round values in the database.
# DOUBLE keeps the exact numbers that the browser sends and computes.
MIGRATIONS = [
    "ALTER TABLE weighings MODIFY pre_weight DOUBLE NOT NULL, "
    "MODIFY food_weight DOUBLE NOT NULL, MODIFY post_weight DOUBLE NOT NULL",
    "ALTER TABLE biometrics MODIFY metric_value DOUBLE NOT NULL",
]


def init_db():
    last_error = None
    for _ in range(30):
        try:
            conn = connect_db()
            try:
                with conn.cursor() as cur:
                    for statement in SCHEMA:
                        cur.execute(statement)
                    for statement in MIGRATIONS:
                        try:
                            cur.execute(statement)
                        except pymysql.err.MySQLError:
                            pass
                conn.commit()
            finally:
                conn.close()
            return
        except pymysql.err.OperationalError as exc:
            last_error = exc
            time.sleep(2)
    raise last_error


def query_one(sql, params=()):
    with get_db().cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchone()


def query_all(sql, params=()):
    with get_db().cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def execute(sql, params=()):
    db = get_db()
    with db.cursor() as cur:
        cur.execute(sql, params)
        return cur.lastrowid, cur.rowcount


def commit():
    get_db().commit()


def rollback():
    try:
        get_db().rollback()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def dec(value):
    if value is None:
        return None
    return float(value)


def iso_day(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def iso_dt(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat(sep=" ", timespec="seconds")
    return str(value)


def user_public(row):
    if row is None:
        return None
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "role": row["role"],
        "sponsorId": row["sponsor_id"],
    }


def current_user():
    if "user" in g:
        return g.user
    uid = session.get("user_id")
    if not uid:
        g.user = None
        return None
    row = query_one("SELECT * FROM users WHERE id = %s", (uid,))
    if row is None:
        session.clear()
        g.user = None
        return None
    g.user = row
    return row


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if current_user() is None:
            raise ApiError("Please sign in.", 401)
        return fn(*args, **kwargs)

    return wrapper


def can_view(user, owner_id):
    if user["id"] == owner_id:
        return True
    owner = query_one("SELECT id, sponsor_id FROM users WHERE id = %s", (owner_id,))
    if owner is None:
        return False
    if owner["sponsor_id"] == user["id"]:
        return True
    share = query_one(
        "SELECT id FROM shares WHERE owner_id = %s AND viewer_id = %s AND revoked_at IS NULL LIMIT 1",
        (owner_id, user["id"]),
    )
    return share is not None


def get_bird_or_404(bird_id):
    bird = query_one(
        """
        SELECT b.*, u.name AS owner_name, u.role AS owner_role
          FROM birds b
          JOIN users u ON u.id = b.owner_id
         WHERE b.id = %s
        """,
        (bird_id,),
    )
    if bird is None:
        raise ApiError("Bird not found.", 404)
    return bird


def require_bird_view(bird_id):
    user = current_user()
    bird = get_bird_or_404(bird_id)
    if not can_view(user, bird["owner_id"]):
        raise ApiError("You do not have access to this bird.", 403)
    return bird


def require_bird_edit(bird_id):
    user = current_user()
    bird = get_bird_or_404(bird_id)
    if bird["owner_id"] != user["id"]:
        raise ApiError("Only the owner can change this bird.", 403)
    return bird


def bird_to_dict(row):
    return {
        "id": row["id"],
        "ownerId": row["owner_id"],
        "ownerName": row.get("owner_name") if isinstance(row, dict) else None,
        "ownerRole": row.get("owner_role") if isinstance(row, dict) else None,
        "name": row["name"],
        "species": row["species"],
        "band": row["band"],
        "latestPre": dec(row.get("latest_pre")),
        "latestDay": iso_day(row.get("latest_day")),
    }


def fetch_birds_for_owner(owner_id):
    rows = query_all(
        """
        SELECT b.*, u.name AS owner_name, u.role AS owner_role,
               (SELECT w.pre_weight FROM weighings w
                 WHERE w.bird_id = b.id
                 ORDER BY w.day DESC, w.id DESC LIMIT 1) AS latest_pre,
               (SELECT w.day FROM weighings w
                 WHERE w.bird_id = b.id
                 ORDER BY w.day DESC, w.id DESC LIMIT 1) AS latest_day
          FROM birds b
          JOIN users u ON u.id = b.owner_id
         WHERE b.owner_id = %s
         ORDER BY b.name COLLATE utf8mb4_unicode_ci, b.id
        """,
        (owner_id,),
    )
    return [bird_to_dict(r) for r in rows]


def parse_number(value, field, minimum, allow_equal=False, maximum=100000):
    if value is None or value == "":
        raise ValueError(f"{field} is required.")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field} must be a number.")
    if math.isnan(number) or math.isinf(number):
        raise ValueError(f"{field} must be a number.")
    if allow_equal:
        if number < minimum:
            raise ValueError(f"{field} must be {minimum} or more.")
    elif number <= minimum:
        raise ValueError(f"{field} must be more than {minimum}.")
    if number > maximum:
        raise ValueError(f"{field} is too large.")
    return float(number)


def parse_day(value, field="Date"):
    day = str(value or "").strip()
    if not DATE_RE.match(day):
        raise ValueError(f"{field} must be in YYYY-MM-DD form.")
    try:
        date.fromisoformat(day)
    except ValueError:
        raise ValueError(f"{field} is not a real date.")
    return day


def parse_biometrics(raw):
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError("Biometrics must be a list.")
    if len(raw) > 20:
        raise ValueError("A record can have at most 20 other biometrics.")
    cleaned = []
    seen = set()
    for item in raw:
        if not isinstance(item, dict):
            raise ValueError("Each biometric must have a name and a value.")
        name = str(item.get("name", "")).strip()
        unit = str(item.get("unit", "")).strip()
        raw_value = item.get("value")
        if not name:
            raise ValueError("Each biometric needs a name.")
        if len(name) > 80:
            raise ValueError("Biometric names must be 80 characters or fewer.")
        if len(unit) > 20:
            raise ValueError("Biometric units must be 20 characters or fewer.")
        key = name.lower()
        if key in seen:
            raise ValueError(f"Biometric '{name}' is listed more than once.")
        seen.add(key)
        try:
            value = float(raw_value)
        except (TypeError, ValueError):
            raise ValueError(f"Value for '{name}' must be a number.")
        if math.isnan(value) or math.isinf(value):
            raise ValueError(f"Value for '{name}' must be a number.")
        if value < 0:
            raise ValueError(f"Value for '{name}' cannot be negative.")
        if value > 1000000:
            raise ValueError(f"Value for '{name}' is too large.")
        cleaned.append((name, float(value), unit))
    return cleaned


def fetch_weighings(bird_id, start=None, end=None):
    sql = "SELECT * FROM weighings WHERE bird_id = %s"
    params = [bird_id]
    if start:
        sql += " AND day >= %s"
        params.append(start)
    if end:
        sql += " AND day <= %s"
        params.append(end)
    sql += " ORDER BY day ASC, id ASC"
    rows = query_all(sql, params)

    bio_map = {}
    if rows:
        ids = [r["id"] for r in rows]
        placeholders = ", ".join(["%s"] * len(ids))
        bio_rows = query_all(
            f"SELECT * FROM biometrics WHERE weighing_id IN ({placeholders}) ORDER BY id ASC",
            ids,
        )
        for b in bio_rows:
            bio_map.setdefault(b["weighing_id"], []).append(
                {
                    "id": b["id"],
                    "name": b["name"],
                    "value": dec(b["metric_value"]),
                    "unit": b["unit"],
                }
            )

    result = []
    for r in rows:
        result.append(
            {
                "id": r["id"],
                "birdId": r["bird_id"],
                "day": iso_day(r["day"]),
                "preWeight": dec(r["pre_weight"]),
                "foodWeight": dec(r["food_weight"]),
                "postWeight": dec(r["post_weight"]),
                "notes": r["notes"],
                "biometrics": bio_map.get(r["id"], []),
            }
        )
    return result


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------

@app.route("/")
@app.route("/login")
@app.route("/invite/<token>")
def index(token=None):
    return render_template("index.html")


@app.route("/api/health")
def health():
    query_one("SELECT 1")
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

@app.route("/api/auth/me")
@login_required
def auth_me():
    user = current_user()
    data = user_public(user)
    sponsor = None
    if user["sponsor_id"]:
        row = query_one("SELECT id, name, email FROM users WHERE id = %s", (user["sponsor_id"],))
        if row:
            sponsor = {"id": row["id"], "name": row["name"], "email": row["email"]}
    data["sponsor"] = sponsor
    return jsonify(data)


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    invite_token = str(data.get("inviteToken", "")).strip()

    if not name:
        raise ApiError("Enter your name.")
    if len(name) > 80:
        raise ApiError("Name must be 80 characters or fewer.")
    if not EMAIL_RE.match(email) or len(email) > 190:
        raise ApiError("Enter a valid email address.")
    if len(password) < 8:
        raise ApiError("Password must be at least 8 characters.")
    if len(password) > 200:
        raise ApiError("Password is too long.")

    role = "falconer"
    sponsor_id = None
    invite = None
    if invite_token:
        invite = query_one("SELECT * FROM invites WHERE token = %s", (invite_token,))
        if (
            invite is None
            or invite["kind"] != "apprentice"
            or invite["accepted_at"] is not None
            or invite["revoked_at"] is not None
        ):
            raise ApiError("This invite link is not valid anymore.", 400)
        role = "apprentice"
        sponsor_id = invite["created_by"]

    existing = query_one("SELECT id FROM users WHERE email = %s", (email,))
    if existing:
        raise ApiError("An account with this email already exists. Sign in instead.", 409)

    try:
        user_id, _ = execute(
            "INSERT INTO users (name, email, password_hash, role, sponsor_id) VALUES (%s, %s, %s, %s, %s)",
            (name, email, generate_password_hash(password), role, sponsor_id),
        )
        if invite is not None:
            execute(
                "UPDATE invites SET accepted_at = NOW(), accepted_by = %s WHERE id = %s",
                (user_id, invite["id"]),
            )
        commit()
    except pymysql.err.IntegrityError:
        rollback()
        raise ApiError("An account with this email already exists. Sign in instead.", 409)
    except Exception:
        rollback()
        raise

    session.clear()
    session.permanent = True
    session["user_id"] = user_id
    g.pop("user", None)
    user = query_one("SELECT * FROM users WHERE id = %s", (user_id,))
    data = user_public(user)
    data["sponsor"] = None
    if sponsor_id:
        row = query_one("SELECT id, name, email FROM users WHERE id = %s", (sponsor_id,))
        if row:
            data["sponsor"] = {"id": row["id"], "name": row["name"], "email": row["email"]}
    return jsonify(data), 201


@app.route("/api/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    user = query_one("SELECT * FROM users WHERE email = %s", (email,))
    if user is None or not check_password_hash(user["password_hash"], password):
        raise ApiError("Email or password is not correct.", 401)

    session.clear()
    session.permanent = True
    session["user_id"] = user["id"]
    g.pop("user", None)
    user = current_user()
    out = user_public(user)
    sponsor = None
    if user["sponsor_id"]:
        row = query_one("SELECT id, name, email FROM users WHERE id = %s", (user["sponsor_id"],))
        if row:
            sponsor = {"id": row["id"], "name": row["name"], "email": row["email"]}
    out["sponsor"] = sponsor
    return jsonify(out)


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.clear()
    g.pop("user", None)
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Birds
# ---------------------------------------------------------------------------

@app.route("/api/birds", methods=["GET"])
@login_required
def list_my_birds():
    user = current_user()
    return jsonify(fetch_birds_for_owner(user["id"]))


@app.route("/api/birds", methods=["POST"])
@login_required
def create_bird():
    user = current_user()
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    species = str(data.get("species", "")).strip()
    band = str(data.get("band", "")).strip()
    if not name:
        raise ApiError("The bird needs a name.")
    if len(name) > 80 or len(species) > 80 or len(band) > 80:
        raise ApiError("Name, species and band must be 80 characters or fewer.")

    bird_id, _ = execute(
        "INSERT INTO birds (owner_id, name, species, band) VALUES (%s, %s, %s, %s)",
        (user["id"], name, species, band),
    )
    commit()
    bird = get_bird_or_404(bird_id)
    return jsonify(bird_to_dict(bird)), 201


@app.route("/api/birds/<int:bird_id>", methods=["DELETE"])
@login_required
def delete_bird(bird_id):
    require_bird_edit(bird_id)
    _, count = execute("DELETE FROM birds WHERE id = %s", (bird_id,))
    commit()
    if count == 0:
        raise ApiError("Bird not found.", 404)
    return jsonify({"ok": True})


@app.route("/api/shared", methods=["GET"])
@login_required
def shared_with_me():
    user = current_user()
    owners = query_all(
        """
        SELECT DISTINCT u.id, u.name, u.email, u.role, u.sponsor_id
          FROM users u
         WHERE u.sponsor_id = %s
            OR u.id IN (
                SELECT s.owner_id FROM shares s
                 WHERE s.viewer_id = %s AND s.revoked_at IS NULL
            )
         ORDER BY u.name COLLATE utf8mb4_unicode_ci, u.id
        """,
        (user["id"], user["id"]),
    )
    groups = []
    for owner in owners:
        relation = "apprentice" if owner["sponsor_id"] == user["id"] else "shared"
        groups.append(
            {
                "owner": {
                    "id": owner["id"],
                    "name": owner["name"],
                    "email": owner["email"],
                    "role": owner["role"],
                },
                "relation": relation,
                "birds": fetch_birds_for_owner(owner["id"]),
            }
        )
    return jsonify(groups)


# ---------------------------------------------------------------------------
# Weighings and biometrics
# ---------------------------------------------------------------------------

@app.route("/api/birds/<int:bird_id>/weighings", methods=["GET"])
@login_required
def list_weighings(bird_id):
    require_bird_view(bird_id)
    start = request.args.get("from", "").strip()
    end = request.args.get("to", "").strip()
    try:
        if start:
            start = parse_day(start, "from")
        if end:
            end = parse_day(end, "to")
    except ValueError as exc:
        raise ApiError(str(exc))
    return jsonify(fetch_weighings(bird_id, start or None, end or None))


@app.route("/api/birds/<int:bird_id>/weighings", methods=["POST"])
@login_required
def create_weighing(bird_id):
    require_bird_edit(bird_id)
    data = request.get_json(silent=True) or {}
    notes = str(data.get("notes", "")).strip()

    try:
        day = parse_day(data.get("day"))
        pre = parse_number(data.get("preWeight"), "Weight before feed", 0)
        food = parse_number(data.get("foodWeight"), "Food weight", 0, allow_equal=True)
        post = parse_number(data.get("postWeight"), "Weight after feed", 0)
        bios = parse_biometrics(data.get("biometrics"))
    except ValueError as exc:
        raise ApiError(str(exc))
    if len(notes) > 500:
        raise ApiError("Notes must be 500 characters or fewer.")

    try:
        weighing_id, _ = execute(
            """
            INSERT INTO weighings (bird_id, day, pre_weight, food_weight, post_weight, notes)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (bird_id, day, pre, food, post, notes),
        )
        for name, value, unit in bios:
            execute(
                "INSERT INTO biometrics (weighing_id, name, metric_value, unit) VALUES (%s, %s, %s, %s)",
                (weighing_id, name, value, unit),
            )
        commit()
    except Exception:
        rollback()
        raise

    entries = fetch_weighings(bird_id)
    entry = next((e for e in entries if e["id"] == weighing_id), None)
    return jsonify(entry), 201


@app.route("/api/birds/<int:bird_id>/weighings/bulk", methods=["POST"])
@login_required
def bulk_create_weighings(bird_id):
    require_bird_edit(bird_id)
    data = request.get_json(silent=True) or {}
    records = data.get("records")
    if not isinstance(records, list) or not records:
        raise ApiError("There are no records to import.")
    if len(records) > 10000:
        raise ApiError("A single import can have at most 10000 records.")

    parsed = []
    try:
        for idx, item in enumerate(records, start=1):
            if not isinstance(item, dict):
                raise ValueError(f"Record {idx} is not valid.")
            day = parse_day(item.get("day"), f"Record {idx}: Date")
            pre = parse_number(item.get("preWeight"), f"Record {idx}: Weight before feed", 0)
            food = parse_number(item.get("foodWeight"), f"Record {idx}: Food weight", 0, allow_equal=True)
            post = parse_number(item.get("postWeight"), f"Record {idx}: Weight after feed", 0)
            notes = str(item.get("notes", "") or "").strip()
            if len(notes) > 500:
                raise ValueError(f"Record {idx}: Notes must be 500 characters or fewer.")
            bios = parse_biometrics(item.get("biometrics"))
            parsed.append((day, pre, food, post, notes, bios))
    except ValueError as exc:
        raise ApiError(str(exc))

    db = get_db()
    try:
        with db.cursor() as cur:
            for day, pre, food, post, notes, bios in parsed:
                cur.execute(
                    """
                    INSERT INTO weighings (bird_id, day, pre_weight, food_weight, post_weight, notes)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (bird_id, day, pre, food, post, notes),
                )
                weighing_id = cur.lastrowid
                for name, value, unit in bios:
                    cur.execute(
                        "INSERT INTO biometrics (weighing_id, name, metric_value, unit) VALUES (%s, %s, %s, %s)",
                        (weighing_id, name, value, unit),
                    )
        db.commit()
    except Exception:
        rollback()
        raise
    return jsonify({"ok": True, "imported": len(parsed)}), 201


@app.route("/api/birds/<int:bird_id>/weighings", methods=["DELETE"])
@login_required
def clear_weighings(bird_id):
    require_bird_edit(bird_id)
    _, count = execute("DELETE FROM weighings WHERE bird_id = %s", (bird_id,))
    commit()
    return jsonify({"ok": True, "deleted": count})


@app.route("/api/birds/<int:bird_id>/archive.zip", methods=["GET"])
@login_required
def archive_bird(bird_id):
    bird = require_bird_view(bird_id)
    entries = fetch_weighings(bird_id)

    bio_cols = []
    seen = set()
    for entry in entries:
        for bio in entry["biometrics"]:
            key = bio["name"].lower()
            if key not in seen:
                seen.add(key)
                bio_cols.append((key, bio["name"], bio["unit"]))

    def num_text(value):
        text = repr(float(value))
        if text.endswith(".0"):
            text = text[:-2]
        return text

    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    header = ["date", "weight_before_feed", "food_weight", "weight_after_feed", "notes"]
    for _key, name, unit in bio_cols:
        header.append(f"{name} ({unit})" if unit else name)
    writer.writerow(header)
    for entry in entries:
        row = [
            entry["day"],
            num_text(entry["preWeight"]),
            num_text(entry["foodWeight"]),
            num_text(entry["postWeight"]),
            entry["notes"],
        ]
        for key, _name, _unit in bio_cols:
            match = next((b for b in entry["biometrics"] if b["name"].lower() == key), None)
            row.append(num_text(match["value"]) if match else "")
        writer.writerow(row)

    csv_bytes = out.getvalue().encode("utf-8-sig")
    info = (
        f"Bird: {bird['name']}\n"
        f"Species: {bird['species']}\n"
        f"Band: {bird['band']}\n"
        f"Owner: {bird['owner_name']}\n"
        f"Exported: {datetime.utcnow().strftime('%Y-%m-%d %H:%M')} UTC\n"
        f"Records: {len(entries)}\n"
    )

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("bird.csv", csv_bytes)
        archive.writestr("bird-info.txt", info.encode("utf-8"))

    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", bird["name"]).strip("_") or "bird"
    return Response(
        buffer.getvalue(),
        mimetype="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}-archive.zip"'},
    )


@app.route("/api/weighings/<int:weighing_id>", methods=["DELETE"])
@login_required
def delete_weighing(weighing_id):
    user = current_user()
    row = query_one(
        """
        SELECT w.id, b.owner_id
          FROM weighings w
          JOIN birds b ON b.id = w.bird_id
         WHERE w.id = %s
        """,
        (weighing_id,),
    )
    if row is None:
        raise ApiError("Record not found.", 404)
    if row["owner_id"] != user["id"]:
        raise ApiError("Only the owner can delete this record.", 403)
    execute("DELETE FROM weighings WHERE id = %s", (weighing_id,))
    commit()
    return jsonify({"ok": True})


@app.route("/api/biometric-names", methods=["GET"])
@login_required
def biometric_names():
    user = current_user()
    rows = query_all(
        """
        SELECT bm.name AS name, MIN(bm.unit) AS unit
          FROM biometrics bm
          JOIN weighings w ON w.id = bm.weighing_id
          JOIN birds b ON b.id = w.bird_id
         WHERE b.owner_id = %s
         GROUP BY bm.name
         ORDER BY bm.name COLLATE utf8mb4_unicode_ci
        """,
        (user["id"],),
    )
    return jsonify([{"name": r["name"], "unit": r["unit"] or ""} for r in rows])


# ---------------------------------------------------------------------------
# Sharing and invites
# ---------------------------------------------------------------------------

def new_token():
    return secrets.token_urlsafe(24)


def invite_to_dict(row):
    return {
        "id": row["id"],
        "token": row["token"],
        "createdAt": iso_dt(row["created_at"]),
    }


@app.route("/api/sharing", methods=["GET"])
@login_required
def sharing_overview():
    user = current_user()
    uid = user["id"]

    sponsor = None
    if user["sponsor_id"]:
        row = query_one("SELECT id, name, email FROM users WHERE id = %s", (user["sponsor_id"],))
        if row:
            sponsor = {"id": row["id"], "name": row["name"], "email": row["email"]}

    viewers = query_all(
        """
        SELECT s.id AS share_id, s.created_at, u.id, u.name, u.email
          FROM shares s
          JOIN users u ON u.id = s.viewer_id
         WHERE s.owner_id = %s AND s.revoked_at IS NULL
         ORDER BY s.id ASC
        """,
        (uid,),
    )
    pending_share = query_all(
        """
        SELECT * FROM invites
         WHERE kind = 'share' AND created_by = %s
           AND accepted_at IS NULL AND revoked_at IS NULL
         ORDER BY id DESC
        """,
        (uid,),
    )
    apprentices = query_all(
        "SELECT id, name, email FROM users WHERE sponsor_id = %s ORDER BY name COLLATE utf8mb4_unicode_ci",
        (uid,),
    )
    pending_apprentice = query_all(
        """
        SELECT * FROM invites
         WHERE kind = 'apprentice' AND created_by = %s
           AND accepted_at IS NULL AND revoked_at IS NULL
         ORDER BY id DESC
        """,
        (uid,),
    )

    return jsonify(
        {
            "sponsor": sponsor,
            "viewers": [
                {
                    "shareId": v["share_id"],
                    "id": v["id"],
                    "name": v["name"],
                    "email": v["email"],
                    "sharedAt": iso_dt(v["created_at"]),
                }
                for v in viewers
            ],
            "pendingInvites": [invite_to_dict(r) for r in pending_share],
            "apprentices": [
                {"id": a["id"], "name": a["name"], "email": a["email"]} for a in apprentices
            ],
            "apprenticeInvites": [invite_to_dict(r) for r in pending_apprentice],
        }
    )


@app.route("/api/shares/invite", methods=["POST"])
@login_required
def create_share_invite():
    user = current_user()
    token = new_token()
    invite_id, _ = execute(
        "INSERT INTO invites (kind, created_by, token) VALUES ('share', %s, %s)",
        (user["id"], token),
    )
    commit()
    row = query_one("SELECT * FROM invites WHERE id = %s", (invite_id,))
    return jsonify(invite_to_dict(row)), 201


@app.route("/api/apprentice-invites", methods=["POST"])
@login_required
def create_apprentice_invite():
    user = current_user()
    token = new_token()
    invite_id, _ = execute(
        "INSERT INTO invites (kind, created_by, token) VALUES ('apprentice', %s, %s)",
        (user["id"], token),
    )
    commit()
    row = query_one("SELECT * FROM invites WHERE id = %s", (invite_id,))
    return jsonify(invite_to_dict(row)), 201


@app.route("/api/invites/<int:invite_id>", methods=["DELETE"])
@login_required
def revoke_invite(invite_id):
    user = current_user()
    row = query_one("SELECT * FROM invites WHERE id = %s", (invite_id,))
    if row is None or row["created_by"] != user["id"]:
        raise ApiError("Invite not found.", 404)
    if row["accepted_at"] is not None:
        raise ApiError("This invite was already used. Remove the person from your access list instead.", 400)
    if row["revoked_at"] is not None:
        return jsonify({"ok": True})
    execute("UPDATE invites SET revoked_at = NOW() WHERE id = %s", (invite_id,))
    commit()
    return jsonify({"ok": True})


@app.route("/api/shares/<int:share_id>", methods=["DELETE"])
@login_required
def revoke_share(share_id):
    user = current_user()
    row = query_one("SELECT * FROM shares WHERE id = %s", (share_id,))
    if row is None or row["owner_id"] != user["id"]:
        raise ApiError("Share not found.", 404)
    if row["revoked_at"] is None:
        execute("UPDATE shares SET revoked_at = NOW() WHERE id = %s", (share_id,))
        commit()
    return jsonify({"ok": True})


@app.route("/api/invites/<token>", methods=["GET"])
def invite_info(token):
    row = query_one(
        """
        SELECT i.*, u.name AS inviter_name
          FROM invites i
          JOIN users u ON u.id = i.created_by
         WHERE i.token = %s
        """,
        (token,),
    )
    if row is None or row["revoked_at"] is not None:
        raise ApiError("This invite link is no longer valid.", 404)
    used = row["accepted_at"] is not None
    return jsonify(
        {
            "kind": row["kind"],
            "inviterName": row["inviter_name"],
            "valid": not used,
            "accepted": used,
        }
    )


@app.route("/api/invites/<token>/accept", methods=["POST"])
@login_required
def accept_invite(token):
    user = current_user()
    row = query_one("SELECT * FROM invites WHERE token = %s", (token,))
    if row is None or row["revoked_at"] is not None:
        raise ApiError("This invite link is no longer valid.", 404)
    if row["accepted_at"] is not None:
        raise ApiError("This invite link was already used.", 400)

    if row["kind"] == "apprentice":
        if row["created_by"] == user["id"]:
            raise ApiError("You cannot use your own apprentice invite.", 400)
        if user["role"] != "falconer" or user["sponsor_id"] is not None:
            raise ApiError(
                "Apprentice invites create a new apprentice account. Sign out first, then open the link again.",
                400,
            )
        try:
            execute(
                "UPDATE users SET role = 'apprentice', sponsor_id = %s WHERE id = %s",
                (row["created_by"], user["id"]),
            )
            execute(
                "UPDATE invites SET accepted_at = NOW(), accepted_by = %s WHERE id = %s",
                (user["id"], row["id"]),
            )
            commit()
        except Exception:
            rollback()
            raise
        return jsonify({"ok": True, "kind": "apprentice"})

    if row["created_by"] == user["id"]:
        raise ApiError("You cannot share your data with yourself.", 400)

    existing = query_one(
        "SELECT id FROM shares WHERE owner_id = %s AND viewer_id = %s AND revoked_at IS NULL LIMIT 1",
        (row["created_by"], user["id"]),
    )
    try:
        if existing is None:
            execute(
                "INSERT INTO shares (owner_id, viewer_id) VALUES (%s, %s)",
                (row["created_by"], user["id"]),
            )
        execute(
            "UPDATE invites SET accepted_at = NOW(), accepted_by = %s WHERE id = %s",
            (user["id"], row["id"]),
        )
        commit()
    except Exception:
        rollback()
        raise
    return jsonify({"ok": True, "kind": "share"})


init_db()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=False)
