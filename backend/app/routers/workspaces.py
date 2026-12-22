from datetime import datetime
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit import audit
from app.db import get_db
from app.models import Node, User, Workspace, WorkspaceMember
from app.permissions import get_workspace_role, require_workspace_access
from app.security import ensure_user_home, get_current_user
from app.storage import delete_blob_if_unreferenced

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])


class MemberInput(BaseModel):
    user_id: int
    role: Literal["viewer", "editor"] = "viewer"


class MemberItem(BaseModel):
    user_id: int
    username: str
    display_name: str
    role: str


class WorkspaceItem(BaseModel):
    id: int
    name: str
    kind: str
    owner_id: int
    owner_name: str
    my_role: str
    members: list[MemberItem]
    created_at: datetime


class CreateWorkspaceRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    members: list[MemberInput] = Field(default_factory=list)


class UpdateWorkspaceRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class TransferOwnerRequest(BaseModel):
    user_id: int


class ReplaceMembersRequest(BaseModel):
    members: list[MemberInput] = Field(default_factory=list)


def _serialize_workspace(db: Session, workspace: Workspace, user: User) -> WorkspaceItem:
    owner = db.get(User, workspace.owner_id)
    role = get_workspace_role(db, user, workspace) or ("owner" if user.role == "admin" and workspace.kind == "shared" else "viewer")
    rows = db.execute(
        select(WorkspaceMember, User)
        .join(User, User.id == WorkspaceMember.user_id)
        .where(WorkspaceMember.workspace_id == workspace.id)
        .order_by(User.display_name.asc())
    ).all()
    members = [
        MemberItem(
            user_id=u.id,
            username=u.username,
            display_name=u.display_name,
            role=m.role,
        )
        for m, u in rows
    ]
    return WorkspaceItem(
        id=workspace.id,
        name=workspace.name,
        kind=workspace.kind,
        owner_id=workspace.owner_id,
        owner_name=owner.display_name if owner else "Desconhecido",
        my_role=role,
        members=members,
        created_at=workspace.created_at,
    )


def _apply_members(db: Session, workspace: Workspace, owner_id: int, members: list[MemberInput]) -> None:
    db.query(WorkspaceMember).filter(WorkspaceMember.workspace_id == workspace.id).delete()
    seen: set[int] = set()
    for item in members:
        if item.user_id == owner_id or item.user_id in seen:
            continue
        target_user = db.get(User, item.user_id)
        if target_user is None or not target_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Usuario {item.user_id} invalido ou inativo",
            )
        seen.add(item.user_id)
        db.add(WorkspaceMember(workspace_id=workspace.id, user_id=item.user_id, role=item.role))


@router.get("", response_model=list[WorkspaceItem])
def list_workspaces(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    home = ensure_user_home(db, user)
    owned_shared = db.scalars(
        select(Workspace)
        .where(Workspace.kind == "shared", Workspace.owner_id == user.id)
        .order_by(Workspace.name.asc())
    ).all()
    member_shared = db.scalars(
        select(Workspace)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(Workspace.kind == "shared", WorkspaceMember.user_id == user.id)
        .order_by(Workspace.name.asc())
    ).all()

    seen_ids = {home.id}
    ordered = [home]
    for ws in [*owned_shared, *member_shared]:
        if ws.id not in seen_ids:
            seen_ids.add(ws.id)
            ordered.append(ws)
    return [_serialize_workspace(db, ws, user) for ws in ordered]


@router.post("", response_model=WorkspaceItem, status_code=status.HTTP_201_CREATED)
def create_shared_workspace(
    payload: CreateWorkspaceRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws = Workspace(
        name=payload.name.strip(),
        kind="shared",
        owner_id=user.id,
    )
    db.add(ws)
    db.flush()
    _apply_members(db, ws, user.id, payload.members)
    db.commit()
    db.refresh(ws)
    return _serialize_workspace(db, ws, user)


@router.patch("/{workspace_id}", response_model=WorkspaceItem)
def rename_workspace(
    workspace_id: int,
    payload: UpdateWorkspaceRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = require_workspace_access(
        db, user, workspace_id, min_role="owner", allow_admin_manage_shared=True
    )
    if ws.kind == "private":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nao e possivel renomear a pasta Home")
    old_name = ws.name
    ws.name = payload.name.strip()
    db.commit()
    if user.id != ws.owner_id:
        audit(user, "shared_renamed", workspace=ws.id, old=old_name, new=ws.name)
    db.refresh(ws)
    return _serialize_workspace(db, ws, user)


@router.put("/{workspace_id}/members", response_model=WorkspaceItem)
def replace_workspace_members(
    workspace_id: int,
    payload: ReplaceMembersRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = require_workspace_access(
        db, user, workspace_id, min_role="owner", allow_admin_manage_shared=True
    )
    if ws.kind == "private":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A pasta Home nao pode ser compartilhada")
    if user.id != ws.owner_id:
        # Admin gerindo diretório alheio não pode dar (nem aumentar) o próprio acesso
        current = get_workspace_role(db, user, ws)
        for item in payload.members:
            if item.user_id == user.id and (current is None or (item.role == "editor" and current != "editor")):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Administradores nao podem se incluir em diretorios de outras pessoas",
                )
    _apply_members(db, ws, ws.owner_id, payload.members)
    db.commit()
    if user.id != ws.owner_id:
        audit(user, "shared_members_changed", workspace=ws.id, members=[[m.user_id, m.role] for m in payload.members])
    db.refresh(ws)
    return _serialize_workspace(db, ws, user)


@router.post("/{workspace_id}/owner")
def transfer_ownership(
    workspace_id: int,
    payload: TransferOwnerRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = require_workspace_access(
        db, user, workspace_id, min_role="owner", allow_admin_manage_shared=True
    )
    if ws.kind == "private":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A pasta Home nao muda de dono")
    old_owner_id = ws.owner_id
    if user.id != old_owner_id and payload.user_id == user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administradores nao podem passar a posse para si mesmos",
        )
    target = db.get(User, payload.user_id)
    if target is None or not target.is_active or target.id == old_owner_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Novo dono invalido")
    db.query(WorkspaceMember).filter(
        WorkspaceMember.workspace_id == ws.id, WorkspaceMember.user_id.in_([target.id, old_owner_id])
    ).delete()
    db.add(WorkspaceMember(workspace_id=ws.id, user_id=old_owner_id, role="editor"))
    ws.owner_id = target.id
    db.commit()
    audit(user, "shared_owner_transferred", workspace=ws.id, name=ws.name, new_owner=f"@{target.username}")
    return {"ok": True}


@router.delete("/{workspace_id}")
def delete_workspace(
    workspace_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = require_workspace_access(
        db, user, workspace_id, min_role="owner", allow_admin_manage_shared=True
    )
    if ws.kind == "private":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nao e possivel excluir a pasta Home")

    blob_keys = [
        key
        for key in db.scalars(
            select(Node.storage_key).where(Node.workspace_id == ws.id, Node.storage_key.is_not(None))
        ).all()
        if key
    ]
    if user.id != ws.owner_id:
        audit(user, "shared_deleted", workspace=ws.id, name=ws.name)
    db.delete(ws)
    db.commit()
    for key in set(blob_keys):
        delete_blob_if_unreferenced(db, key)
    return {"ok": True}
