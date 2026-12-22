"""Cache em disco da leitura de arquivos tabulares: data/cache/<storage_key>/<hash>.parquet (+ .json).

O conteúdo de um storage_key nunca muda (substituir um arquivo gera outra chave), então a entrada só depende
da configuração de leitura. A pasta é descartável: apagá-la apenas faz os arquivos serem lidos de novo.
Quem chama deve conferir a permissão antes; o cache não sabe de usuários.
"""
import hashlib
import json
import os
import shutil
import uuid
from dataclasses import asdict
from pathlib import Path
from typing import Any

import polars as pl

from app.config import get_settings
from app.services.tabular import BlockInfo, ParsedTabularFile, _merge_config, parse_tabular_file

# Aumente sempre que o parser passar a produzir um resultado diferente
PARSER_VERSION = 1
CACHE_MIN_BYTES = 1024 * 1024  # arquivos pequenos são lidos mais rápido do que compensa guardar


def _cache_dir(storage_key: str) -> Path:
    return get_settings().data_path / "cache" / storage_key


def drop_cache(storage_key: str) -> None:
    shutil.rmtree(_cache_dir(storage_key), ignore_errors=True)


def load_table(
    blob: Path,
    saved_config_json: str | None = None,
    overrides: dict[str, Any] | None = None,
    block_index: int = 0,
) -> ParsedTabularFile:
    if blob.stat().st_size < CACHE_MIN_BYTES:
        return parse_tabular_file(blob, saved_config_json=saved_config_json, overrides=overrides, block_index=block_index)

    config = _merge_config(saved_config_json, overrides)
    labels = config.pop("column_labels", None) or {}  # só muda nomes na tela: aplicado depois de carregar
    key = json.dumps([PARSER_VERSION, config, block_index], sort_keys=True)
    base = _cache_dir(blob.name) / hashlib.sha256(key.encode()).hexdigest()[:32]
    data_path, meta_path = base.with_suffix(".parquet"), base.with_suffix(".json")

    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        parsed = ParsedTabularFile(
            df=pl.read_parquet(data_path),
            blocks=[BlockInfo(**b) for b in meta["blocks"]],
            block_index=meta["block_index"],
            metadata=meta["metadata"],
            effective_config=meta["effective_config"],
        )
    except Exception:  # ausente ou estragado: lê o original
        parsed = parse_tabular_file(blob, saved_config_json=saved_config_json, overrides=overrides, block_index=block_index)
        _store(parsed, data_path, meta_path)

    parsed.column_labels = labels
    parsed.effective_config = {**parsed.effective_config, "column_labels": labels}
    return parsed


def _store(parsed: ParsedTabularFile, data_path: Path, meta_path: Path) -> None:
    meta = {
        "blocks": [asdict(b) for b in parsed.blocks],
        "block_index": parsed.block_index,
        "metadata": parsed.metadata,
        "effective_config": {k: v for k, v in parsed.effective_config.items() if k != "column_labels"},
    }
    tmp = data_path.with_name(f"{uuid.uuid4().hex}.tmp")
    try:
        data_path.parent.mkdir(parents=True, exist_ok=True)
        # grava em arquivo temporário e troca de uma vez: outra requisição nunca vê metade
        parsed.df.write_parquet(tmp)
        os.replace(tmp, data_path)
        tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, meta_path)
    except Exception:
        tmp.unlink(missing_ok=True)  # disco cheio etc.: o cache é opcional
