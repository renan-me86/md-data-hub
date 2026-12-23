import csv
import io
import json
import math
from typing import Any, Literal
from urllib.parse import quote
import polars as pl
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Node, User
from app.permissions import require_node_access, require_workspace_access
from app.routers.files import (
    _build_workspace_path_map,
    _find_sibling,
    _serialize_node,
    _validate_parent_folder,
    _validate_segment,
)
from app.security import get_current_user
from app.services.table_cache import load_table
from app.services.tabular import compute_column_stats
from app.storage import get_blob_path, save_blob_bytes

router = APIRouter(prefix="/api/nodes", tags=["tables"])

MAX_EDIT_ROWS = 50_000

Delimiter = Literal["auto", "whitespace", "comma", "semicolon", "tab"]
HeaderMode = Literal["auto", "true", "false"]


class UpdateTableConfigRequest(BaseModel):
    delimiter: Literal["auto", "whitespace", "comma", "semicolon", "tab"] | None = None
    skip_rows: int | None = Field(default=None, ge=0, le=10000)
    has_header: Literal["auto", "true", "false"] | None = None
    comment_chars: list[str] | None = None
    column_labels: dict[str, str] | None = None


class SaveTableCopyRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    format: Literal["csv", "tsv", "dat"] = "csv"
    target_workspace_id: int | None = None
    target_parent_id: int | None = None
    columns: list[str] = Field(min_length=1)
    rows: list[list[Any]] = Field(default_factory=list)


def _load_parsed(
    node: Node,
    block_index: int = 0,
    delimiter: str | None = None,
    skip_rows: int | None = None,
    has_header: str | None = None,
):
    if node.node_type != "file" or not node.storage_key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Item nao e um arquivo")
    blob = get_blob_path(node.storage_key)
    if not blob.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Arquivo fisico ausente")
    overrides = {
        "delimiter": delimiter,
        "skip_rows": skip_rows,
        "has_header": has_header,
    }
    return load_table(blob, saved_config_json=node.parse_config_json, overrides=overrides, block_index=block_index)


