"""Atualiza bancos criados por versões anteriores. Antes de mexer, copia data/app.db para app.db.bak-<data>."""
import re
import sqlite3
from datetime import datetime
from pathlib import Path

from sqlalchemy import MetaData, Table
from sqlalchemy.dialects import sqlite
from sqlalchemy.schema import CreateIndex, CreateTable

# Expressões SQL para colunas novas e obrigatórias nas linhas que já existem
_NEW_COLUMN_SQL = {("users", "session_key"): "lower(hex(randomblob(16)))"}


def _columns(con: sqlite3.Connection, table: str) -> list[str]:
    return [row[1] for row in con.execute(f"PRAGMA table_info({table})")]


def _is_outdated(con: sqlite3.Connection, table: Table) -> bool:
    row = con.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table.name,)).fetchone()
    if row is None:
        return False  # create_all cria do zero
    wants_autoincrement = table.dialect_options["sqlite"]["autoincrement"]
    if wants_autoincrement and "AUTOINCREMENT" not in row[0].upper():
        return True
    return not {c.name for c in table.columns} <= set(_columns(con, table.name))


def migrate(db_path: Path, metadata: MetaData) -> bool:
    """Reconstrói tabelas desatualizadas (procedimento oficial do SQLite). Devolve True se migrou."""
    if not db_path.exists():
        return False
    con = sqlite3.connect(db_path, isolation_level=None)
    try:
        outdated = [t for t in metadata.sorted_tables if _is_outdated(con, t)]
        if not outdated:
            return False

        backup = db_path.with_name(f"{db_path.name}.bak-{datetime.now():%Y%m%d-%H%M%S}")
        target = sqlite3.connect(backup)
        try:
            con.backup(target)
        finally:
            target.close()

        dialect = sqlite.dialect()
        con.execute("PRAGMA foreign_keys=OFF")
        broken_before = set(con.execute("PRAGMA foreign_key_check").fetchall())
        con.execute("BEGIN IMMEDIATE")
        try:
            for table in outdated:
                name, tmp = table.name, f"_new_{table.name}"
                ddl = str(CreateTable(table).compile(dialect=dialect))
                con.execute(ddl.replace(f"CREATE TABLE {name} ", f"CREATE TABLE {tmp} ", 1))
                old = set(_columns(con, name))
                pairs = [(c.name, c.name) for c in table.columns if c.name in old]
                pairs += [(col, expr) for (tbl, col), expr in _NEW_COLUMN_SQL.items() if tbl == name and col not in old]
                con.execute(
                    f"INSERT INTO {tmp} ({', '.join(p[0] for p in pairs)}) "
                    f"SELECT {', '.join(p[1] for p in pairs)} FROM {name}"
                )
                con.execute(f"DROP TABLE {name}")
                con.execute(f"ALTER TABLE {tmp} RENAME TO {name}")
                for index in table.indexes:
                    if index.name != "uq_node_root_name":  # criado depois de resolver duplicados
                        con.execute(str(CreateIndex(index).compile(dialect=dialect)))
            if set(con.execute("PRAGMA foreign_key_check").fetchall()) - broken_before:
                raise RuntimeError("A migração quebraria referências do banco")
            con.execute("COMMIT")
        except Exception:
            con.execute("ROLLBACK")
            raise
        return True
    finally:
        con.close()


def reserve_referenced_node_ids(db_path: Path) -> None:
    """Projetos antigos podem citar arquivos apagados; o id deles não pode ir para um arquivo novo."""
    con = sqlite3.connect(db_path)
    try:
        configs = con.execute("SELECT config_json FROM plot_projects").fetchall()
        referenced = [int(n) for (cfg,) in configs for n in re.findall(r'"nodeId"\s*:\s*(\d+)', cfg or "")]
        highest = max([*referenced, con.execute("SELECT coalesce(max(id), 0) FROM nodes").fetchone()[0]])
        with con:
            if not con.execute("UPDATE sqlite_sequence SET seq=max(seq, ?) WHERE name='nodes'", (highest,)).rowcount:
                con.execute("INSERT INTO sqlite_sequence (name, seq) VALUES ('nodes', ?)", (highest,))
    finally:
        con.close()


def ensure_root_name_index(db_path: Path) -> None:
    """Bancos antigos podem ter nomes repetidos na raiz: renomeia os excedentes e cria o índice único."""
    con = sqlite3.connect(db_path)
    try:
        if con.execute("SELECT 1 FROM sqlite_master WHERE name='uq_node_root_name'").fetchone():
            return
        with con:
            rows = con.execute(
                "SELECT id, workspace_id, name FROM nodes WHERE parent_id IS NULL ORDER BY id"
            ).fetchall()
            taken = {(ws, name) for _, ws, name in rows}
            seen: set[tuple[int, str]] = set()
            for node_id, ws, name in rows:
                if (ws, name) not in seen:
                    seen.add((ws, name))
                    continue
                stem, dot, ext = name.rpartition(".")
                if not stem:
                    stem, dot, ext = name, "", ""
                n = 2
                while (ws, f"{stem} ({n}){dot}{ext}") in taken:
                    n += 1
                new_name = f"{stem} ({n}){dot}{ext}"
                taken.add((ws, new_name))
                seen.add((ws, new_name))
                con.execute("UPDATE nodes SET name=? WHERE id=?", (new_name, node_id))
            con.execute("CREATE UNIQUE INDEX uq_node_root_name ON nodes (workspace_id, name) WHERE parent_id IS NULL")
    finally:
        con.close()
