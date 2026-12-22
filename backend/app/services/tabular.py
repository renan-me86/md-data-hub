from dataclasses import dataclass, field
import io
import json
import math
from pathlib import Path
import re
from typing import Any
import polars as pl

_XVG_TITLE_RE = re.compile(r'^@\s*title\s+"([^"]*)"', re.IGNORECASE)
_XVG_XLABEL_RE = re.compile(r'^@\s*xaxis\s+label\s+"([^"]*)"', re.IGNORECASE)
_XVG_YLABEL_RE = re.compile(r'^@\s*yaxis\s+label\s+"([^"]*)"', re.IGNORECASE)
_XVG_LEGEND_RE = re.compile(r'^@\s*s(\d+)\s+legend\s+"([^"]*)"', re.IGNORECASE)

DEFAULT_PARSE_CONFIG: dict[str, Any] = {
    "delimiter": "auto",  # auto | whitespace | comma | semicolon | tab
    "skip_rows": 0,
    "comment_chars": ["#", "@", ";"],
    "has_header": "auto",  # auto | true | false
    "column_labels": {},
}


@dataclass
class BlockInfo:
    index: int
    label: str
    row_count: int


@dataclass
class ParsedTabularFile:
    df: pl.DataFrame
    blocks: list[BlockInfo]
    block_index: int
    metadata: dict[str, Any] = field(default_factory=dict)
    effective_config: dict[str, Any] = field(default_factory=dict)
    column_labels: dict[str, str] = field(default_factory=dict)


# Marcadores de "não numérico" de cpptraj/GROMACS/planilhas; viram célula vazia sem transformar a coluna em texto
NULL_TOKENS = ["nan", "-nan", "NaN", "-NaN", "NAN"]
_DECIMAL_COMMA_RE = re.compile(r"^[-+]?\d+,\d+([eE][-+]?\d+)?$")


def _is_number(token: str, decimal_comma: bool = False) -> bool:
    if decimal_comma:
        token = token.replace(",", ".")
    try:
        val = float(token)
        return not math.isnan(val)
    except ValueError:
        return False


