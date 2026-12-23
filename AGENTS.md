# AGENTS.md — Contexto do Projeto MD Data Hub

Este arquivo fornece contexto imediato para qualquer nova sessão do Antigravity neste repositório (Windows ou Linux).

## 1. Visão Geral e Objetivo
**MD Data Hub** é uma aplicação web local e portável (Windows para testes, Linux para produção em rede local) voltada para grupos de pesquisa em **dinâmica molecular (MD)**:
- **Autenticação restrita:** login e senha apenas para usuários cadastrados por um administrador (sem auto-cadastro público).
- **Repositório organizado:** cada usuário possui sua pasta **Minha Home** privada (isolada até mesmo do `admin`) e pode criar **Diretórios Compartilhados** selecionando colegas com papel `viewer` (somente leitura) ou `editor` (leitura + escrita).
- **Visualização tabular estilo Excel:** leitura rápida de `.dat` (AMBER/cpptraj), `.xvg` (GROMACS com metadados `@` e blocos separados por `&`), `.csv`, `.tsv` e `.txt`, com estatísticas em 100% do arquivo, cópia TSV compatível com Excel (inclusive em HTTP na rede local) e edição segura salvando sempre como nova cópia.
- **Estúdio de gráficos com preview em tempo real (0 ms cosmético):** pensado para muitas réplicas e temperaturas (ex.: 3 réplicas × 3 temperaturas de `rmsd.dat` e `rmsf.dat`), com curvas sobrepostas, divisão em painéis (*subplots* sincronizados por padrão ou independentes/mistos), agrupamento **Média ± Desvio Padrão** (exato ou interpolado linearmente), modo **Continuar curva** (encadeia réplicas em sequência no eixo X com divisórias e cor única ou por segmento), projetos completos salvos, presets cosméticos e exportação em **PNG (150/300/600 DPI)**, **SVG** e **PDF vetorial**.

## 2. Documentos de Referência no Repositório
Leia estes documentos antes de mudanças arquiteturais maiores:
- Especificação de design aprovada: `docs/superpowers/specs/2026-12-02-md-data-hub-design.md`
- Plano de implementação e Review Focus: `docs/superpowers/plans/2026-12-02-md-data-hub.md`
- Guia de execução e portabilidade: `README.md`

## 3. Stack e Restrições Inegociáveis
- **Backend:** Python 3.10+, FastAPI, Uvicorn, SQLAlchemy 2.0 (SQLite WAL), Polars, NumPy, `bcrypt`, `PyJWT`.
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, **AG Grid Community** (gratuito), **Plotly.js**, `jsPDF` + `svg2pdf.js`.
- **Restrições obrigatórias:**
  - **Portabilidade Windows ↔ Linux:** zero dependências nativas C (nada de Cairo/GTK). Todo o estado persistente fica exclusivamente em `data/` (`data/app.db` + `data/storage/blobs/<uuid>`; `data/cache/` e `data/tmp/` são descartáveis; `data/secret.key` e `data/audit.log` são criados quando necessários). `DATA_DIR` e `.env` são sempre resolvidos relativos à raiz do projeto em `backend/app/config.py`.
  - **Máquina destino sem Node.js:** o frontend compilado fica commitado em `backend/static/` e é servido direto pelo FastAPI em porta única (`0.0.0.0:8000`).
  - **Somente AG Grid Community:** nunca introduzir módulos pagos do AG Grid Enterprise. Manter `suppressFieldDotNotation={true}` (colunas científicas com `.` no nome) e fallback de clipboard para HTTP na rede local.
  - **Zero latência cosmética:** ajustes visuais (cores, fontes, temas, títulos, limites, legendas, divisórias, cor única vs. por segmento) nunca chamam o backend; apenas transformações de dados (leitura, fator X/Y, média móvel, Média ± DP, concatenação, histogramas/boxplots/violinos) consultam `/api/plots/query` rodando sobre **100% dos dados brutos** no Polars.
  - **Segurança & integridade:** nunca expor arquivos da Home privada de outro usuário (nem para `admin`), validar `target_parent_id` no mesmo workspace, rejeitar *path traversal* em uploads de pasta e jamais corromper `.dat`/`.xvg` brutos ao editar tabelas.
  - **Line endings:** `.gitattributes` força `LF` em `*.sh` e `CRLF` em `*.bat`. Nunca colocar parênteses não escapados dentro de blocos `if (...)` em `iniciar.bat`.

