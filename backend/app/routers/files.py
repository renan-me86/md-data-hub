from datetime import datetime
import json
import mimetypes
import os
import tempfile
import zipfile
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask
from starlette.datastructures import UploadFile

from app.config import get_settings
from app.db import get_db
from app.models import Node, User
from app.permissions import require_node_access, require_workspace_access
from app.security import get_current_user
from app.storage import (
    copy_blob,
    delete_blob_if_unreferenced,
    get_blob_path,
    save_blob_from_stream,
)

router = APIRouter(tags=["files"])

TABULAR_EXTENSIONS = {".dat", ".xvg", ".csv", ".tsv", ".txt", ".out"}


class NodeItem(BaseModel):
    id: int
    workspace_id: int
    parent_id: int | None
    name: str
    node_type: str
    size_bytes: int
    mime_type: str | None
    is_tabular: bool
    path: str
    created_at: datetime
    updated_at: datetime


class BreadcrumbItem(BaseModel):
    id: int
    name: str


class NodeListResponse(BaseModel):
    workspace_id: int
    parent_id: int | None
    breadcrumbs: list[BreadcrumbItem]
    items: list[NodeItem]


class CreateFolderRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    parent_id: int | None = None


class UpdateNodeRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    parent_id: int | None = None
    move: bool = False


class CopyNodeRequest(BaseModel):
    target_workspace_id: int
    target_parent_id: int | None = None


class DownloadZipRequest(BaseModel):
    node_ids: list[int] = Field(min_length=1)


def _validate_segment(name: str) -> str:
    cleaned = name.strip()
    if not cleaned or cleaned in {".", ".."} or "/" in cleaned or "\\" in cleaned or "\x00" in cleaned:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Nome invalido: {name!r}")
    return cleaned


def _parse_relative_path(raw: str) -> list[str]:
    normalized = raw.replace("\\", "/").strip()
    if not normalized or normalized.startswith("/") or ":" in normalized.split("/")[0]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Caminho relativo invalido: {raw!r}")
    parts = [p for p in normalized.split("/") if p != ""]
    if not parts:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Caminho relativo vazio")
    return [_validate_segment(p) for p in parts]


def _is_tabular_name(name: str) -> bool:
    lower = name.lower()
    return any(lower.endswith(ext) for ext in TABULAR_EXTENSIONS)


def _find_sibling(db: Session, workspace_id: int, parent_id: int | None, name: str, exclude_id: int | None = None) -> Node | None:
    stmt = select(Node).where(
        Node.workspace_id == workspace_id,
        Node.name == name,
        Node.parent_id.is_(None) if parent_id is None else Node.parent_id == parent_id,
    )
    if exclude_id is not None:
        stmt = stmt.where(Node.id != exclude_id)
    return db.scalar(stmt)


def _free_name(db: Session, workspace_id: int, parent_id: int | None, filename: str) -> str:
    """rmsd.dat -> rmsd (2).dat, para um envio nunca apagar dado bruto sem pedido explícito."""
    stem, dot, ext = filename.rpartition(".")
    if not stem:
        stem, dot, ext = filename, "", ""
    candidate, n = filename, 1
    while _find_sibling(db, workspace_id, parent_id, candidate) is not None:
        n += 1
        candidate = f"{stem} ({n}){dot}{ext}"
    return candidate


def _validate_parent_folder(db: Session, workspace_id: int, parent_id: int | None) -> Node | None:
    if parent_id is None:
        return None
    parent = db.get(Node, parent_id)
    if parent is None or parent.workspace_id != workspace_id or parent.node_type != "folder":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pasta de destino invalida")
    return parent


