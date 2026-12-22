"""Cache de leitura em data/cache (item 4.1 da revisão de 2026-12-22)."""
import shutil

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.services import table_cache
from tests.conftest import login_as


@pytest.fixture()
def table(app_client: TestClient, monkeypatch):
    monkeypatch.setattr(table_cache, "CACHE_MIN_BYTES", 0)
    home = login_as(app_client, "admin", "admin123").json()["home_workspace_id"]
    body = b"#Frame RMSD\n1 0.5\n2 1.5\n3 2.5\n"
    node = app_client.post(
        f"/api/workspaces/{home}/upload", files=[("files", ("r.dat", body, "text/plain"))]
    ).json()[0]["id"]

    calls = []
    real = table_cache.parse_tabular_file
    monkeypatch.setattr(table_cache, "parse_tabular_file", lambda *a, **k: calls.append(1) or real(*a, **k))
    return app_client, node, calls


def _rows(client: TestClient, node: int):
    return client.get(f"/api/nodes/{node}/table").json()


def _cache_files():
    return sorted((get_settings().data_path / "cache").rglob("*.parquet"))


def test_file_is_parsed_once_for_table_and_plot(table):
    client, node, calls = table
    first = _rows(client, node)
    assert _rows(client, node) == first
    plot = client.post("/api/plots/query", json={"series": [{"series_id": "s", "node_id": node}]}).json()
    assert plot["series"]["s"]["y"] == [0.5, 1.5, 2.5]
    assert client.get(f"/api/nodes/{node}/table/stats").json()["total_rows"] == 3
    assert len(calls) == 1 and len(_cache_files()) == 1


def test_reading_config_reparses_but_labels_do_not(table):
    client, node, calls = table
    _rows(client, node)
    client.put(f"/api/nodes/{node}/table/config", json={"column_labels": {"RMSD": "Desvio"}})
    assert [c["label"] for c in _rows(client, node)["columns"]] == ["Frame", "Desvio"]
    assert len(calls) == 1
    client.put(f"/api/nodes/{node}/table/config", json={"skip_rows": 2})
    assert _rows(client, node)["total_rows"] == 2
    assert len(calls) == 2


def test_broken_or_missing_cache_falls_back_to_the_original(table):
    client, node, calls = table
    expected = _rows(client, node)
    _cache_files()[0].write_bytes(b"lixo")
    assert _rows(client, node) == expected
    shutil.rmtree(get_settings().data_path / "cache")
    assert _rows(client, node) == expected
    assert len(calls) == 3


def test_deleting_the_file_removes_its_cache(table):
    client, node, _ = table
    _rows(client, node)
    client.delete(f"/api/nodes/{node}")
    assert _cache_files() == []
