"""SQLite-хранилище: семьи (код + PIN родителя), прогресс ребёнка и история попыток."""
import hashlib, json, os, secrets, sqlite3, hmac
from datetime import datetime, timedelta, timezone

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "speechbuddy.db")
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # без похожих символов (0/O, 1/I)


def _conn():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    with _conn() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS families(
            code TEXT PRIMARY KEY, child TEXT, salt TEXT, pin_hash TEXT, created TEXT);
        CREATE TABLE IF NOT EXISTS progress(
            code TEXT PRIMARY KEY, data TEXT, updated TEXT);
        CREATE TABLE IF NOT EXISTS attempts(
            id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, word TEXT,
            recognized TEXT, score REAL, ts TEXT);
        CREATE INDEX IF NOT EXISTS ix_att ON attempts(code, ts);
        """)


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _hash(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 100_000).hex()


def create_family(child: str, pin: str) -> str:
    salt = secrets.token_hex(8)
    with _conn() as c:
        while True:
            code = "".join(secrets.choice(ALPHABET) for _ in range(6))
            if not c.execute("SELECT 1 FROM families WHERE code=?", (code,)).fetchone():
                break
        c.execute("INSERT INTO families VALUES(?,?,?,?,?)", (code, child[:30], salt, _hash(pin, salt), _now()))
    return code


def verify_parent(code: str, pin: str) -> bool:
    with _conn() as c:
        r = c.execute("SELECT salt, pin_hash FROM families WHERE code=?", (code.upper(),)).fetchone()
    return bool(r) and hmac.compare_digest(_hash(pin, r["salt"]), r["pin_hash"])


def save_sync(code: str, progress: dict, attempt: dict | None) -> bool:
    with _conn() as c:
        if not c.execute("SELECT 1 FROM families WHERE code=?", (code,)).fetchone():
            return False
        c.execute("INSERT INTO progress VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET data=excluded.data, updated=excluded.updated",
                  (code, json.dumps(progress, ensure_ascii=False), _now()))
        if attempt:
            c.execute("INSERT INTO attempts(code,word,recognized,score,ts) VALUES(?,?,?,?,?)",
                      (code, str(attempt.get("word", ""))[:40], str(attempt.get("recognized", ""))[:80],
                       float(attempt.get("score", 0)), _now()))
    return True


def parent_report(code: str) -> dict:
    code = code.upper()
    with _conn() as c:
        fam = c.execute("SELECT child FROM families WHERE code=?", (code,)).fetchone()
        prog = c.execute("SELECT data FROM progress WHERE code=?", (code,)).fetchone()
        tot = c.execute("SELECT COUNT(*) n, AVG(score) a, MAX(ts) last FROM attempts WHERE code=?", (code,)).fetchone()
        per_day = {r["d"]: r["n"] for r in c.execute(
            "SELECT substr(ts,1,10) d, COUNT(*) n FROM attempts WHERE code=? GROUP BY d", (code,))}
        hard = [dict(word=r["word"], acc=round(r["a"]), n=r["n"]) for r in c.execute(
            "SELECT word, AVG(score) a, COUNT(*) n FROM attempts WHERE code=? GROUP BY word "
            "HAVING a<100 ORDER BY a ASC, n DESC LIMIT 5", (code,))]
        recent = [dict(r) for r in c.execute(
            "SELECT word, recognized, score, ts FROM attempts WHERE code=? ORDER BY id DESC LIMIT 15", (code,))]
    today = datetime.now(timezone.utc).date()
    days = [{"d": (today - timedelta(days=i)).isoformat(),
             "n": per_day.get((today - timedelta(days=i)).isoformat(), 0)} for i in range(6, -1, -1)]
    return {"child": fam["child"], "progress": json.loads(prog["data"]) if prog else {},
            "stats": {"total": tot["n"], "acc": round(tot["a"] or 0)}, "last": tot["last"],
            "days": days, "hard": hard, "recent": recent}