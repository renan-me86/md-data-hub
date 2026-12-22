import secrets
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from fastapi import Cookie, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import RevokedToken, User, Workspace

SESSION_COOKIE_NAME = "mdhub_session"


def hash_password(password: str) -> str:
    if len(password.encode("utf-8")) > 72:  # limite do bcrypt; acima disso ele falha
        raise HTTPException(status_code=400, detail="Senha longa demais (maximo de 72 bytes)")
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_session_token(user: User) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "sk": user.session_key,
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=settings.session_expire_hours)).timestamp()),
    }
    return jwt.encode(payload, settings.signing_key, algorithm="HS256")


def decode_session_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(
            token, get_settings().signing_key, algorithms=["HS256"],
            options={"require": ["sub", "sk", "jti", "exp"]},
        )
        int(payload["sub"])
        return payload
    except Exception:
        return None


def rotate_session_key(user: User) -> None:
    user.session_key = secrets.token_hex(16)


def revoke_token(db: Session, token: str | None) -> None:
    payload = decode_session_token(token) if token else None
    if payload is None:
        return
    db.execute(delete(RevokedToken).where(RevokedToken.expires_at < int(datetime.now(timezone.utc).timestamp())))
    if db.get(RevokedToken, payload["jti"]) is None:
        db.add(RevokedToken(jti=payload["jti"], expires_at=int(payload["exp"])))
    db.commit()


def ensure_user_home(db: Session, user: User) -> Workspace:
    home = db.scalar(
        select(Workspace).where(
            Workspace.owner_id == user.id,
            Workspace.kind == "private",
        )
    )
    if home is None:
        home = Workspace(
            name="Minha Home",
            kind="private",
            owner_id=user.id,
        )
        db.add(home)
        db.commit()
        db.refresh(home)
    return home


def get_session_user(
    mdhub_session: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> User:
    """Sessão válida, mesmo com troca de senha pendente (só /me e /change-password usam direto)."""
    if not mdhub_session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Autenticacao necessaria")
    payload = decode_session_token(mdhub_session)
    if payload is None or db.get(RevokedToken, payload["jti"]) is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessao invalida ou expirada")
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active or user.session_key != payload["sk"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessao invalida ou expirada")
    return user


def get_current_user(user: User = Depends(get_session_user)) -> User:
    if user.must_change_password:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Troque sua senha para continuar")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito a administradores")
    return user
