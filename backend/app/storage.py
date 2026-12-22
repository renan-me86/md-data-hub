import re
import shutil
import uuid
from pathlib import Path
from typing import BinaryIO
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Node
from app.services.table_cache import drop_cache

_KEY_RE = re.compile(r"^[a-f0-9]{32}$")
_CHUNK_SIZE = 1024 * 1024  # 1 MB


def get_blob_path(storage_key: str) -> Path:
    if not _KEY_RE.match(storage_key):
        raise ValueError("Invalid storage key")
    settings = get_settings()
    settings.blobs_path.mkdir(parents=True, exist_ok=True)
    return settings.blobs_path / storage_key


def save_blob_from_stream(stream: BinaryIO) -> tuple[str, int]:
    settings = get_settings()
    max_bytes = settings.max_upload_bytes
    key = uuid.uuid4().hex
    dest = get_blob_path(key)
    total = 0
    try:
        with dest.open("wb") as out:
            while True:
                chunk = stream.read(_CHUNK_SIZE)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"Arquivo excede o limite maximo de {settings.max_upload_mb} MB",
                    )
                out.write(chunk)
    except Exception:
        if dest.exists():
            dest.unlink(missing_ok=True)
        raise
    return key, total


def save_blob_bytes(data: bytes) -> tuple[str, int]:
    settings = get_settings()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Arquivo excede o limite maximo de {settings.max_upload_mb} MB",
        )
    key = uuid.uuid4().hex
    dest = get_blob_path(key)
    dest.write_bytes(data)
    return key, len(data)


def copy_blob(source_key: str) -> tuple[str, int]:
    src = get_blob_path(source_key)
    if not src.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conteudo do arquivo ausente no disco")
    new_key = uuid.uuid4().hex
    dst = get_blob_path(new_key)
    shutil.copy2(src, dst)
    return new_key, dst.stat().st_size


def delete_blob_if_unreferenced(db: Session, storage_key: str | None) -> None:
    if not storage_key:
        return
    ref_count = db.scalar(select(func.count(Node.id)).where(Node.storage_key == storage_key)) or 0
    if ref_count == 0:
        try:
            path = get_blob_path(storage_key)
            path.unlink(missing_ok=True)
            drop_cache(storage_key)
        except ValueError:
            pass
