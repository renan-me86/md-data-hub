"""Sincroniza o usuario administrador principal em data/app.db com ADMIN_USER,
ADMIN_PASSWORD e ADMIN_DISPLAY_NAME definidos no arquivo .env, preservando
pastas e arquivos existentes."""
import sys
from pathlib import Path
from sqlalchemy import select

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import DEFAULT_PASSWORDS, get_settings  # noqa: E402
from app.db import get_session_factory, init_db  # noqa: E402
from app.models import User  # noqa: E402
from app.security import ensure_user_home, hash_password, rotate_session_key  # noqa: E402


def main() -> None:
    init_db()
    settings = get_settings()
    target_username = settings.admin_user.strip().lower()
    target_display = settings.admin_display_name.strip() or target_username

    with get_session_factory()() as db:
        admin = db.scalar(
            select(User).where(User.role == "admin").order_by(User.id.asc()).limit(1)
        )
        if admin is None:
            admin = User(
                username=target_username,
                display_name=target_display,
                password_hash=hash_password(settings.admin_password),
                role="admin",
                is_active=True,
                must_change_password=settings.admin_password in DEFAULT_PASSWORDS,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
            ensure_user_home(db, admin)
            print(f"Conta admin criada: @{admin.username}")
            return

        # Check conflict if another non-primary user already has target_username
        conflict = db.scalar(
            select(User).where(User.username == target_username, User.id != admin.id)
        )
        if conflict is not None:
            print(f"ERRO: ja existe outro usuario com login '@{target_username}'.")
            sys.exit(1)

        old_username = admin.username
        admin.username = target_username
        admin.display_name = target_display
        admin.password_hash = hash_password(settings.admin_password)
        admin.is_active = True
        admin.must_change_password = settings.admin_password in DEFAULT_PASSWORDS
        rotate_session_key(admin)
        db.commit()
        ensure_user_home(db, admin)
        print(f"Admin atualizado com sucesso: @{old_username} -> @{admin.username} (arquivos e Home preservados).")


if __name__ == "__main__":
    main()
