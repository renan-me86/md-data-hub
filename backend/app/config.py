import secrets
from functools import cached_property, lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent

_BUILTIN_SECRET = "dev-secret-change-in-production-mdhub-key-32bytes"
# Valores publicados no repositório: quem os conhece forjaria sessões
PUBLIC_SECRETS = {"", _BUILTIN_SECRET, "troque-esta-chave-secreta-por-uma-string-aleatoria-longa"}
DEFAULT_PASSWORDS = {"admin123", "admin"}


class Settings(BaseSettings):
    host: str = "0.0.0.0"
    port: int = 8000
    data_dir: str = "./data"
    secret_key: str = _BUILTIN_SECRET
    session_expire_hours: int = 168
    admin_user: str = "admin"
    admin_password: str = "admin123"
    admin_display_name: str = "Administrador"
    max_upload_mb: int = 500
    max_request_mb: int = 4096  # envio inteiro (pasta com muitos arquivos)

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def data_path(self) -> Path:
        p = Path(self.data_dir)
        return p.resolve() if p.is_absolute() else (PROJECT_ROOT / p).resolve()

    @property
    def db_path(self) -> Path:
        return self.data_path / "app.db"

    @property
    def blobs_path(self) -> Path:
        return self.data_path / "storage" / "blobs"

    @cached_property
    def signing_key(self) -> str:
        """SECRET_KEY do .env; se for um valor público, gera um próprio e guarda em data/secret.key."""
        if self.secret_key.strip() not in PUBLIC_SECRETS:
            return self.secret_key
        path = self.data_path / "secret.key"
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with path.open("x", encoding="utf-8") as fh:
                path.chmod(0o600)
                fh.write(secrets.token_hex(32))
        except FileExistsError:
            pass
        return path.read_text(encoding="utf-8").strip()

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
