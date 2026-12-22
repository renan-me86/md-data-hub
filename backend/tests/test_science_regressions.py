"""Regressões da revisão de 2026-12-22 (fase 1: resultados científicos corretos)."""
from fastapi.testclient import TestClient

from app.services.tabular import parse_tabular_file
from tests.conftest import login_as


def _parse(tmp_path, content: str, name: str = "f.dat"):
    p = tmp_path / name
    p.write_text(content, encoding="utf-8")
    return parse_tabular_file(p)


def test_decimals_after_10k_integer_rows_are_kept(tmp_path):
    rows = "".join(f"{i} 0\n" for i in range(1, 10001)) + "10001 1.5\n10002 2.5\n"
    df = _parse(tmp_path, "#Frame v\n" + rows).df
    assert df["v"].null_count() == 0
    assert df["v"].to_list()[-2:] == [1.5, 2.5]


def test_csv_with_decimals_after_10k_integer_rows(tmp_path):
    rows = "".join(f"{i},0\n" for i in range(1, 10001)) + "10001,1.5\n"
    df = _parse(tmp_path, "a,v\n" + rows, "f.csv").df
    assert df["v"].to_list()[-1] == 1.5


def test_lowercase_nan_does_not_turn_column_into_text(tmp_path):
    df = _parse(tmp_path, "#Frame v\n1 1.0\n2 nan\n3 -nan\n4 3.0\n").df
    assert df["v"].dtype.is_numeric()
    assert df["v"].drop_nulls().to_list() == [1.0, 3.0]


def test_semicolon_csv_with_decimal_comma(tmp_path):
    df = _parse(tmp_path, "tempo;rmsd\n0,5;1,25\n1,0;2\n", "f.csv").df
    assert df.columns == ["tempo", "rmsd"]
    assert df["tempo"].to_list() == [0.5, 1.0]
    assert df["rmsd"].to_list() == [1.25, 2.0]


def test_duplicated_headers_never_drop_a_column(tmp_path):
    df = _parse(tmp_path, "a,a,a_2\n1,2,3\n", "f.csv").df
    assert df.width == 3
    assert len(set(df.columns)) == 3
    assert df.row(0) == (1, 2, 3)


def _upload(client: TestClient, ws_id: int, name: str, xs: list[int]) -> int:
    content = ("#Frame RMSD\n" + "".join(f"{x} 1.0\n" for x in xs)).encode()
    res = client.post(f"/api/workspaces/{ws_id}/upload", files=[("files", (name, content, "text/plain"))])
    assert res.status_code == 201
    return res.json()[0]["id"]


def _query(client: TestClient, ids: list[int], mode: str):
    return client.post(
        "/api/plots/query",
        json={
            "mode": "preview",
            "series": [{"series_id": f"s{i}", "node_id": n, "group_id": "g"} for i, n in enumerate(ids)],
            "groups": [{"group_id": "g", "enabled": True, "mode": mode, "concat_shift_x": True}],
        },
    )


def test_concat_does_not_repeat_the_seam_time(app_client: TestClient):
    home = login_as(app_client, "admin", "admin123").json()["home_workspace_id"]
    ids = [_upload(app_client, home, f"r{i}.dat", [1, 2, 3]) for i in range(2)]
    g = _query(app_client, ids, "concat").json()["groups"]["g"]
    assert g["x"] == [1, 2, 3, 4, 5, 6]
    assert g["boundaries"][0]["x"] == 4


def test_mean_sd_refuses_series_without_x_overlap(app_client: TestClient):
    home = login_as(app_client, "admin", "admin123").json()["home_workspace_id"]
    ids = [_upload(app_client, home, "a.dat", [0, 1, 2]), _upload(app_client, home, "b.dat", [10, 11, 12])]
    res = _query(app_client, ids, "mean_sd")
    assert res.status_code == 400
    assert "sobrepõem" in res.json()["detail"]


def test_mean_sd_reports_when_partial_overlap_drops_data(app_client: TestClient):
    home = login_as(app_client, "admin", "admin123").json()["home_workspace_id"]
    full = _upload(app_client, home, "full.dat", [0, 1, 2, 3, 4])
    short = _upload(app_client, home, "short.dat", [0, 1, 2])
    assert _query(app_client, [full, short], "mean_sd").json()["groups"]["g"]["truncated"] is True
    same = _upload(app_client, home, "same.dat", [0, 1, 2, 3, 4])
    assert _query(app_client, [full, same], "mean_sd").json()["groups"]["g"]["truncated"] is False