def _build_workspace_path_map(db: Session, workspace_id: int) -> dict[int, str]:
    nodes = db.scalars(select(Node).where(Node.workspace_id == workspace_id)).all()
    by_id = {n.id: n for n in nodes}
    cache: dict[int, str] = {}

    def resolve(nid: int) -> str:
        if nid in cache:
            return cache[nid]
        node = by_id[nid]
        if node.parent_id is None or node.parent_id not in by_id:
            cache[nid] = node.name
        else:
            cache[nid] = f"{resolve(node.parent_id)}/{node.name}"
        return cache[nid]

    for nid in by_id:
        resolve(nid)
    return cache


def _serialize_node(node: Node, path_map: dict[int, str]) -> NodeItem:
    return NodeItem(
        id=node.id,
        workspace_id=node.workspace_id,
        parent_id=node.parent_id,
        name=node.name,
        node_type=node.node_type,
        size_bytes=node.size_bytes,
        mime_type=node.mime_type,
        is_tabular=node.node_type == "file" and _is_tabular_name(node.name),
        path=path_map.get(node.id, node.name),
        created_at=node.created_at,
        updated_at=node.updated_at,
    )


def _build_breadcrumbs(db: Session, workspace_id: int, parent_id: int | None) -> list[BreadcrumbItem]:
    crumbs: list[BreadcrumbItem] = []
    curr = parent_id
    visited: set[int] = set()
    while curr is not None and curr not in visited:
        visited.add(curr)
        folder = db.get(Node, curr)
        if folder is None or folder.workspace_id != workspace_id:
            break
        crumbs.append(BreadcrumbItem(id=folder.id, name=folder.name))
        curr = folder.parent_id
    crumbs.reverse()
    return crumbs


def _collect_subtree_nodes(db: Session, root: Node) -> list[Node]:
    result = [root]
    queue = [root.id]
    while queue:
        pid = queue.pop(0)
        children = db.scalars(
            select(Node).where(Node.workspace_id == root.workspace_id, Node.parent_id == pid)
        ).all()
        for child in children:
            result.append(child)
            if child.node_type == "folder":
                queue.append(child.id)
    return result


