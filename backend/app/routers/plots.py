from datetime import datetime
import json
from typing import Any, Literal
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Node, PlotPreset, PlotProject, User, Workspace, WorkspaceMember
from app.permissions import get_workspace_role, require_workspace_access
from app.security import ensure_user_home, get_current_user
from app.services.plotting import query_plot_data

router = APIRouter(prefix="/api/plots", tags=["plots"])


class SeriesQueryInput(BaseModel):
    series_id: str
    node_id: int
    block_index: int = 0
    x_col: str | None = None
    y_col: str | None = None
    x_scale: float = 1.0
    x_offset: float = 0.0
    y_scale: float = 1.0
    y_offset: float = 0.0
    rolling_window: int = Field(default=1, ge=1, le=10000)
    chart_type: Literal["line", "markers", "scatter", "area", "histogram", "box", "violin"] = "line"
    histogram_bins: int = Field(default=30, ge=2, le=200)
    group_id: str | None = None


class GroupQueryInput(BaseModel):
    group_id: str
    enabled: bool = True
    mode: Literal["mean_sd", "concat"] = "mean_sd"
    concat_shift_x: bool = True


class PlotQueryRequest(BaseModel):
    mode: Literal["preview", "export"] = "preview"
    series: list[SeriesQueryInput] = Field(default_factory=list)
    groups: list[GroupQueryInput] = Field(default_factory=list)


class CreateProjectRequest(BaseModel):
    workspace_id: int
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    config: dict[str, Any]


class UpdateProjectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    config: dict[str, Any] | None = None


class CreatePresetRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    is_shared: bool = False
    config: dict[str, Any]


class UpdatePresetRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    is_shared: bool | None = None
    config: dict[str, Any] | None = None


def _series_items(config: Any) -> list[dict[str, Any]]:
    """A config é JSON livre vindo do cliente: ignora o que não tiver o formato esperado."""
    series = config.get("series") if isinstance(config, dict) else None
    return [s for s in series if isinstance(s, dict)] if isinstance(series, list) else []


def _extract_referenced_node_ids(config: dict[str, Any]) -> list[int]:
    ids: list[int] = []
    for item in _series_items(config):
        raw_id = item.get("nodeId") or item.get("node_id")
        if isinstance(raw_id, int):
            ids.append(raw_id)
    return list(dict.fromkeys(ids))


def _check_missing_nodes(db: Session, user: User, config: dict[str, Any]) -> list[int]:
    missing: list[int] = []
    for nid in _extract_referenced_node_ids(config):
        node = db.get(Node, nid)
        if node is None or node.node_type != "file":
            missing.append(nid)
            continue
        ws = db.get(Workspace, node.workspace_id)
        if ws is None or get_workspace_role(db, user, ws) is None:
            missing.append(nid)
    return missing


def _serialize_project(db: Session, user: User, proj: PlotProject, include_config: bool = False) -> dict[str, Any]:
    ws = db.get(Workspace, proj.workspace_id)
    role = get_workspace_role(db, user, ws) if ws else "viewer"
    creator = db.get(User, proj.created_by) if proj.created_by else None
    cfg = json.loads(proj.config_json)
    out: dict[str, Any] = {
        "id": proj.id,
        "workspace_id": proj.workspace_id,
        "workspace_name": ws.name if ws else "",
        "workspace_kind": ws.kind if ws else "private",
        "my_role": role or "viewer",
        "name": proj.name,
        "description": proj.description,
        "series_count": len(_series_items(cfg)),
        "created_by_name": creator.display_name if creator else "",
        "created_at": proj.created_at,
        "updated_at": proj.updated_at,
    }
    if include_config:
        out["config"] = cfg
        out["missing_node_ids"] = _check_missing_nodes(db, user, cfg)
    return out


