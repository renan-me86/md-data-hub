from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.compression import SelectiveGZip
from app.config import DEFAULT_PASSWORDS, get_settings
from app.db import get_session_factory, init_db
from app.models import User
from app.routers import auth, files, plots, tables, users, workspaces
from app.security import ensure_user_home, hash_password


def seed_default_admin() -> None:
    settings = get_settings()
    session_factory = get_session_factory()
    with session_factory() as db:
        any_user = db.scalar(select(User.id).limit(1))
        if any_user is None:
            admin = User(
                username=settings.admin_user.strip().lower(),
                display_name=settings.admin_display_name,
                password_hash=hash_password(settings.admin_password),
                role="admin",
                is_active=True,
                must_change_password=settings.admin_password in DEFAULT_PASSWORDS,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
            ensure_user_home(db, admin)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    seed_default_admin()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="MD Data Hub", version="1.0.0", lifespan=lifespan)

    @app.exception_handler(IntegrityError)
    def conflict(_request, _exc):
        # duas criações simultâneas com o mesmo nome
        return JSONResponse(status_code=409, content={"detail": "Conflito: o item ja existe"})

    app.add_middleware(SelectiveGZip)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    app.include_router(auth.router)
    app.include_router(users.router)
    app.include_router(workspaces.router)
    app.include_router(files.router)
    app.include_router(tables.router)
    app.include_router(plots.router)

    static_dir = Path(__file__).resolve().parent.parent / "static"
    if static_dir.exists() and (static_dir / "index.html").exists():
        assets_dir = static_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str):
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Endpoint nao encontrado")
            candidate = (static_dir / full_path).resolve()
            if full_path and candidate.is_file() and static_dir.resolve() in candidate.parents:
                return FileResponse(str(candidate))
            return FileResponse(str(static_dir / "index.html"))

    return app


app = create_app()
