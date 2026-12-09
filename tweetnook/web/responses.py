"""JSON responses serialized once, without FastAPI's response validation."""

from __future__ import annotations

from typing import Any

from fastapi.encoders import jsonable_encoder
from fastapi.responses import Response

from tweetnook.core import fastjson


def json_response(
    payload: Any, *, status_code: int = 200, headers: dict[str, str] | None = None
) -> Response:
    """``payload`` as a JSON response, serialized directly with orjson.

    A handler that returns a value instead has FastAPI run its generic encoder over the
    whole tree, and validate it again against any declared response model. The public
    API's models only document responses, so its handlers return this.
    """
    try:
        body = fastjson.dumps(payload)
    except TypeError:
        # A value JSON has no type for (a set, a path); FastAPI's encoder converts it.
        body = fastjson.dumps(jsonable_encoder(payload))
    return Response(body, status_code=status_code, headers=headers, media_type="application/json")
