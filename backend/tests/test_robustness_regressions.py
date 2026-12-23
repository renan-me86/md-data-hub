"""Regressões da revisão de 2026-12-22 (fase 4: arquivos grandes e robustez)."""
import sqlite3

from fastapi.testclient import TestClient
from starlette.requests import Request

from app.config import get_settings
from tests.conftest import login_as


def _home(client: TestClient) -> int:
    return login_as(client, "admin", "admin123").json()["home_workspace_id"]


def _files(*names: str, body: bytes = b"1 2\n"):
    return [("files", (n, body, "text/plain")) for n in names]


def _blob_count() -> int:
    return len(list(get_settings().blobs_path.iterdir()))


def test_upload_is_refused_before_the_body_is_read(app_client: TestClient, monkeypatch):
    def boom(*_a, **_k):
        raise AssertionError("o corpo não deveria ser lido")

    monkeypatch.setattr(Request, "form", boom)
    assert app_client.post("/api/workspaces/1/upload", files=_files("a.dat")).status_code == 401
    home = _home(app_client)
    monkeypatch.setattr(get_settings(), "max_request_mb", 0)
    assert app_client.post(f"/api/workspaces/{home}/upload", files=_files("a.dat")).status_code == 413


def test_folder_with_more_than_1000_files_uploads(app_client: TestClient):
    home = _home(app_client)
    res = app_client.post(f"/api/workspaces/{home}/upload", files=_files(*[f"f{i}.dat" for i in range(1100)]))
    assert res.status_code == 201 and len(res.json()) == 1100


def test_failed_batch_leaves_no_orphan_blobs(app_client: TestClient):
    home = _home(app_client)
    app_client.post(f"/api/workspaces/{home}/folders", json={"name": "pasta"})
    before = _blob_count()
    res = app_client.post(f"/api/workspaces/{home}/upload", files=_files("a.dat", "pasta"))
    assert res.status_code == 409
    assert _blob_count() == before
    assert [n["name"] for n in app_client.get(f"/api/workspaces/{home}/nodes").json()["items"]] == ["pasta"]


def test_zip_download_leaves_no_temp_file(app_client: TestClient):
    home = _home(app_client)
    node = app_client.post(f"/api/workspaces/{home}/upload", files=_files("a.dat")).json()[0]["id"]
    res = app_client.post("/api/nodes/download-zip", json={"node_ids": [node]})
    assert res.status_code == 200 and res.content[:2] == b"PK"
    assert list((get_settings().data_path / "tmp").glob("*")) == []


def test_database_rejects_duplicate_names_at_the_root(app_client: TestClient):
    home = _home(app_client)
    app_client.post(f"/api/workspaces/{home}/folders", json={"name": "x"})
    con = sqlite3.connect(get_settings().db_path)
    try:
        con.execute(
            "INSERT INTO nodes (workspace_id, parent_id, name, node_type, size_bytes, created_at, updated_at) "
            "VALUES (?, NULL, 'x', 'folder', 0, '2026-01-01', '2026-01-01')",
            (home,),
        )
        raise AssertionError("aceitou nome duplicado na raiz")
    except sqlite3.IntegrityError:
        pass
    finally:
        con.close()


def test_existing_root_duplicates_are_renamed_on_startup(app_client: TestClient):
    from app.db import init_db

    home = _home(app_client)
    app_client.post(f"/api/workspaces/{home}/folders", json={"name": "x"})
    con = sqlite3.connect(get_settings().db_path)
    con.execute("DROP INDEX uq_node_root_name")
    con.execute(
        "INSERT INTO nodes (workspace_id, parent_id, name, node_type, size_bytes, created_at, updated_at) "
        "VALUES (?, NULL, 'x', 'folder', 0, '2026-01-01', '2026-01-01')",
        (home,),
    )
    con.commit()
    con.close()
    init_db()
    names = [n["name"] for n in app_client.get(f"/api/workspaces/{home}/nodes").json()["items"]]
    assert len(names) == len(set(names)) == 2 and "x" in names


def test_bad_input_is_a_client_error_not_a_crash(app_client: TestClient):
    home = _home(app_client)
    folder = app_client.post(f"/api/workspaces/{home}/folders", json={"name": "p"}).json()["id"]
    node = app_client.post(f"/api/workspaces/{home}/upload", files=_files("a.dat")).json()[0]["id"]
    query = {"series": [{"series_id": "s", "node_id": folder}]}
    assert app_client.post("/api/plots/query", json=query).status_code == 400
    assert app_client.get(f"/api/nodes/{node}/table", params={"delimiter": "pipe"}).status_code == 422
    assert app_client.get(f"/api/nodes/{node}/table/stats", params={"has_header": "talvez"}).status_code == 422
    bad = app_client.post("/api/plots/projects", json={"workspace_id": home, "name": "p", "config": {"series": 5}})
    assert bad.status_code == 201
    assert app_client.post(
        "/api/plots/projects", json={"workspace_id": home, "name": "q", "config": {"series": ["x"]}}
    ).status_code == 201
    assert app_client.get("/api/plots/projects").status_code == 200
    long = {"username": "ana", "display_name": "Ana", "password": "ã" * 40}
    assert app_client.post("/api/users", json=long).status_code == 400


def test_preview_shares_the_point_budget_between_traces(app_client: TestClient):
    home = _home(app_client)
    body = "".join(f"{i} {i % 7}\n" for i in range(20000)).encode()
    ids = [
        app_client.post(f"/api/workspaces/{home}/upload", files=_files(f"r{i}.dat", body=body)).json()[0]["id"]
        for i in range(6)
    ]
    res = app_client.post("/api/plots/query", json={"series": [{"series_id": str(n), "node_id": n} for n in ids]})
    assert sum(len(s["x"]) for s in res.json()["series"].values()) <= 60_000


def test_table_stats_report_the_folder_path(app_client: TestClient):
    home = _home(app_client)
    res = app_client.post(
        f"/api/workspaces/{home}/upload",
        files=_files("rmsd.dat"),
        data={"relative_paths": '["300K/rep1/rmsd.dat"]'},
    )
    stats = app_client.get(f"/api/nodes/{res.json()[0]['id']}/table/stats").json()
    assert stats["path"] == "300K/rep1/rmsd.dat"


def test_large_data_is_compressed_but_downloads_are_not(app_client: TestClient):
    home = _home(app_client)
    body = "".join(f"{i} 1.5\n" for i in range(2000)).encode()
    node = app_client.post(f"/api/workspaces/{home}/upload", files=_files("a.dat", body=body)).json()[0]["id"]
    gzip = {"Accept-Encoding": "gzip"}
    query = app_client.post("/api/plots/query", json={"series": [{"series_id": "s", "node_id": node}]}, headers=gzip)
    assert query.headers.get("content-encoding") == "gzip"
    assert "content-encoding" not in app_client.get(f"/api/nodes/{node}/download", headers=gzip).headers
