"""Gzip só onde compensa: o bundle da interface e as respostas grandes de dados (não os downloads)."""
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send


class SelectiveGZip:
    def __init__(self, app: ASGIApp) -> None:
        self.plain = app
        self.compressed = GZipMiddleware(app, minimum_size=2048, compresslevel=5)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        wanted = scope["type"] == "http" and (
            path.startswith("/assets/") or path == "/api/plots/query" or path.endswith("/table")
        )
        await (self.compressed if wanted else self.plain)(scope, receive, send)
