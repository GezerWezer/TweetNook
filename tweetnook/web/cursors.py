"""Opaque list cursors: the sort key of a page's last item, as URL-safe base64 JSON.

Each list continues after that key in its own order, so an item added or removed between
requests never shifts the next page the way an offset would.
"""

from __future__ import annotations

import base64
import binascii
import json
from typing import Any


def encode_cursor(key: list[Any]) -> str:
    raw = json.dumps(key, separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str, size: int) -> list[Any]:
    """The key a cursor holds; ValueError unless it is a list of `size` values."""
    try:
        key = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
    except (binascii.Error, TypeError, ValueError) as exc:
        raise ValueError("Invalid cursor.") from exc
    if not isinstance(key, list) or len(key) != size:
        raise ValueError("Invalid cursor.")
    return key