## 4. Estrutura Principal
- `iniciar.bat` / `iniciar.sh` + `backend/run_server.py` — inicialização portável imprimindo `localhost` e IP da rede local (stamps separados `.deps_installed_win` e `.deps_installed_unix`).
- `backend/app/models.py` — `User`, `Workspace`, `WorkspaceMember`, `Node`, `PlotProject`, `PlotPreset`, `RevokedToken`. Ids nunca são reutilizados (`sqlite_autoincrement`).
- `backend/app/migrations.py` — atualiza bancos antigos na inicialização, com cópia `app.db.bak-<data>` antes. Coluna ou tabela nova no modelo precisa passar por aqui.
- `backend/app/routers/` — `auth.py`, `users.py`, `workspaces.py`, `files.py`, `tables.py`, `plots.py`.
- `backend/app/services/tabular.py` — parser Polars tolerante a BOM, CRLF, espaços irregulares, comentários `#`/`@`, aspas não fechadas, `.xvg` multi-bloco (`&`) e `NaN`/`Inf`.
- `backend/app/services/table_cache.py` — cache Parquet da leitura para arquivos ≥ 1 MB. Ao mudar o resultado do parser, aumente `PARSER_VERSION`.
- `backend/app/services/plotting.py` — LTTB (preview ≤ 15.000 pts/série e ~60.000 no total; export 100% bruto até 50.000 vértices totais), média móvel, Média ± DP (alinhado ou interpolado) e concatenação de curvas (`mode="concat"`).
- `backend/scripts/seed_demo_md.py` — gera 18 arquivos `.dat` sintéticos (300K/350K/400K × 3 réplicas RMSD e RMSF) na Home do admin.
- `backend/scripts/sync_admin_from_env.py` — sincroniza login/senha do admin principal no SQLite com o `.env` preservando arquivos existentes.
- `frontend/src/pages/` — `LoginPage.tsx`, `FilesPage.tsx`, `TablePage.tsx`, `PlotStudioPage.tsx`, `ProjectsPage.tsx`, `AdminUsersPage.tsx`.
- `frontend/src/components/plot/` — `palettes.ts`, `buildPlotlySpec.ts`, `exportPlot.ts`, `PlotCanvas.tsx`, `SeriesTab.tsx`, `LayoutTab.tsx`, `AxesTab.tsx`, `LegendAnnotationsTab.tsx`.

## 5. Preferências de UX já Validadas pelo Usuário
- **Navegação de pastas** (`FilePickerModal.tsx` e `FilesPage.tsx`): sem botão extra "Voltar" redundante no topo — manter apenas a trilha clicável (*breadcrumbs*) + linha `↵ .. (pasta anterior)` no topo da lista. Em `TablePage.tsx`, o botão voltar retorna à subpasta exata de origem via histórico/URL (`?ws=...&parent=...`).
- **Curva contínua entre réplicas:** disponível em 1 clique ("Continuar curva") e por grupo (`Média ± DP` vs `Continuar curva`), com setas `↑` `↓` para reordenar réplicas.

- **Cartão Tempo:** converte só séries com X em frames; há caixa por série e o Fator X manual é preservado.
- **Tema escuro** na interface, com a figura mantida no próprio tema.
- **Nada se perde sem aviso:** confirmar antes de descartar figura ou edição; sessão expirada pede a senha sobre a tela.
- **Envio de arquivos:** nome repetido vira `nome (2)`; substituir só com a caixa marcada.
- **Sem bloqueio por tentativas de login** (removido a pedido do usuário).
- **Segurança de contas:** admin não se inclui em diretório alheio; redefinir senha força a troca; excluir dono de diretório compartilhado exige transferir a posse.

## 6. Comandos de Desenvolvimento e Verificação
```bash
# Testes do backend (auth, isolamento, parser, plotting, segurança, robustez, cache e migração)
# Windows (PowerShell):
$env:PYTHONPATH="backend"; .venv\Scripts\pytest.exe backend\tests\ -v
# Linux:
PYTHONPATH=backend .venv/bin/pytest backend/tests/ -v

# Testes e build de produção do frontend (gera bundle em backend/static/)
cd frontend && npm test && npm run build

# Sincronizar admin a partir do .env após alterar ADMIN_USER / ADMIN_PASSWORD
.venv/bin/python backend/scripts/sync_admin_from_env.py   # ou .venv\Scripts\python.exe no Windows
```
