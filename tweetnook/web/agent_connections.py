"""Which AI agent last reached each MCP server, so Settings can say one is connected.

MCP clients send separate requests and hold no connection open, so what is known is that one
got through with the app password, not that it still could. The record carries a fingerprint
of the password it used: once that password is replaced, in Settings or from the command line,
the agent holding the old one is locked out and no longer counts.
"""

from __future__ import annotations

import hashlib
import json
import threading
import time
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from tweetnook.core.fileio import atomic_write_json
from tweetnook.web.deps import server_state

# A run makes a request every few seconds; the saved time only needs to be about right.
SAVE_SECONDS = 60


class AgentConnections:
    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()
        self._saved_at: dict[str, float] = {}
        self._seen = _read(path)

    def record(self, kind: str, password: str, client: str) -> None:
        """A client reached the ``kind`` server with ``password``. ``client`` is empty for one
        that didn't name itself, such as an agent checking its setup with curl."""
        now = time.time()
        mark = _fingerprint(password)
        with self._lock:
            last = self._seen.get(kind)
            if last is None or last["password"] != mark:
                last = None
            known = last["client"] if last else ""
            self._seen[kind] = {
                "client": client or known,
                "password": mark,
                "connected_at": last["connected_at"] if last else now,
                "last_used_at": now,
            }
            named = bool(client) and not known
            if last and not named and now - self._saved_at.get(kind, 0) < SAVE_SECONDS:
                return
            self._saved_at[kind] = now
            try:
                atomic_write_json(self.path, self._seen, mode=0o600)
            except OSError:
                pass  # Known until the server restarts, then again from the agent's next call.

    def get(self, kind: str, passwords: Iterable[str | None]) -> dict[str, Any] | None:
        """The agent that reached the ``kind`` server with one of its current ``passwords``."""
        marks = {_fingerprint(password) for password in passwords if password}
        with self._lock:
            seen = self._seen.get(kind)
            if seen is None or seen["password"] not in marks:
                return None
            return {key: value for key, value in seen.items() if key != "password"}


def agent_connections() -> AgentConnections | None:
    """The running server's record, or None before it has a data folder."""
    paths = server_state.get("paths")
    if paths is None:
        return None
    connections = server_state.get("agent_connections")
    if connections is None or connections.path != paths.agent_connections_file:
        connections = AgentConnections(paths.agent_connections_file)
        server_state["agent_connections"] = connections
    return connections


def _fingerprint(password: str) -> str:
    # App passwords are long and random, so a plain hash gives nothing away.
    return hashlib.sha256(password.encode()).hexdigest()[:16]


def _read(path: Path) -> dict[str, dict[str, Any]]:
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(saved, dict):
        return {}
    return {kind: seen for kind, seen in saved.items() if _valid(seen)}


def _valid(seen: Any) -> bool:
    return (
        isinstance(seen, dict)
        and isinstance(seen.get("client"), str)
        and isinstance(seen.get("password"), str)
        and all(isinstance(seen.get(key), int | float) for key in ("connected_at", "last_used_at"))
    )
