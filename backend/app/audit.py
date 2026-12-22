"""Registro em data/audit.log das ações administrativas que alcançam contas ou dados de outras pessoas."""
import json
import logging
from datetime import datetime, timezone

from app.config import get_settings
from app.models import User

_log = logging.getLogger("mdhub.audit")


def audit(actor: User, action: str, **details: object) -> None:
    entry = {
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "actor": f"@{actor.username}",
        "action": action,
        **details,
    }
    line = json.dumps(entry, ensure_ascii=False)
    path = get_settings().data_path / "audit.log"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")
    _log.info(line)
