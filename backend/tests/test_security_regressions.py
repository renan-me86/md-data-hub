"""Regressões da revisão de 2026-12-22 (fase 2: acesso e perda de arquivos)."""
import json
import sqlite3

from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import login_as

COOKIE = "mdhub_session"


def _admin(client: TestClient) -> dict:
    return login_as(client, "admin", "admin123").json()


def _new_user(client: TestClient, name: str) -> int:
    res = client.post("/api/users", json={"username": name, "display_name": name, "password": "pass1234"})
    assert res.status_code == 201
    return res.json()["id"]


def _token(client: TestClient, user: str, password: str = "pass1234") -> str:
    res = login_as(client, user, password)
    assert res.status_code == 200
    return res.cookies[COOKIE]


def _me(client: TestClient, token: str) -> int:
    client.cookies.clear()
    client.cookies.set(COOKIE, token)
    status = client.get("/api/auth/me").status_code
    client.cookies.clear()
    return status


def _upload(client: TestClient, ws: int, name: str, body: bytes, **data):
    return client.post(f"/api/workspaces/{ws}/upload", files=[("files", (name, body, "text/plain"))], data=data)


def test_ids_of_deleted_rows_are_never_reused(app_client: TestClient):
    home = _admin(app_client)["home_workspace_id"]
    first = _new_user(app_client, "ana")
    stale = _token(app_client, "ana")
    _admin(app_client)
    node = _upload(app_client, home, "a.dat", b"1 2\n").json()[0]["id"]
    app_client.delete(f"/api/nodes/{node}")
    assert _upload(app_client, home, "b.dat", b"1 2\n").json()[0]["id"] > node
    app_client.delete(f"/api/users/{first}")
    assert _new_user(app_client, "bia") > first
    assert _me(app_client, stale) == 401


def test_logout_revokes_only_that_session(app_client: TestClient):
    _admin(app_client)
    _new_user(app_client, "ana")
    a, b = _token(app_client, "ana"), _token(app_client, "ana")
    app_client.cookies.clear()
    app_client.cookies.set(COOKIE, a)
    assert app_client.post("/api/auth/logout").status_code == 200
    assert _me(app_client, a) == 401
    assert _me(app_client, b) == 200


def test_admin_reset_revokes_sessions_forces_change_and_is_logged(app_client: TestClient):
    _admin(app_client)
    uid = _new_user(app_client, "ana")
    old = _token(app_client, "ana")
    _admin(app_client)
    assert app_client.patch(f"/api/users/{uid}", json={"password": "temp1234"}).status_code == 200
    assert _me(app_client, old) == 401
    log = (get_settings().data_path / "audit.log").read_text(encoding="utf-8")
    assert "password_reset" in log and "@ana" in log and "temp1234" not in log

    app_client.cookies.clear()
    assert login_as(app_client, "ana", "temp1234").json()["must_change_password"] is True
    assert app_client.get("/api/workspaces").status_code == 403
    changed = app_client.post(
        "/api/auth/change-password", json={"current_password": "temp1234", "new_password": "mine1234"}
    )
    assert changed.status_code == 200
    assert app_client.get("/api/workspaces").status_code == 200


def test_password_change_drops_other_sessions_but_keeps_current(app_client: TestClient):
    _admin(app_client)
    _new_user(app_client, "ana")
    other = _token(app_client, "ana")
    app_client.cookies.clear()
    login_as(app_client, "ana", "pass1234")
    app_client.post("/api/auth/change-password", json={"current_password": "pass1234", "new_password": "mine1234"})
    assert app_client.get("/api/auth/me").status_code == 200
    assert _me(app_client, other) == 401


def test_login_is_rate_limited(app_client: TestClient):
    for _ in range(5):
        assert login_as(app_client, "admin", "errada").status_code == 401
    assert login_as(app_client, "admin", "admin123").status_code == 429


def test_owner_of_shared_directory_cannot_be_deleted_before_transfer(app_client: TestClient):
    admin_id = _admin(app_client)["id"]
    ana, bia = _new_user(app_client, "ana"), _new_user(app_client, "bia")
    app_client.cookies.clear()
    login_as(app_client, "ana", "pass1234")
    ws = app_client.post("/api/workspaces", json={"name": "proj", "members": [{"user_id": bia, "role": "editor"}]}).json()
    _upload(app_client, ws["id"], "r.dat", b"1 2\n")

    _admin(app_client)
    refused = app_client.delete(f"/api/users/{ana}")
    assert refused.status_code == 409 and "proj" in refused.json()["detail"]
    owned = app_client.get(f"/api/users/{ana}/owned-workspaces").json()
    assert [w["name"] for w in owned] == ["proj"]
    # admin não pode passar a posse para si
    assert app_client.post(f"/api/workspaces/{ws['id']}/owner", json={"user_id": admin_id}).status_code == 403
    assert app_client.post(f"/api/workspaces/{ws['id']}/owner", json={"user_id": bia}).status_code == 200
    assert app_client.delete(f"/api/users/{ana}").status_code == 200
    app_client.cookies.clear()
    login_as(app_client, "bia", "pass1234")
    assert [n["name"] for n in app_client.get(f"/api/workspaces/{ws['id']}/nodes").json()["items"]] == ["r.dat"]