def _merge_config(saved_json: str | None, overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = dict(DEFAULT_PARSE_CONFIG)
    cfg["comment_chars"] = list(DEFAULT_PARSE_CONFIG["comment_chars"])
    cfg["column_labels"] = {}
    if saved_json:
        try:
            loaded = json.loads(saved_json)
            if isinstance(loaded, dict):
                cfg.update({k: v for k, v in loaded.items() if v is not None})
        except Exception:
            pass
    if overrides:
        for k, v in overrides.items():
            if v is not None:
                cfg[k] = v
    return cfg


def _detect_delimiter(sample_lines: list[str]) -> str:
    if not sample_lines:
        return "whitespace"
    first = sample_lines[0]
    for name, ch in [("semicolon", ";"), ("comma", ","), ("tab", "\t")]:
        counts = [line.count(ch) for line in sample_lines[:10]]
        if counts and min(counts) >= 1 and len(set(counts)) <= 2:
            return name
    return "whitespace"


def _split_line(line: str, delimiter: str) -> list[str]:
    if delimiter == "whitespace":
        return line.strip().split()
    sep_map = {"comma": ",", "semicolon": ";", "tab": "\t"}
    sep = sep_map[delimiter]
    return [part.strip().strip('"').strip("'") for part in line.strip().split(sep)]


def _sanitize_column_names(raw_names: list[str]) -> list[str]:
    result: list[str] = []
    used: set[str] = set()
    for idx, raw in enumerate(raw_names):
        base = raw.strip() or f"Col {idx + 1}"
        name, n = base, 1
        while name in used:
            n += 1
            name = f"{base}_{n}"
        used.add(name)
        result.append(name)
    return result


def parse_tabular_file(
    file_path: Path,
    saved_config_json: str | None = None,
    overrides: dict[str, Any] | None = None,
    block_index: int = 0,
) -> ParsedTabularFile:
    cfg = _merge_config(saved_config_json, overrides)
    try:
        raw_text = file_path.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        raw_text = file_path.read_text(encoding="latin-1")

    lines = raw_text.splitlines()
    skip_rows = max(0, int(cfg.get("skip_rows", 0)))
    if skip_rows > 0:
        lines = lines[skip_rows:]

    comment_chars: list[str] = cfg.get("comment_chars") or ["#", "@", ";"]
    # Don't treat ';' as a comment char if semicolon is the delimiter
    metadata: dict[str, Any] = {}
    xvg_legends: dict[int, str] = {}
    last_hash_comment: str | None = None

    raw_blocks: list[list[str]] = [[]]
    first_data_seen = False

    # First quick peek for semicolon-delimited CSV so ';' isn't stripped as comment
    non_empty_peek = [ln.strip() for ln in lines[:25] if ln.strip() and not ln.lstrip().startswith(("#", "@"))]
    forced_delim = cfg.get("delimiter", "auto")
    auto_delim = _detect_delimiter(non_empty_peek) if forced_delim == "auto" else forced_delim
    effective_comments = [c for c in comment_chars if not (c == ";" and auto_delim == "semicolon")]

    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("@"):
            m = _XVG_TITLE_RE.match(stripped)
            if m:
                metadata["title"] = m.group(1)
            m = _XVG_XLABEL_RE.match(stripped)
            if m:
                metadata["xlabel"] = m.group(1)
            m = _XVG_YLABEL_RE.match(stripped)
            if m:
                metadata["ylabel"] = m.group(1)
            m = _XVG_LEGEND_RE.match(stripped)
            if m:
                xvg_legends[int(m.group(1))] = m.group(2)
            continue
        if stripped == "&" or stripped.startswith("&"):
            if raw_blocks[-1]:
                raw_blocks.append([])
            continue
        if any(stripped.startswith(c) for c in effective_comments):
            if not first_data_seen and stripped.startswith("#"):
                candidate = stripped.lstrip("#").strip()
                if candidate:
                    last_hash_comment = candidate
            continue

        first_data_seen = True
        raw_blocks[-1].append(stripped)

    raw_blocks = [b for b in raw_blocks if b]
    if not raw_blocks:
        empty_df = pl.DataFrame()
        return ParsedTabularFile(
            df=empty_df,
            blocks=[BlockInfo(index=0, label="Bloco 1", row_count=0)],
            block_index=0,
            metadata=metadata,
            effective_config={**cfg, "delimiter": auto_delim},
            column_labels=cfg.get("column_labels") or {},
        )

    blocks_info: list[BlockInfo] = []
    for idx, blk in enumerate(raw_blocks):
        label = xvg_legends.get(idx) or f"Bloco {idx + 1}"
        blocks_info.append(BlockInfo(index=idx, label=label, row_count=len(blk)))

    safe_block_idx = min(max(0, block_index), len(raw_blocks) - 1)
    selected_lines = raw_blocks[safe_block_idx]

    delimiter = _detect_delimiter(selected_lines) if forced_delim == "auto" else forced_delim
    first_tokens = _split_line(selected_lines[0], delimiter)
    num_cols = len(first_tokens)

    # CSV "brasileiro"/europeu: separador ; ou TAB com vírgula decimal
    decimal_comma = delimiter in {"semicolon", "tab"} and any(
        _DECIMAL_COMMA_RE.match(t) for ln in selected_lines[:200] for t in _split_line(ln, delimiter)
    )

    has_header_mode = str(cfg.get("has_header", "auto")).lower()
    if has_header_mode == "true":
        has_header = True
    elif has_header_mode == "false":
        has_header = False
    else:
        # Auto: if first row contains mostly non-numeric tokens and row 2 is numeric -> header
        first_numeric_count = sum(1 for t in first_tokens if _is_number(t, decimal_comma))
        has_header = first_numeric_count == 0 and len(selected_lines) >= 1

    if has_header:
        col_names = _sanitize_column_names(first_tokens)
        data_lines = selected_lines[1:]
    else:
        data_lines = selected_lines
        # Try extracting column names from AMBER/cpptraj `#Frame RMSD` header comment
        comment_cols: list[str] | None = None
        if last_hash_comment:
            cand = _split_line(last_hash_comment, delimiter)
            if len(cand) == num_cols and all(not _is_number(t) for t in cand):
                comment_cols = _sanitize_column_names(cand)
        if comment_cols:
            col_names = comment_cols
        elif xvg_legends and num_cols >= 2:
            x_name = metadata.get("xlabel") or "X"
            y_names = [
                xvg_legends.get(i, f"Y{i + 1}") for i in range(num_cols - 1)
            ]
            col_names = _sanitize_column_names([x_name, *y_names])
        else:
            col_names = [f"Col {i + 1}" for i in range(num_cols)]

    # Adjust block row count when header was consumed
    if has_header:
        blocks_info[safe_block_idx].row_count = len(data_lines)

    if not data_lines:
        df = pl.DataFrame({name: [] for name in col_names})
    else:
        def _parse_normalized_lines(lines_to_parse: list[str], delim: str) -> pl.DataFrame:
            normalized_lines = []
            for ln in lines_to_parse:
                parts = ln.split() if delim == "whitespace" else _split_line(ln, delim)
                if len(parts) < num_cols:
                    parts.extend([""] * (num_cols - len(parts)))
                elif len(parts) > num_cols:
                    parts = parts[:num_cols]
                normalized_lines.append("\t".join(p.replace("\t", " ") for p in parts))
            buf = io.BytesIO("\n".join(normalized_lines).encode("utf-8"))
            return pl.read_csv(
                buf,
                separator="\t",
                has_header=False,
                new_columns=col_names,
                quote_char=None,
                # None = olha o arquivo inteiro; com amostra, decimais tardios eram apagados em silêncio
                infer_schema_length=None,
                ignore_errors=True,
                null_values=NULL_TOKENS,
                decimal_comma=decimal_comma,
                truncate_ragged_lines=True,
            )

        if delimiter == "whitespace":
            df = _parse_normalized_lines(data_lines, "whitespace")
        else:
            sep_map = {"comma": ",", "semicolon": ";", "tab": "\t"}
            sep = sep_map[delimiter]
            buf = io.BytesIO("\n".join(data_lines).encode("utf-8"))
            try:
                df = pl.read_csv(
                    buf,
                    separator=sep,
                    has_header=False,
                    new_columns=col_names,
                    infer_schema_length=None,
                    ignore_errors=True,
                    null_values=NULL_TOKENS,
                    decimal_comma=decimal_comma,
                    truncate_ragged_lines=True,
                )
            except pl.exceptions.PolarsError:
                df = _parse_normalized_lines(data_lines, delimiter)

    saved_labels: dict[str, str] = cfg.get("column_labels") or {}
    return ParsedTabularFile(
        df=df,
        blocks=blocks_info,
        block_index=safe_block_idx,
        metadata=metadata,
        effective_config={
            "delimiter": delimiter,
            "skip_rows": skip_rows,
            "comment_chars": comment_chars,
            "has_header": "true" if has_header else "false",
            "column_labels": saved_labels,
        },
        column_labels=saved_labels,
    )


def compute_column_stats(parsed: ParsedTabularFile) -> list[dict[str, Any]]:
    df = parsed.df
    stats: list[dict[str, Any]] = []
    for col in df.columns:
        series = df[col]
        is_num = series.dtype.is_numeric()
        label = parsed.column_labels.get(col, col)
        entry: dict[str, Any] = {
            "key": col,
            "label": label,
            "dtype": str(series.dtype),
            "is_numeric": is_num,
            "count": int(series.len() - series.null_count()),
            "min": None,
            "max": None,
            "mean": None,
            "std": None,
        }
        if is_num and entry["count"] > 0:
            s_min = series.min()
            s_max = series.max()
            s_mean = series.mean()
            s_std = series.std()
            entry["min"] = float(s_min) if s_min is not None and math.isfinite(float(s_min)) else None
            entry["max"] = float(s_max) if s_max is not None and math.isfinite(float(s_max)) else None
            entry["mean"] = float(s_mean) if s_mean is not None and math.isfinite(float(s_mean)) else None
            entry["std"] = float(s_std) if s_std is not None and math.isfinite(float(s_std)) else None
        stats.append(entry)
    return stats
