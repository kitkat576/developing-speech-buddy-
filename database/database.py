"""SQLite-хранилище: семьи (код + PIN), сессии, прогресс, попытки, слова и цель от родителей."""
import hashlib, hmac, json, os, secrets, sqlite3
from datetime import datetime, timedelta, timezone

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "speechbuddy.db")
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # без похожих символов (0/O, 1/I)
MAX_WORDS = 30


def _conn():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    with _conn() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS families(
            code TEXT PRIMARY KEY, child TEXT, salt TEXT, pin_hash TEXT, created TEXT, goal INTEGER DEFAULT 5);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, code TEXT, created TEXT);
        CREATE TABLE IF NOT EXISTS progress(code TEXT PRIMARY KEY, data TEXT, updated TEXT);
        CREATE TABLE IF NOT EXISTS attempts(
            id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, word TEXT,
            recognized TEXT, score REAL, ts TEXT);
        CREATE TABLE IF NOT EXISTS words(
            id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, word TEXT, translation TEXT, emoji TEXT);
        CREATE INDEX IF NOT EXISTS ix_att ON attempts(code, ts);
        """)
        if "goal" not in [r["name"] for r in c.execute("PRAGMA table_info(families)")]:
            c.execute("ALTER TABLE families ADD COLUMN goal INTEGER DEFAULT 5")  # миграция старой БД


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _hash(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 100_000).hex()


def _session(c, code: str) -> str:
    token = secrets.token_urlsafe(24)
    c.execute("INSERT INTO sessions VALUES(?,?,?)", (token, code, _now()))
    return token


# ---------- аккаунт ----------
def create_family(child: str, pin: str):
    salt = secrets.token_hex(8)
    with _conn() as c:
        while True:
            code = "".join(secrets.choice(ALPHABET) for _ in range(6))
            if not c.execute("SELECT 1 FROM families WHERE code=?", (code,)).fetchone():
                break
        c.execute("INSERT INTO families(code,child,salt,pin_hash,created,goal) VALUES(?,?,?,?,?,5)",
                  (code, child[:30], salt, _hash(pin, salt), _now()))
        return code, _session(c, code)


def verify_parent(code: str, pin: str) -> bool:
    with _conn() as c:
        r = c.execute("SELECT salt, pin_hash FROM families WHERE code=?", (code.upper(),)).fetchone()
    return bool(r) and hmac.compare_digest(_hash(pin, r["salt"]), r["pin_hash"])


def login(code: str, pin: str):
    """Вход ребёнка/родителя: новая сессия + сохранённое состояние игры."""
    code = code.upper()
    if not verify_parent(code, pin):
        return None
    with _conn() as c:
        fam = c.execute("SELECT child FROM families WHERE code=?", (code,)).fetchone()
        prog = c.execute("SELECT data FROM progress WHERE code=?", (code,)).fetchone()
        return {"code": code, "child": fam["child"], "token": _session(c, code),
                "state": json.loads(prog["data"]) if prog else {}}


def code_by_token(token: str):
    if not token:
        return None
    with _conn() as c:
        r = c.execute("SELECT code FROM sessions WHERE token=?", (token,)).fetchone()
    return r["code"] if r else None


def logout(token: str):
    with _conn() as c:
        c.execute("DELETE FROM sessions WHERE token=?", (token,))


def change_pin(code: str, new_pin: str):
    salt = secrets.token_hex(8)
    with _conn() as c:
        c.execute("UPDATE families SET salt=?, pin_hash=? WHERE code=?", (salt, _hash(new_pin, salt), code))


def delete_family(code: str):
    with _conn() as c:
        for t in ("families", "sessions", "progress", "attempts", "words"):
            c.execute(f"DELETE FROM {t} WHERE code=?", (code,))


# ---------- прогресс ----------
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


# ---------- настройки от родителя ----------
def get_config(code: str) -> dict:
    with _conn() as c:
        g = c.execute("SELECT goal FROM families WHERE code=?", (code,)).fetchone()
        w = [dict(r) for r in c.execute("SELECT id, word, translation, emoji FROM words WHERE code=? ORDER BY id", (code,))]
    return {"goal": g["goal"] if g else 5, "words": w}


def set_goal(code: str, goal: int):
    with _conn() as c:
        c.execute("UPDATE families SET goal=? WHERE code=?", (goal, code))


def add_word(code: str, word: str, translation: str, emoji: str) -> int:
    with _conn() as c:
        if c.execute("SELECT COUNT(*) n FROM words WHERE code=?", (code,)).fetchone()["n"] >= MAX_WORDS:
            raise ValueError(f"Не больше {MAX_WORDS} своих слов")
        return c.execute("INSERT INTO words(code,word,translation,emoji) VALUES(?,?,?,?)",
                         (code, word[:30], translation[:30], emoji[:4])).lastrowid


def delete_word(code: str, wid: int):
    with _conn() as c:
        c.execute("DELETE FROM words WHERE id=? AND code=?", (wid, code))


# ---------- отчёт для родителя ----------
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
            "days": days, "hard": hard, "recent": recent, **get_config(code)}