def test_admin_cannot_include_itself_in_someone_elses_directory(app_client: TestClient):
    admin_id = _admin(app_client)["id"]
    _new_user(app_client, "ana")
    app_client.cookies.clear()
    login_as(app_client, "ana", "pass1234")
    ws = app_client.post("/api/workspaces", json={"name": "proj", "members": []}).json()["id"]
    _admin(app_client)
    body = {"members": [{"user_id": admin_id, "role": "viewer"}]}
    assert app_client.put(f"/api/workspaces/{ws}/members", json=body).status_code == 403
    assert app_client.get(f"/api/workspaces/{ws}/nodes").status_code == 403


def test_duplicate_upload_is_renamed_unless_replace_is_asked(app_client: TestClient):
    home = _admin(app_client)["home_workspace_id"]
    first = _upload(app_client, home, "rmsd.dat", b"1 1\n").json()[0]
    second = _upload(app_client, home, "rmsd.dat", b"1 2\n").json()[0]
    assert second["name"] == "rmsd (2).dat" and second["id"] != first["id"]
    assert app_client.get(f"/api/nodes/{first['id']}/download").content == b"1 1\n"
    third = _upload(app_client, home, "rmsd.dat", b"1 3\n", on_conflict="replace").json()[0]
    assert third["id"] == first["id"]
    assert app_client.get(f"/api/nodes/{first['id']}/download").content == b"1 3\n"


def test_public_default_secret_is_replaced_and_default_password_must_change(tmp_path, monkeypatch):
    from app.db import reset_db_engine
    from app.main import create_app

    monkeypatch.setenv("DATA_DIR", str(tmp_path / "d"))
    monkeypatch.setenv("SECRET_KEY", "troque-esta-chave-secreta-por-uma-string-aleatoria-longa")
    monkeypatch.setenv("ADMIN_USER", "admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "admin123")
    get_settings.cache_clear()
    reset_db_engine()
    with TestClient(create_app()) as client:
        assert login_as(client, "admin", "admin123").json()["must_change_password"] is True
        key = (tmp_path / "d" / "secret.key").read_text(encoding="utf-8").strip()
        assert len(key) >= 32 and get_settings().signing_key == key
    get_settings.cache_clear()
    reset_db_engine()


def test_old_database_is_backed_up_and_migrated_keeping_data(tmp_path, monkeypatch):
    from app.db import reset_db_engine
    from app.main import create_app

    data = tmp_path / "old"
    data.mkdir()
    con = sqlite3.connect(data / "app.db")
    con.executescript(
        """
        CREATE TABLE users (id INTEGER NOT NULL PRIMARY KEY, username VARCHAR(64) NOT NULL,
          display_name VARCHAR(120) NOT NULL, password_hash VARCHAR(255) NOT NULL, role VARCHAR(16) NOT NULL,
          is_active BOOLEAN NOT NULL, must_change_password BOOLEAN NOT NULL, created_at DATETIME NOT NULL);
        CREATE UNIQUE INDEX ix_users_username ON users (username);
        CREATE TABLE workspaces (id INTEGER NOT NULL PRIMARY KEY, name VARCHAR(120) NOT NULL,
          kind VARCHAR(16) NOT NULL, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at DATETIME NOT NULL);
        CREATE TABLE plot_projects (id INTEGER NOT NULL PRIMARY KEY, workspace_id INTEGER NOT NULL
          REFERENCES workspaces(id) ON DELETE CASCADE, name VARCHAR(160) NOT NULL, description TEXT NOT NULL,
          config_json TEXT NOT NULL, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        """
    )
    from app.security import hash_password

    now = "2026-01-01 00:00:00.000000"
    con.execute("INSERT INTO users VALUES (1,'admin','A',?,'admin',1,0,?)", (hash_password("senha-boa"), now))
    con.execute("INSERT INTO workspaces VALUES (1,'Minha Home','private',1,?)", (now,))
    # projeto que ainda aponta para o nó 40, já apagado
    config = json.dumps({"series": [{"nodeId": 40}]})
    con.execute("INSERT INTO plot_projects VALUES (1,1,'p','',?,1,?,?)", (config, now, now))
    con.commit()
    con.close()

    monkeypatch.setenv("DATA_DIR", str(data))
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-for-unit-tests-123456")
    get_settings.cache_clear()
    reset_db_engine()
    with TestClient(create_app()) as client:
        home = login_as(client, "admin", "senha-boa").json()["home_workspace_id"]
        assert home == 1
        assert _upload(client, home, "a.dat", b"1 2\n").json()[0]["id"] > 40
        assert client.get("/api/plot-projects/1").status_code != 500
    assert len(list(data.glob("app.db.bak-*"))) == 1
    con = sqlite3.connect(data / "app.db")
    assert "AUTOINCREMENT" in con.execute("SELECT sql FROM sqlite_master WHERE name='users'").fetchone()[0]
    assert con.execute("PRAGMA foreign_key_check").fetchall() == []
    con.close()
    with TestClient(create_app()):
        pass  # segunda subida não migra nem faz backup de novo
    assert len(list(data.glob("app.db.bak-*"))) == 1
    get_settings.cache_clear()
    reset_db_engine()
