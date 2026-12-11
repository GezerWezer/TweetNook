"""Opaque list cursors: the sort key of a page's last item, as URL-safe base64 JSON.

Each list continues after that key in its own order, so an item added or removed between
requests never shifts the next page the way an offset would.
"""

from __future__ import annotations

import base64
import binascii
import json
from typing import Any


def encode_cursor(route: str, selector: str | None, key: list[Any]) -> str:
    raw = json.dumps([route, selector, *key], separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str, route: str, selector: str | None, size: int) -> list[Any]:
    """Only continue the original list. Page size may change between requests."""
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        raw = base64.b64decode(padded, altchars=b"-_", validate=True)
        key = json.loads(raw)
    except (binascii.Error, TypeError, ValueError, RecursionError) as exc:
        raise ValueError("Invalid cursor.") from exc
    if not isinstance(key, list) or len(key) != size + 2 or key[:2] != [route, selector]:
        raise ValueError("Invalid cursor.")
    return key[2:]
