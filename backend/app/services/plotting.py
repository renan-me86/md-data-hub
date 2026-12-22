from typing import Any
import numpy as np
from fastapi import HTTPException
import polars as pl
from sqlalchemy.orm import Session

from app.models import Node, User
from app.permissions import require_node_access
from app.services.tabular import parse_tabular_file
from app.storage import get_blob_path

PREVIEW_MAX_POINTS = 15_000
PREVIEW_MAX_TOTAL_VERTICES = 60_000
PREVIEW_MIN_POINTS_PER_TRACE = 2_000
EXPORT_MAX_TOTAL_VERTICES = 50_000


def lttb_downsample_indices(x: np.ndarray, y: np.ndarray, threshold: int) -> np.ndarray:
    n = len(x)
    if threshold >= n or threshold <= 2:
        return np.arange(n, dtype=np.int64)

    sampled = np.empty(threshold, dtype=np.int64)
    sampled[0] = 0
    sampled[threshold - 1] = n - 1

    bucket_size = (n - 2) / (threshold - 2)
    a = 0

    for i in range(threshold - 2):
        avg_start = int(np.floor((i + 1) * bucket_size)) + 1
        avg_end = int(np.floor((i + 2) * bucket_size)) + 1
        avg_end = min(avg_end, n)
        if avg_start >= avg_end:
            avg_x = x[min(avg_start, n - 1)]
            avg_y = y[min(avg_start, n - 1)]
        else:
            avg_x = float(np.mean(x[avg_start:avg_end]))
            avg_y = float(np.mean(y[avg_start:avg_end]))

        range_offs = int(np.floor(i * bucket_size)) + 1
        range_to = int(np.floor((i + 1) * bucket_size)) + 1
        range_to = min(max(range_to, range_offs + 1), n - 1)

        point_ax = x[a]
        point_ay = y[a]
        xs = x[range_offs:range_to]
        ys = y[range_offs:range_to]

        areas = np.abs((point_ax - avg_x) * (ys - point_ay) - (point_ax - xs) * (avg_y - point_ay))
        max_rel = int(np.argmax(areas))
        a = range_offs + max_rel
        sampled[i + 1] = a

    return sampled


def _extract_xy(
    df: pl.DataFrame,
    x_col: str | None,
    y_col: str | None,
    x_scale: float,
    x_offset: float,
    y_scale: float,
    y_offset: float,
    rolling_window: int,
) -> tuple[np.ndarray, np.ndarray, str, str]:
    if df.width == 0 or df.height == 0:
        return np.array([], dtype=float), np.array([], dtype=float), x_col or "X", y_col or "Y"

    cols = df.columns
    eff_x = x_col if (x_col and x_col in cols) else cols[0]
    eff_y = y_col if (y_col and y_col in cols) else (cols[1] if len(cols) > 1 else cols[0])

    x_series = df[eff_x].cast(pl.Float64, strict=False)
    y_series = df[eff_y].cast(pl.Float64, strict=False)

    valid_df = pl.DataFrame({"x": x_series, "y": y_series}).drop_nulls()
    if valid_df.height == 0:
        return np.array([], dtype=float), np.array([], dtype=float), eff_x, eff_y

    if rolling_window > 1 and valid_df.height >= 2:
        w = min(rolling_window, valid_df.height)
        valid_df = valid_df.with_columns(
            pl.col("y").rolling_mean(window_size=w, min_samples=1, center=True).alias("y")
        )

    x_arr = valid_df["x"].to_numpy().astype(float) * x_scale + x_offset
    y_arr = valid_df["y"].to_numpy().astype(float) * y_scale + y_offset
    mask = np.isfinite(x_arr) & np.isfinite(y_arr)
    return x_arr[mask], y_arr[mask], eff_x, eff_y


