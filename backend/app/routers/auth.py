import time

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import User
from app.security import (
    SESSION_COOKIE_NAME,
    create_session_token,
    ensure_user_home,
    get_session_user,
    hash_password,
    revoke_token,
    rotate_session_key,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=4, max_length=256)


class AuthUserResponse(BaseModel):
    id: int
    username: str
    display_name: str
    role: str
    is_active: bool
    must_change_password: bool
    home_workspace_id: int


def _serialize_auth_user(db: Session, user: User) -> AuthUserResponse:
    home = ensure_user_home(db, user)
    return AuthUserResponse(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        is_active=user.is_active,
        must_change_password=user.must_change_password,
        home_workspace_id=home.id,
    )


LOGIN_MAX_FAILURES = 5
LOGIN_WINDOW_SECONDS = 300


def _set_session_cookie(response: Response, user: User) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=create_session_token(user),
        httponly=True,
        samesite="lax",
        secure=False,
        max_age=get_settings().session_expire_hours * 3600,
        path="/",
    )


@router.post("/login", response_model=AuthUserResponse)
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    # Por (computador, login): errar de outra máquina não tranca a conta de ninguém
    key = (request.client.host if request.client else "", username)
    failures: dict[tuple[str, str], list[float]] = request.app.state.login_failures
    now = time.monotonic()
    recent = [t for t in failures.get(key, []) if now - t < LOGIN_WINDOW_SECONDS]
    if len(recent) >= LOGIN_MAX_FAILURES:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitas tentativas. Aguarde 5 minutos.",
        )
    user = db.scalar(select(User).where(User.username == username))
    if user is None or not verify_password(payload.password, user.password_hash):
        failures[key] = [*recent, now]
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario ou senha incorretos")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Conta desativada pelo administrador")

    failures.pop(key, None)
    _set_session_cookie(response, user)
    return _serialize_auth_user(db, user)


@router.post("/logout")
def logout(
    response: Response,
    mdhub_session: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_db),
):
    revoke_token(db, mdhub_session)
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me", response_model=AuthUserResponse)
def me(user: User = Depends(get_session_user), db: Session = Depends(get_db)):
    return _serialize_auth_user(db, user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    user: User = Depends(get_session_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Senha atual incorreta")
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A nova senha deve ser diferente da atual")
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    rotate_session_key(user)  # encerra as outras sessões; esta recebe um cookie novo
    db.commit()
    _set_session_cookie(response, user)
    return {"ok": True}
