from fastapi import FastAPI, UploadFile, File, Form, Header, HTTPException
from pydantic import BaseModel
from typing import Optional
import time
from database import database as db
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
import shutil, os, uuid
from modules.speech_analyzer import SpeechAnalyzer

app = FastAPI(title="SpeechBuddy API", version="1.2")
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


# ---------- Семья / родительский доступ ----------
class SyncIn(BaseModel):
    code: str
    progress: dict
    attempt: Optional[dict] = None


@app.post("/api/family")
def create_family(child: str = Form(...), pin: str = Form(...)):
    if not (pin.isdigit() and len(pin) == 4):
        raise HTTPException(400, "PIN должен состоять из 4 цифр")
    return {"code": db.create_family(child.strip(), pin)}


@app.post("/api/sync")
def sync(body: SyncIn):
    if not db.save_sync(body.code.upper(), body.progress, body.attempt):
        raise HTTPException(404, "Семья не найдена")
    return {"ok": True}


_fails = {}  # code -> (число ошибок, время блокировки)


@app.get("/api/parent/{code}")
def parent(code: str, x_pin: str = Header("")):
    code = code.upper()
    n, until = _fails.get(code, (0, 0))
    if until > time.time():
        raise HTTPException(429, "Слишком много попыток. Подождите 5 минут.")
    if not db.verify_parent(code, x_pin):
        n += 1
        _fails[code] = (0, time.time() + 300) if n >= 5 else (n, 0)
        raise HTTPException(403, "Неверный код или PIN")
    _fails.pop(code, None)
    return db.parent_report(code)


# Фронтенд: http://127.0.0.1:8000/app/
app.mount("/app", StaticFiles(directory=os.path.join(BASE, "static"), html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)