def _compute_distribution(y: np.ndarray, bins: int = 30) -> tuple[dict[str, Any], dict[str, Any], list[float]]:
    if len(y) == 0:
        return (
            {"edges": [], "centers": [], "counts": [], "density": []},
            {"count": 0, "min": None, "q1": None, "median": None, "q3": None, "max": None, "mean": None, "std": None},
            [],
        )
    safe_bins = max(2, min(bins, 200))
    counts, edges = np.histogram(y, bins=safe_bins)
    densities, _ = np.histogram(y, bins=edges, density=True)
    centers = 0.5 * (edges[:-1] + edges[1:])
    q1, med, q3 = np.percentile(y, [25, 50, 75])
    summary = {
        "count": int(len(y)),
        "min": float(np.min(y)),
        "q1": float(q1),
        "median": float(med),
        "q3": float(q3),
        "max": float(np.max(y)),
        "mean": float(np.mean(y)),
        "std": float(np.std(y, ddof=0)),
    }
    # Sample up to 4000 points deterministically for violin KDE rendering
    if len(y) <= 4000:
        sample = y.tolist()
    else:
        idx = np.linspace(0, len(y) - 1, 4000, dtype=np.int64)
        sample = y[idx].tolist()
    hist = {
        "edges": edges.tolist(),
        "centers": centers.tolist(),
        "counts": [int(c) for c in counts.tolist()],
        "density": [float(d) if np.isfinite(d) else 0.0 for d in densities.tolist()],
    }
    return hist, summary, sample


