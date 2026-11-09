from fastapi import FastAPI, UploadFile, File, Form, Header, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional
import time
from database import database as db
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
import shutil, os, uuid
from modules.speech_analyzer import SpeechAnalyzer

app = FastAPI(title="SpeechBuddy API", version="1.3")
db.init_db()

BASE = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE, "temp_audio")
os.makedirs(UPLOAD_DIR, exist_ok=True)


@app.get("/")
def home():
    return RedirectResponse("/app/")


@app.get("/health")
def health():
    return {"status": "success", "message": "SpeechBuddy жұмыс істеп тұр!"}


@app.post("/analyze-speech")
async def analyze_speech_endpoint(target_word: str = Form(...), file: UploadFile = File(...)):
    ext = os.path.splitext(file.filename or "")[1] or ".webm"
    file_path = os.path.join(UPLOAD_DIR, f"{uuid.uuid4().hex}{ext}")  # уникальное имя
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    try:
        analyzer = SpeechAnalyzer(file_path=file_path)
        recognized_text = analyzer.transcribe_audio()
        result = analyzer.evaluate_pronunciation(target_word, recognized_text)
        return {"success": True, "analysis": result}
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        if os.path.exists(file_path):
            os.remove(file_path)


# ---------- Аккаунты, сессии, родительский доступ ----------
class SyncIn(BaseModel):
    progress: dict
    attempt: Optional[dict] = None


class LoginIn(BaseModel):
    code: str
    pin: str


class WordIn(BaseModel):
    word: str
    translation: str = ""
    emoji: str = ""


class GoalIn(BaseModel):
    goal: int


class PinIn(BaseModel):
    new_pin: str


def child_code(x_token: str = Header("")) -> str:
    code = db.code_by_token(x_token)
    if not code:
        raise HTTPException(401, "Сессия недействительна — войдите заново")
    return code


_fails = {}  # code -> (число ошибок, время блокировки); защита PIN от подбора


def check_pin(code: str, pin: str) -> str:
    code = code.upper()
    n, until = _fails.get(code, (0, 0))
    if until > time.time():
        raise HTTPException(429, "Слишком много попыток. Подождите 5 минут.")
    if not db.verify_parent(code, pin):
        n += 1
        _fails[code] = (0, time.time() + 300) if n >= 5 else (n, 0)
        raise HTTPException(403, "Неверный код или PIN")
    _fails.pop(code, None)
    return code


def parent_auth(code: str, x_pin: str = Header("")) -> str:
    return check_pin(code, x_pin)


@app.post("/api/family")
def create_family(child: str = Form(...), pin: str = Form(...)):
    if not (pin.isdigit() and len(pin) == 4):
        raise HTTPException(400, "PIN должен состоять из 4 цифр")
    code, token = db.create_family(child.strip(), pin)
    return {"code": code, "token": token}


@app.post("/api/login")
def login(body: LoginIn):
    check_pin(body.code, body.pin)
    return db.login(body.code, body.pin)


@app.post("/api/logout")
def logout(x_token: str = Header("")):
    db.logout(x_token)
    return {"ok": True}


@app.post("/api/sync")
def sync(body: SyncIn, code: str = Depends(child_code)):
    db.save_sync(code, body.progress, body.attempt)
    return {"ok": True}


@app.get("/api/config")
def config(code: str = Depends(child_code)):
    return db.get_config(code)


@app.get("/api/parent/{code}")
def parent(code: str = Depends(parent_auth)):
    return db.parent_report(code)


@app.post("/api/parent/{code}/words")
def add_word(body: WordIn, code: str = Depends(parent_auth)):
    if not body.word.strip():
        raise HTTPException(400, "Пустое слово")
    try:
        return {"id": db.add_word(code, body.word.strip(), body.translation.strip(), body.emoji.strip())}
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.delete("/api/parent/{code}/words/{wid}")
def del_word(wid: int, code: str = Depends(parent_auth)):
    db.delete_word(code, wid)
    return {"ok": True}


@app.post("/api/parent/{code}/goal")
def goal(body: GoalIn, code: str = Depends(parent_auth)):
    if not 1 <= body.goal <= 30:
        raise HTTPException(400, "Цель от 1 до 30 слов")
    db.set_goal(code, body.goal)
    return {"ok": True}


@app.post("/api/parent/{code}/pin")
def change_pin(body: PinIn, code: str = Depends(parent_auth)):
    if not (body.new_pin.isdigit() and len(body.new_pin) == 4):
        raise HTTPException(400, "PIN должен состоять из 4 цифр")
    db.change_pin(code, body.new_pin)
    return {"ok": True}


@app.delete("/api/parent/{code}")
def delete_account(code: str = Depends(parent_auth)):
    db.delete_family(code)
    return {"ok": True}


# Фронтенд: http://127.0.0.1:8000/app/
app.mount("/app", StaticFiles(directory=os.path.join(BASE, "static"), html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)