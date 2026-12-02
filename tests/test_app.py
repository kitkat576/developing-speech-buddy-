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


def _register(client, pin="1234"):
    data = client.post("/api/family", data={"child": "Аружан", "pin": pin}).json()
    return data["code"], {"X-Token": data["token"]}


def test_family_and_parent_report(client):
    code, auth = _register(client)
    assert len(code) == 6
    sync = client.post("/api/sync", headers=auth, json={
        "progress": {"level": 2}, "attempt": {"word": "Алма", "recognized": "алма", "score": 100}})
    assert sync.json() == {"ok": True}
    assert client.get(f"/api/parent/{code}", headers={"X-Pin": "0000"}).status_code == 403
    report = client.get(f"/api/parent/{code}", headers={"X-Pin": "1234"}).json()
    assert report["child"] == "Аружан"
    assert report["stats"]["total"] == 1


def test_sync_requires_session(client):
    assert client.post("/api/sync", json={"progress": {}}).status_code == 401
    assert client.post("/api/sync", headers={"X-Token": "wrong"}, json={"progress": {}}).status_code == 401


def test_login_restores_state_and_logout(client):
    code, auth = _register(client)
    client.post("/api/sync", headers=auth, json={"progress": {"coins": 42}})
    assert client.post("/api/login", json={"code": code, "pin": "9999"}).status_code == 403
    data = client.post("/api/login", json={"code": code.lower(), "pin": "1234"}).json()
    assert data["state"] == {"coins": 42}
    token = {"X-Token": data["token"]}
    assert client.post("/api/logout", headers=token).json() == {"ok": True}
    assert client.get("/api/config", headers=token).status_code == 401


def test_parent_words_and_goal(client):
    code, auth = _register(client)
    pin = {"X-Pin": "1234"}
    wid = client.post(f"/api/parent/{code}/words", headers=pin,
                      json={"word": "Алма", "translation": "яблоко", "emoji": "🍎"}).json()["id"]
    assert client.post(f"/api/parent/{code}/words", headers=pin, json={"word": "  "}).status_code == 400
    assert client.post(f"/api/parent/{code}/goal", headers=pin, json={"goal": 10}).json() == {"ok": True}
    assert client.post(f"/api/parent/{code}/goal", headers=pin, json={"goal": 99}).status_code == 400
    config = client.get("/api/config", headers=auth).json()
    assert config["goal"] == 10
    assert [w["word"] for w in config["words"]] == ["Алма"]
    client.delete(f"/api/parent/{code}/words/{wid}", headers=pin)
    assert client.get("/api/config", headers=auth).json()["words"] == []


def test_change_pin_and_delete_account(client):
    code, _ = _register(client)
    assert client.post(f"/api/parent/{code}/pin", headers={"X-Pin": "1234"},
                       json={"new_pin": "5678"}).json() == {"ok": True}
    assert client.get(f"/api/parent/{code}", headers={"X-Pin": "1234"}).status_code == 403
    assert client.delete(f"/api/parent/{code}", headers={"X-Pin": "5678"}).json() == {"ok": True}
    assert client.get(f"/api/parent/{code}", headers={"X-Pin": "5678"}).status_code == 403


def test_pin_bruteforce_lock(client):
    code, _ = _register(client)
    for _ in range(5):
        assert client.get(f"/api/parent/{code}", headers={"X-Pin": "0000"}).status_code == 403
    assert client.get(f"/api/parent/{code}", headers={"X-Pin": "1234"}).status_code == 429


def test_bad_pin_rejected(client):
    assert client.post("/api/family", data={"child": "A", "pin": "12"}).status_code == 400


def test_evaluate_pronunciation():
    analyzer = SpeechAnalyzer.__new__(SpeechAnalyzer)
    assert analyzer.evaluate_pronunciation("Алма", "алма")["accuracy_score"] == 100.0
    assert analyzer.evaluate_pronunciation("Алма", "нан")["accuracy_score"] == 50.0