def query_plot_data(db: Session, user: User, payload: dict[str, Any]) -> dict[str, Any]:
    mode = payload.get("mode", "preview")
    series_reqs: list[dict[str, Any]] = payload.get("series") or []
    group_reqs: list[dict[str, Any]] = payload.get("groups") or []

    # Cache parsed files per (node_id, block_index) within this request
    parsed_cache: dict[tuple[int, int], Any] = {}
    node_cache: dict[int, Node] = {}

    raw_series_map: dict[str, dict[str, Any]] = {}
    total_line_points = 0
    line_series_ids: list[str] = []

    for req in series_reqs:
        sid = req["series_id"]
        nid = int(req["node_id"])
        block_index = int(req.get("block_index", 0))

        if nid not in node_cache:
            node, _, _ = require_node_access(db, user, nid, min_role="viewer")
            node_cache[nid] = node
        node = node_cache[nid]

        cache_key = (nid, block_index)
        if cache_key not in parsed_cache:
            if node.node_type != "file" or not node.storage_key:
                raise HTTPException(status_code=400, detail=f"'{node.name}' nao e um arquivo")
            blob = get_blob_path(node.storage_key)
            parsed_cache[cache_key] = parse_tabular_file(
                blob,
                saved_config_json=node.parse_config_json,
                block_index=block_index,
            )
        parsed = parsed_cache[cache_key]

        x_arr, y_arr, eff_x, eff_y = _extract_xy(
            parsed.df,
            req.get("x_col"),
            req.get("y_col"),
            float(req.get("x_scale", 1.0)),
            float(req.get("x_offset", 0.0)),
            float(req.get("y_scale", 1.0)),
            float(req.get("y_offset", 0.0)),
            int(req.get("rolling_window", 1)),
        )

        chart_type = req.get("chart_type", "line")
        raw_series_map[sid] = {
            "req": req,
            "node_name": node.name,
            "x": x_arr,
            "y": y_arr,
            "x_col": eff_x,
            "y_col": eff_y,
            "columns": [{"key": c, "label": parsed.column_labels.get(c, c)} for c in parsed.df.columns],
            "blocks": [{"index": b.index, "label": b.label, "row_count": b.row_count} for b in parsed.blocks],
            "metadata": parsed.metadata,
            "chart_type": chart_type,
        }
        if chart_type in {"line", "markers", "scatter", "area"}:
            total_line_points += len(x_arr)
            line_series_ids.append(sid)

    enabled_group_reqs = {
        g["group_id"]: g for g in group_reqs if g.get("enabled", True)
    }
    # Compute replica groups on 100% raw data BEFORE downsampling
    raw_groups: dict[str, dict[str, Any]] = {}
    for gid, greq in enabled_group_reqs.items():
        members = [
            (sid, data)
            for sid, data in raw_series_map.items()
            if data["req"].get("group_id") == gid and len(data["x"]) > 0
        ]
        if not members:
            continue

        g_mode = greq.get("mode", "mean_sd")
        if g_mode == "concat":
            shift_x = bool(greq.get("concat_shift_x", True))
            seg_list: list[dict[str, Any]] = []
            boundaries: list[dict[str, Any]] = []
            all_x: list[np.ndarray] = []
            all_y: list[np.ndarray] = []
            prev_end: float | None = None
            prev_step = 0.0

            for idx, (sid, m) in enumerate(members):
                mx = m["x"].copy()
                my = m["y"].copy()
                if idx > 0 and prev_end is not None:
                    if shift_x:
                        # Réplica que começa em t=0: esse ponto é o próprio instante final da anterior.
                        # Que começa em 1 passo (frames do cpptraj) ou num tempo absoluto: entra um passo depois.
                        step = float(mx[1] - mx[0]) if len(mx) > 1 else prev_step
                        first = float(mx[0])
                        gap = first if 0.0 <= first <= step * (1 + 1e-6) else step
                        offset = prev_end + gap - first
                        mx = mx + offset
                    boundaries.append(
                        {
                            "x": float(mx[0]),
                            "series_id": sid,
                            "label": m["node_name"],
                        }
                    )
                prev_end = float(mx[-1])
                if len(mx) > 1:
                    prev_step = float(mx[-1] - mx[-2])
                seg_list.append({"series_id": sid, "x": mx, "y": my})
                all_x.append(mx)
                all_y.append(my)

            concat_x = np.concatenate(all_x)
            concat_y = np.concatenate(all_y)
            raw_groups[gid] = {
                "mode": "concat",
                "x": concat_x,
                "y": concat_y,
                "segments": seg_list,
                "boundaries": boundaries,
                "interpolated": False,
                "replica_count": len(members),
            }
            total_line_points += len(concat_x)
            continue

        x0 = members[0][1]["x"]
        aligned = all(
            len(m["x"]) == len(x0) and np.allclose(m["x"], x0, rtol=1e-6, atol=1e-9)
            for _, m in members[1:]
        )

        if aligned:
            grid_x = x0
            y_stack = np.vstack([m["y"] for _, m in members])
            interpolated = False
            truncated = False
        else:
            sorted_members = []
            for _, m in members:
                order = np.argsort(m["x"])
                sorted_members.append((m["x"][order], m["y"][order]))
            x_min = max(float(mx[0]) for mx, _ in sorted_members)
            x_max = min(float(mx[-1]) for mx, _ in sorted_members)
            if x_min > x_max:
                # interpolar aqui inventaria valores fora da faixa medida de cada réplica
                raise HTTPException(
                    status_code=400,
                    detail=f"Grupo '{gid}': as séries não se sobrepõem no eixo X, então não há média ± DP. "
                    "Use 'Continuar curva' ou separe os grupos.",
                )
            grid_len = min(
                max(len(mx) for mx, _ in sorted_members),
                PREVIEW_MAX_POINTS if mode == "preview" else EXPORT_MAX_TOTAL_VERTICES,
            )
            grid_len = max(grid_len, 2)
            grid_x = np.linspace(x_min, x_max, grid_len)
            y_stack = np.vstack([np.interp(grid_x, mx, my) for mx, my in sorted_members])
            interpolated = True
            # pontos fora da interseção ficam de fora da média: o usuário precisa saber
            truncated = any(mx[0] < x_min or mx[-1] > x_max for mx, _ in sorted_members)

        mean_arr = np.mean(y_stack, axis=0)
        sd_arr = np.std(y_stack, axis=0, ddof=0)
        raw_groups[gid] = {
            "mode": "mean_sd",
            "x": grid_x,
            "mean": mean_arr,
            "sd": sd_arr,
            "interpolated": interpolated,
            "truncated": truncated,
            "replica_count": len(members),
        }
        total_line_points += len(grid_x)

    # Determine per-trace budget
    total_traces = max(1, len(line_series_ids) + len(raw_groups))
    if mode == "export":
        if total_line_points <= EXPORT_MAX_TOTAL_VERTICES:
            budget_per_trace = EXPORT_MAX_TOTAL_VERTICES + 1
        else:
            budget_per_trace = max(500, EXPORT_MAX_TOTAL_VERTICES // total_traces)
    else:
        # muitas réplicas juntas deixam a prévia lenta: o total é repartido entre as curvas
        budget_per_trace = min(PREVIEW_MAX_POINTS, max(PREVIEW_MIN_POINTS_PER_TRACE, PREVIEW_MAX_TOTAL_VERTICES // total_traces))

    out_series: dict[str, Any] = {}
    any_downsampled = False

    for sid, data in raw_series_map.items():
        x_arr: np.ndarray = data["x"]
        y_arr: np.ndarray = data["y"]
        chart_type = data["chart_type"]
        raw_count = int(len(x_arr))

        entry: dict[str, Any] = {
            "node_name": data["node_name"],
            "x_col": data["x_col"],
            "y_col": data["y_col"],
            "columns": data["columns"],
            "blocks": data["blocks"],
            "metadata": data["metadata"],
            "raw_point_count": raw_count,
            "downsampled": False,
        }

        if chart_type in {"histogram", "box", "violin"}:
            bins = int(data["req"].get("histogram_bins", 30))
            hist, summary, sample = _compute_distribution(y_arr, bins=bins)
            entry["histogram"] = hist
            entry["summary"] = summary
            entry["sample_y"] = sample
            entry["x"] = []
            entry["y"] = []
        else:
            if raw_count > budget_per_trace:
                idx = lttb_downsample_indices(x_arr, y_arr, budget_per_trace)
                entry["x"] = x_arr[idx].tolist()
                entry["y"] = y_arr[idx].tolist()
                entry["downsampled"] = True
                any_downsampled = True
            else:
                entry["x"] = x_arr.tolist()
                entry["y"] = y_arr.tolist()

        out_series[sid] = entry

    out_groups: dict[str, Any] = {}
    for gid, gdata in raw_groups.items():
        if gdata.get("mode") == "concat":
            cx = gdata["x"]
            cy = gdata["y"]
            raw_count = int(len(cx))
            downsampled = False
            if raw_count > budget_per_trace:
                idx = lttb_downsample_indices(cx, cy, budget_per_trace)
                cx = cx[idx]
                cy = cy[idx]
                downsampled = True
                any_downsampled = True

            seg_budget = max(200, budget_per_trace // max(1, len(gdata["segments"])))
            out_segments = []
            for seg in gdata["segments"]:
                sx = seg["x"]
                sy = seg["y"]
                if len(sx) > seg_budget:
                    s_idx = lttb_downsample_indices(sx, sy, seg_budget)
                    sx = sx[s_idx]
                    sy = sy[s_idx]
                    downsampled = True
                    any_downsampled = True
                out_segments.append(
                    {"series_id": seg["series_id"], "x": sx.tolist(), "y": sy.tolist()}
                )

            out_groups[gid] = {
                "mode": "concat",
                "x": cx.tolist(),
                "y": cy.tolist(),
                "mean": [],
                "sd": [],
                "upper": [],
                "lower": [],
                "boundaries": gdata["boundaries"],
                "segments": out_segments,
                "interpolated": False,
                "replica_count": gdata["replica_count"],
                "raw_point_count": raw_count,
                "downsampled": downsampled,
            }
            continue

        gx = gdata["x"]
        gm = gdata["mean"]
        gs = gdata["sd"]
        raw_count = int(len(gx))
        downsampled = False
        if raw_count > budget_per_trace:
            idx = lttb_downsample_indices(gx, gm, budget_per_trace)
            gx = gx[idx]
            gm = gm[idx]
            gs = gs[idx]
            downsampled = True
            any_downsampled = True

        out_groups[gid] = {
            "mode": "mean_sd",
            "x": gx.tolist(),
            "y": [],
            "mean": gm.tolist(),
            "sd": gs.tolist(),
            "upper": (gm + gs).tolist(),
            "lower": (gm - gs).tolist(),
            "boundaries": [],
            "segments": [],
            "interpolated": gdata["interpolated"],
            "truncated": gdata.get("truncated", False),
            "replica_count": gdata["replica_count"],
            "raw_point_count": raw_count,
            "downsampled": downsampled,
        }

    return {
        "mode": mode,
        "any_downsampled": any_downsampled,
        "series": out_series,
        "groups": out_groups,
    }
