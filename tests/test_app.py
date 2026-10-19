"""Тесты без загрузки Whisper: модуль whisper подменяется заглушкой."""
import sys
import types

sys.modules.setdefault("whisper", types.SimpleNamespace(load_model=lambda name: None))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from database import database as db  # noqa: E402
from modules.speech_analyzer import SpeechAnalyzer  # noqa: E402


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", str(tmp_path / "test.db"))
    import main
    db.init_db()
    return TestClient(main.app)


def test_health(client):
    assert client.get("/health").json()["status"] == "success"


def test_family_and_parent_report(client):
    code = client.post("/api/family", data={"child": "Аружан", "pin": "1234"}).json()["code"]
    assert len(code) == 6
    sync = client.post("/api/sync", json={"code": code, "progress": {"level": 2},
                                          "attempt": {"word": "Алма", "recognized": "алма", "score": 100}})
    assert sync.json() == {"ok": True}
    assert client.get(f"/api/parent/{code}", headers={"X-Pin": "0000"}).status_code == 403
    report = client.get(f"/api/parent/{code}", headers={"X-Pin": "1234"}).json()
    assert report["child"] == "Аружан"
    assert report["stats"]["total"] == 1


def test_bad_pin_rejected(client):
    assert client.post("/api/family", data={"child": "A", "pin": "12"}).status_code == 400


def test_evaluate_pronunciation():
    analyzer = SpeechAnalyzer.__new__(SpeechAnalyzer)
    assert analyzer.evaluate_pronunciation("Алма", "алма")["accuracy_score"] == 100.0
    assert analyzer.evaluate_pronunciation("Алма", "нан")["accuracy_score"] == 50.0
