import os
from pathlib import Path
import pytest
from sqlalchemy import update
from fastapi.testclient import TestClient


@pytest.fixture()
def app_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    data_dir = tmp_path / "data"
    monkeypatch.setenv("DATA_DIR", str(data_dir))
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-for-unit-tests-123456")
    monkeypatch.setenv("ADMIN_USER", "admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "admin123")
    monkeypatch.setenv("ADMIN_DISPLAY_NAME", "Admin Lab")

    from app.config import get_settings
    from app.db import get_session_factory, reset_db_engine
    from app.models import User
    from app.main import create_app

    get_settings.cache_clear()
    reset_db_engine()

    app = create_app()
    with TestClient(app) as client:
        # a senha de teste é a padrão, que numa instalação real exige troca no primeiro acesso
        with get_session_factory()() as db:
            db.execute(update(User).values(must_change_password=False))
            db.commit()
        yield client

    get_settings.cache_clear()
    reset_db_engine()


def login_as(client: TestClient, username: str, password: str):
    return client.post(
        "/api/auth/login",
        json={"username": username, "password": password},
    )