@router.get("/api/workspaces/{workspace_id}/nodes", response_model=NodeListResponse)
def list_nodes(
    workspace_id: int,
    parent_id: int | None = Query(default=None),
    q: str | None = Query(default=None),
    tabular_only: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_workspace_access(db, user, workspace_id, min_role="viewer")
    path_map = _build_workspace_path_map(db, workspace_id)

    if q and q.strip():
        needle = q.strip().lower()
        all_nodes = db.scalars(select(Node).where(Node.workspace_id == workspace_id)).all()
        filtered = [
            n
            for n in all_nodes
            if needle in path_map.get(n.id, n.name).lower()
            and (not tabular_only or (n.node_type == "file" and _is_tabular_name(n.name)))
        ]
        filtered.sort(key=lambda n: (0 if n.node_type == "folder" else 1, path_map.get(n.id, n.name).lower()))
        return NodeListResponse(
            workspace_id=workspace_id,
            parent_id=None,
            breadcrumbs=[],
            items=[_serialize_node(n, path_map) for n in filtered],
        )

    if parent_id is not None:
        _validate_parent_folder(db, workspace_id, parent_id)

    stmt = select(Node).where(
        Node.workspace_id == workspace_id,
        Node.parent_id.is_(None) if parent_id is None else Node.parent_id == parent_id,
    )
    children = db.scalars(stmt).all()
    if tabular_only:
        children = [n for n in children if n.node_type == "folder" or _is_tabular_name(n.name)]
    children.sort(key=lambda n: (0 if n.node_type == "folder" else 1, n.name.lower()))

    return NodeListResponse(
        workspace_id=workspace_id,
        parent_id=parent_id,
        breadcrumbs=_build_breadcrumbs(db, workspace_id, parent_id),
        items=[_serialize_node(n, path_map) for n in children],
    )


@router.post("/api/workspaces/{workspace_id}/folders", response_model=NodeItem, status_code=status.HTTP_201_CREATED)
def create_folder(
    workspace_id: int,
    payload: CreateFolderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_workspace_access(db, user, workspace_id, min_role="editor")
    _validate_parent_folder(db, workspace_id, payload.parent_id)
    name = _validate_segment(payload.name)

    if _find_sibling(db, workspace_id, payload.parent_id, name) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ja existe um item com este nome nesta pasta")

    folder = Node(
        workspace_id=workspace_id,
        parent_id=payload.parent_id,
        name=name,
        node_type="folder",
        size_bytes=0,
        created_by=user.id,
    )
    db.add(folder)
    db.commit()
    db.refresh(folder)
    path_map = _build_workspace_path_map(db, workspace_id)
    return _serialize_node(folder, path_map)


MAX_FILES_PER_UPLOAD = 20_000


@router.post("/api/workspaces/{workspace_id}/upload", response_model=list[NodeItem], status_code=status.HTTP_201_CREATED)
async def upload_files(
    workspace_id: int,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Sem parâmetros File()/Form(): login, permissão e tamanho são conferidos antes de o corpo ser lido
    require_workspace_access(db, user, workspace_id, min_role="editor")
    settings = get_settings()
    length = request.headers.get("content-length", "")
    if not length.isdigit():
        raise HTTPException(status_code=status.HTTP_411_LENGTH_REQUIRED, detail="Envio sem tamanho declarado")
    if int(length) > settings.max_request_mb * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Envio excede o limite de {settings.max_request_mb} MB; envie em partes",
        )

    async with request.form(max_files=MAX_FILES_PER_UPLOAD, max_fields=10) as form:
        files = [f for f in form.getlist("files") if isinstance(f, UploadFile)]
        if not files:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Nenhum arquivo enviado")
        on_conflict = form.get("on_conflict") or "rename"
        raw_parent = form.get("parent_id")
        if on_conflict not in ("rename", "replace") or (raw_parent and not str(raw_parent).isdigit()):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Parametros de envio invalidos")
        return await run_in_threadpool(
            _store_upload,
            db,
            user,
            workspace_id,
            files,
            int(str(raw_parent)) if raw_parent else None,
            form.get("relative_paths"),
            on_conflict,
        )


def _store_upload(
    db: Session,
    user: User,
    workspace_id: int,
    files: list[UploadFile],
    parent_id: int | None,
    relative_paths: str | None,
    on_conflict: str,
) -> list[NodeItem]:
    _validate_parent_folder(db, workspace_id, parent_id)

    parsed_rel_paths: list[str] | None = None
    if relative_paths:
        try:
            parsed_rel_paths = json.loads(relative_paths)
            if not isinstance(parsed_rel_paths, list) or len(parsed_rel_paths) != len(files):
                raise ValueError("length mismatch")
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="relative_paths deve ser um array JSON com o mesmo tamanho de files",
            ) from exc

    created_nodes: list[Node] = []
    old_blobs_to_check: list[str] = []

    new_keys: list[str] = []
    try:
        for idx, up in enumerate(files):
            raw_rel = parsed_rel_paths[idx] if parsed_rel_paths else (up.filename or f"arquivo_{idx}")
            segments = _parse_relative_path(raw_rel)
            folder_segments, filename = segments[:-1], segments[-1]

            curr_parent = parent_id
            for seg in folder_segments:
                existing_folder = _find_sibling(db, workspace_id, curr_parent, seg)
                if existing_folder is None:
                    existing_folder = Node(
                        workspace_id=workspace_id,
                        parent_id=curr_parent,
                        name=seg,
                        node_type="folder",
                        size_bytes=0,
                        created_by=user.id,
                    )
                    db.add(existing_folder)
                    db.flush()
                elif existing_folder.node_type != "folder":
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Conflito: '{seg}' ja existe como arquivo",
                    )
                curr_parent = existing_folder.id

            storage_key, size_bytes = save_blob_from_stream(up.file)
            new_keys.append(storage_key)
            mime_type = up.content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"

            existing_file = _find_sibling(db, workspace_id, curr_parent, filename)
            if existing_file is not None and existing_file.node_type == "file" and on_conflict == "rename":
                filename = _free_name(db, workspace_id, curr_parent, filename)
                existing_file = None
            if existing_file is not None:
                if existing_file.node_type != "file":
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Conflito: '{filename}' ja existe como pasta",
                    )
                if existing_file.storage_key:
                    old_blobs_to_check.append(existing_file.storage_key)
                existing_file.storage_key = storage_key
                existing_file.size_bytes = size_bytes
                existing_file.mime_type = mime_type
                existing_file.parse_config_json = None
                created_nodes.append(existing_file)
            else:
                node = Node(
                    workspace_id=workspace_id,
                    parent_id=curr_parent,
                    name=filename,
                    node_type="file",
                    storage_key=storage_key,
                    size_bytes=size_bytes,
                    mime_type=mime_type,
                    created_by=user.id,
                )
                db.add(node)
                db.flush()
                created_nodes.append(node)

        db.commit()
    except Exception:
        # o lote é tudo ou nada: sem isto os conteúdos já gravados ficariam órfãos no disco
        db.rollback()
        for key in new_keys:
            get_blob_path(key).unlink(missing_ok=True)
        raise
    for key in set(old_blobs_to_check):
        delete_blob_if_unreferenced(db, key)

    path_map = _build_workspace_path_map(db, workspace_id)
    return [_serialize_node(n, path_map) for n in created_nodes]