@router.get("/{node_id}/table/stats")
def get_table_stats(
    node_id: int,
    block_index: int = Query(default=0, ge=0),
    delimiter: Delimiter | None = Query(default=None),
    skip_rows: int | None = Query(default=None, ge=0),
    has_header: HeaderMode | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, role = require_node_access(db, user, node_id, min_role="viewer")
    parsed = _load_parsed(node, block_index=block_index, delimiter=delimiter, skip_rows=skip_rows, has_header=has_header)
    return {
        "node_id": node.id,
        "name": node.name,
        "path": _build_workspace_path_map(db, node.workspace_id).get(node.id, node.name),
        "workspace_id": node.workspace_id,
        "can_edit": role in {"editor", "owner"} and parsed.df.height <= MAX_EDIT_ROWS,
        "total_rows": parsed.df.height,
        "block_index": parsed.block_index,
        "blocks": [{"index": b.index, "label": b.label, "row_count": b.row_count} for b in parsed.blocks],
        "metadata": parsed.metadata,
        "parse_config": parsed.effective_config,
        "columns": compute_column_stats(parsed),
    }


@router.get("/{node_id}/table")
def get_table_rows(
    node_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=200, ge=1, le=5000),
    block_index: int = Query(default=0, ge=0),
    sort_col: str | None = Query(default=None),
    sort_dir: Literal["asc", "desc"] = Query(default="asc"),
    filter_col: str | None = Query(default=None),
    filter_val: str | None = Query(default=None),
    delimiter: Delimiter | None = Query(default=None),
    skip_rows: int | None = Query(default=None, ge=0),
    has_header: HeaderMode | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, _ = require_node_access(db, user, node_id, min_role="viewer")
    parsed = _load_parsed(node, block_index=block_index, delimiter=delimiter, skip_rows=skip_rows, has_header=has_header)
    df = parsed.df

    if filter_col and filter_val is not None and filter_val.strip() != "" and filter_col in df.columns:
        needle = filter_val.strip()
        df = df.filter(pl.col(filter_col).cast(pl.Utf8).str.contains(needle, literal=True))

    filtered_total = df.height

    if sort_col and sort_col in df.columns:
        df = df.sort(sort_col, descending=(sort_dir == "desc"), nulls_last=True)

    offset = (page - 1) * page_size
    page_df = df.slice(offset, page_size)
    safe_rows = [
        {k: (None if isinstance(v, float) and not math.isfinite(v) else v) for k, v in row.items()}
        for row in page_df.to_dicts()
    ]

    return {
        "node_id": node.id,
        "page": page,
        "page_size": page_size,
        "total_rows": filtered_total,
        "columns": [{"key": c, "label": parsed.column_labels.get(c, c)} for c in df.columns],
        "rows": safe_rows,
    }


@router.put("/{node_id}/table/config")
def update_table_config(
    node_id: int,
    payload: UpdateTableConfigRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, _ = require_node_access(db, user, node_id, min_role="editor")
    existing: dict[str, Any] = {}
    if node.parse_config_json:
        try:
            existing = json.loads(node.parse_config_json)
        except Exception:
            existing = {}

    updates = payload.model_dump(exclude_none=True)
    if "column_labels" in updates:
        merged_labels = dict(existing.get("column_labels") or {})
        merged_labels.update(updates["column_labels"])
        updates["column_labels"] = merged_labels
    existing.update(updates)
    node.parse_config_json = json.dumps(existing, ensure_ascii=False)
    db.commit()
    return {"ok": True, "parse_config": existing}


@router.post("/{node_id}/table/save-copy", status_code=status.HTTP_201_CREATED)
def save_table_copy(
    node_id: int,
    payload: SaveTableCopyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    source_node, _, _ = require_node_access(db, user, node_id, min_role="viewer")
    target_ws_id = payload.target_workspace_id or source_node.workspace_id
    target_parent_id = payload.target_parent_id if payload.target_workspace_id is not None else source_node.parent_id
    require_workspace_access(db, user, target_ws_id, min_role="editor")
    _validate_parent_folder(db, target_ws_id, target_parent_id)

    if len(payload.rows) > MAX_EDIT_ROWS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Edicao direta suporta no maximo {MAX_EDIT_ROWS} linhas",
        )

    filename = _validate_segment(payload.filename)
    if _find_sibling(db, target_ws_id, target_parent_id, filename) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ja existe um arquivo com este nome na pasta de destino")

    out = io.StringIO()
    if payload.format == "csv":
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(payload.columns)
        for row in payload.rows:
            writer.writerow(row)
        mime = "text/csv"
    elif payload.format == "tsv":
        writer = csv.writer(out, delimiter="\t", lineterminator="\n")
        writer.writerow(payload.columns)
        for row in payload.rows:
            writer.writerow(row)
        mime = "text/tab-separated-values"
    else:
        out.write("#" + "\t".join(str(c) for c in payload.columns) + "\n")
        for row in payload.rows:
            out.write("\t".join("" if v is None else str(v) for v in row) + "\n")
        mime = "text/plain"

    storage_key, size_bytes = save_blob_bytes(out.getvalue().encode("utf-8"))
    new_node = Node(
        workspace_id=target_ws_id,
        parent_id=target_parent_id,
        name=filename,
        node_type="file",
        storage_key=storage_key,
        size_bytes=size_bytes,
        mime_type=mime,
        created_by=user.id,
    )
    db.add(new_node)
    db.commit()
    db.refresh(new_node)
    path_map = _build_workspace_path_map(db, target_ws_id)
    return _serialize_node(new_node, path_map)


@router.get("/{node_id}/table/export")
def export_table(
    node_id: int,
    fmt: Literal["csv", "tsv"] = Query(default="csv"),
    block_index: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, _ = require_node_access(db, user, node_id, min_role="viewer")
    parsed = _load_parsed(node, block_index=block_index)
    df = parsed.df
    rename_map = {c: parsed.column_labels[c] for c in df.columns if c in parsed.column_labels and parsed.column_labels[c] != c}
    if rename_map:
        df = df.rename(rename_map)
    sep = "," if fmt == "csv" else "\t"
    content = df.write_csv(separator=sep).encode("utf-8")
    stem = node.name.rsplit(".", 1)[0] if "." in node.name else node.name
    full_name = f"{stem}.{fmt}"
    ascii_fallback = full_name.encode("ascii", "ignore").decode("ascii").replace('"', "_") or f"tabela.{fmt}"
    encoded_utf8 = quote(full_name)
    media = "text/csv" if fmt == "csv" else "text/tab-separated-values"
    return StreamingResponse(
        io.BytesIO(content),
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded_utf8}'
        },
    )