@router.post("/query")
def query_plot(
    payload: PlotQueryRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return query_plot_data(db, user, payload.model_dump())


@router.get("/projects")
def list_projects(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    home = ensure_user_home(db, user)
    owned_ws_ids = list(
        db.scalars(select(Workspace.id).where(Workspace.owner_id == user.id)).all()
    )
    member_ws_ids = list(
        db.scalars(select(WorkspaceMember.workspace_id).where(WorkspaceMember.user_id == user.id)).all()
    )
    accessible_ids = list({home.id, *owned_ws_ids, *member_ws_ids})

    projects = db.scalars(
        select(PlotProject)
        .where(PlotProject.workspace_id.in_(accessible_ids))
        .order_by(PlotProject.updated_at.desc())
    ).all()
    return [_serialize_project(db, user, p, include_config=False) for p in projects]


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: CreateProjectRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_workspace_access(db, user, payload.workspace_id, min_role="editor")
    proj = PlotProject(
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        config_json=json.dumps(payload.config, ensure_ascii=False),
        created_by=user.id,
    )
    db.add(proj)
    db.commit()
    db.refresh(proj)
    return _serialize_project(db, user, proj, include_config=True)


@router.get("/projects/{project_id}")
def get_project(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = db.get(PlotProject, project_id)
    if proj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projeto de grafico nao encontrado")
    require_workspace_access(db, user, proj.workspace_id, min_role="viewer")
    return _serialize_project(db, user, proj, include_config=True)


@router.put("/projects/{project_id}")
def update_project(
    project_id: int,
    payload: UpdateProjectRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = db.get(PlotProject, project_id)
    if proj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projeto de grafico nao encontrado")
    require_workspace_access(db, user, proj.workspace_id, min_role="editor")

    if payload.name is not None:
        proj.name = payload.name.strip()
    if payload.description is not None:
        proj.description = payload.description.strip()
    if payload.config is not None:
        proj.config_json = json.dumps(payload.config, ensure_ascii=False)
    db.commit()
    db.refresh(proj)
    return _serialize_project(db, user, proj, include_config=True)


@router.delete("/projects/{project_id}")
def delete_project(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = db.get(PlotProject, project_id)
    if proj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projeto de grafico nao encontrado")
    require_workspace_access(db, user, proj.workspace_id, min_role="editor")
    db.delete(proj)
    db.commit()
    return {"ok": True}


def _serialize_preset(db: Session, preset: PlotPreset, user: User) -> dict[str, Any]:
    owner = db.get(User, preset.owner_id)
    return {
        "id": preset.id,
        "name": preset.name,
        "owner_id": preset.owner_id,
        "owner_name": owner.display_name if owner else "",
        "is_shared": preset.is_shared,
        "can_edit": preset.owner_id == user.id or user.role == "admin",
        "config": json.loads(preset.config_json),
        "created_at": preset.created_at,
        "updated_at": preset.updated_at,
    }


@router.get("/presets")
def list_presets(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    presets = db.scalars(
        select(PlotPreset)
        .where(or_(PlotPreset.owner_id == user.id, PlotPreset.is_shared.is_(True)))
        .order_by(PlotPreset.updated_at.desc())
    ).all()
    return [_serialize_preset(db, p, user) for p in presets]


@router.post("/presets", status_code=status.HTTP_201_CREATED)
def create_preset(
    payload: CreatePresetRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    preset = PlotPreset(
        name=payload.name.strip(),
        owner_id=user.id,
        is_shared=payload.is_shared,
        config_json=json.dumps(payload.config, ensure_ascii=False),
    )
    db.add(preset)
    db.commit()
    db.refresh(preset)
    return _serialize_preset(db, preset, user)


@router.put("/presets/{preset_id}")
def update_preset(
    preset_id: int,
    payload: UpdatePresetRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    preset = db.get(PlotPreset, preset_id)
    if preset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preset nao encontrado")
    if preset.owner_id != user.id and user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Sem permissao para editar este preset")
    if payload.name is not None:
        preset.name = payload.name.strip()
    if payload.is_shared is not None:
        preset.is_shared = payload.is_shared
    if payload.config is not None:
        preset.config_json = json.dumps(payload.config, ensure_ascii=False)
    db.commit()
    db.refresh(preset)
    return _serialize_preset(db, preset, user)


@router.delete("/presets/{preset_id}")
def delete_preset(
    preset_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    preset = db.get(PlotPreset, preset_id)
    if preset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preset nao encontrado")
    if preset.owner_id != user.id and user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Sem permissao para excluir este preset")
    db.delete(preset)
    db.commit()
    return {"ok": True}
