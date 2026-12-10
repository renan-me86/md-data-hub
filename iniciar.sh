#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f ".env" ]; then
  cp ".env.example" ".env"
  echo "[MD Data Hub] Arquivo .env criado a partir de .env.example."
fi

PYTHON_BIN="${PYTHON_BIN:-python3}"
if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
  PYTHON_BIN="python"
fi

if [ ! -x ".venv/bin/python" ]; then
  echo "[MD Data Hub] Criando ambiente virtual Python (.venv)..."
  if command -v uv >/dev/null 2>&1; then
    uv venv .venv
  else
    "$PYTHON_BIN" -m venv .venv
  fi
fi

if [ ! -f ".venv/.deps_installed_unix" ]; then
  echo "[MD Data Hub] Instalando dependencias Python..."
  if command -v uv >/dev/null 2>&1; then
    uv pip install --python .venv/bin/python -r backend/requirements.txt
  else
    .venv/bin/python -m pip install -r backend/requirements.txt
  fi
  touch ".venv/.deps_installed_unix"
fi

export PYTHONPATH="backend"
exec .venv/bin/python backend/run_server.py