@router.get("/api/nodes/{node_id}/download")
def download_node(
    node_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, _ = require_node_access(db, user, node_id, min_role="viewer")
    if node.node_type != "file" or not node.storage_key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Use download-zip para baixar pastas")
    blob = get_blob_path(node.storage_key)
    if not blob.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Arquivo fisico nao encontrado")
    return FileResponse(
        path=str(blob),
        filename=node.name,
        media_type=node.mime_type or "application/octet-stream",
    )


@router.post("/api/nodes/download-zip")
def download_zip(
    payload: DownloadZipRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    authorized_nodes: list[Node] = []
    for nid in payload.node_ids:
        node, _, _ = require_node_access(db, user, nid, min_role="viewer")
        authorized_nodes.append(node)

    tmp_dir = get_settings().data_path / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    handle, tmp_name = tempfile.mkstemp(dir=tmp_dir, suffix=".zip")
    os.close(handle)
    used_arcnames: set[str] = set()

    def unique_arcname(candidate: str) -> str:
        if candidate not in used_arcnames:
            used_arcnames.add(candidate)
            return candidate
        i = 2
        while f"{candidate}_{i}" in used_arcnames:
            i += 1
        final = f"{candidate}_{i}"
        used_arcnames.add(final)
        return final

    with zipfile.ZipFile(tmp_name, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for root in authorized_nodes:
            if root.node_type == "file" and root.storage_key:
                blob = get_blob_path(root.storage_key)
                if blob.exists():
                    zf.write(blob, arcname=unique_arcname(root.name))
            elif root.node_type == "folder":
                subtree = _collect_subtree_nodes(db, root)
                local_paths: dict[int, str] = {root.id: root.name}
                for item in subtree[1:]:
                    parent_prefix = local_paths.get(item.parent_id or -1, root.name)
                    local_paths[item.id] = f"{parent_prefix}/{item.name}"
                for item in subtree:
                    if item.node_type == "file" and item.storage_key:
                        blob = get_blob_path(item.storage_key)
                        if blob.exists():
                            zf.write(blob, arcname=unique_arcname(local_paths[item.id]))

    return FileResponse(
        tmp_name,
        media_type="application/zip",
        filename="arquivos_mdhub.zip",
        background=BackgroundTask(os.unlink, tmp_name),
    )


@router.patch("/api/nodes/{node_id}", response_model=NodeItem)
def update_node(
    node_id: int,
    payload: UpdateNodeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, _ = require_node_access(db, user, node_id, min_role="editor")
    new_name = _validate_segment(payload.name) if payload.name is not None else node.name
    new_parent_id = payload.parent_id if payload.move else node.parent_id

    if payload.move:
        _validate_parent_folder(db, node.workspace_id, new_parent_id)
        if node.node_type == "folder" and new_parent_id is not None:
            subtree_ids = {n.id for n in _collect_subtree_nodes(db, node)}
            if new_parent_id in subtree_ids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Nao e possivel mover uma pasta para dentro de si mesma",
                )

    if _find_sibling(db, node.workspace_id, new_parent_id, new_name, exclude_id=node.id) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ja existe um item com este nome no destino")

    node.name = new_name
    node.parent_id = new_parent_id
    db.commit()
    db.refresh(node)
    path_map = _build_workspace_path_map(db, node.workspace_id)
    return _serialize_node(node, path_map)


@router.post("/api/nodes/{node_id}/copy", response_model=NodeItem, status_code=status.HTTP_201_CREATED)
def copy_node(
    node_id: int,
    payload: CopyNodeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    source, _, _ = require_node_access(db, user, node_id, min_role="viewer")
    require_workspace_access(db, user, payload.target_workspace_id, min_role="editor")
    _validate_parent_folder(db, payload.target_workspace_id, payload.target_parent_id)

    if (
        source.node_type == "folder"
        and payload.target_workspace_id == source.workspace_id
        and payload.target_parent_id is not None
    ):
        subtree_ids = {n.id for n in _collect_subtree_nodes(db, source)}
        if payload.target_parent_id in subtree_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Nao e possivel copiar uma pasta para dentro de si mesma",
            )

    new_keys: list[str] = []

    def _clone(src: Node, dst_parent_id: int | None, preferred_name: str) -> Node:
        final_name = preferred_name
        suffix = 2
        while _find_sibling(db, payload.target_workspace_id, dst_parent_id, final_name) is not None:
            if "." in preferred_name and src.node_type == "file":
                stem, ext = preferred_name.rsplit(".", 1)
                final_name = f"{stem}_{suffix}.{ext}"
            else:
                final_name = f"{preferred_name}_{suffix}"
            suffix += 1

        new_key = None
        new_size = 0
        if src.node_type == "file" and src.storage_key:
            new_key, new_size = copy_blob(src.storage_key)
            new_keys.append(new_key)

        cloned = Node(
            workspace_id=payload.target_workspace_id,
            parent_id=dst_parent_id,
            name=final_name,
            node_type=src.node_type,
            storage_key=new_key,
            size_bytes=new_size,
            mime_type=src.mime_type,
            parse_config_json=src.parse_config_json,
            created_by=user.id,
        )
        db.add(cloned)
        db.flush()

        if src.node_type == "folder":
            children = db.scalars(select(Node).where(Node.parent_id == src.id)).all()
            for child in children:
                _clone(child, cloned.id, child.name)
        return cloned

    try:
        cloned_root = _clone(source, payload.target_parent_id, source.name)
        db.commit()
    except Exception:
        db.rollback()
        for key in new_keys:
            get_blob_path(key).unlink(missing_ok=True)
        raise
    db.refresh(cloned_root)
    path_map = _build_workspace_path_map(db, payload.target_workspace_id)
    return _serialize_node(cloned_root, path_map)


@router.delete("/api/nodes/{node_id}")
def delete_node(
    node_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    node, _, _ = require_node_access(db, user, node_id, min_role="editor")
    subtree = _collect_subtree_nodes(db, node)
    blob_keys = [n.storage_key for n in subtree if n.storage_key]

    db.delete(node)
    db.commit()
    for key in set(blob_keys):
        delete_blob_if_unreferenced(db, key)
    return {"ok": True}
