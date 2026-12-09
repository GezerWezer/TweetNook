"""One shape for every error: ``{"detail": {"code": ..., "message": ...}}``.

Handlers raise ``HTTPException`` with a plain message, or with a ``{"code", "message"}`` dict
when a client needs to tell the error apart from others with the same status. The handlers
here give a plain message the status's generic code, so clients read one shape everywhere.
"""

from __future__ import annotations

from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from tweetnook.web.responses import json_response
from tweetnook.web.schemas.common import ERROR_MEANINGS

STATUS_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "too_large",
    422: "invalid_request",
    429: "too_many_requests",
    500: "internal_error",
    502: "upstream_error",
    503: "unavailable",
}


def error_detail(status_code: int, detail: Any) -> dict[str, Any]:
    """``detail`` as ``{"code", "message"}``, keeping a code the raiser chose."""
    if isinstance(detail, dict):
        message = detail.get("message") or HTTPStatus(status_code).phrase
        return {**detail, "code": detail.get("code") or _code(status_code), "message": message}
    message = detail if isinstance(detail, str) and detail else HTTPStatus(status_code).phrase
    return {"code": _code(status_code), "message": message}


def error_body(code: str, message: str) -> dict[str, Any]:
    return {"detail": {"code": code, "message": message}}


def _code(status_code: int) -> str:
    return STATUS_CODES.get(status_code, "error")


async def http_error(_request: Request, exc: StarletteHTTPException) -> Response:
    return json_response(
        {"detail": error_detail(exc.status_code, exc.detail)},
        status_code=exc.status_code,
        headers=dict(exc.headers) if exc.headers else None,
    )


async def validation_error(_request: Request, exc: RequestValidationError) -> Response:
    issues = jsonable_encoder(exc.errors())
    first = issues[0] if issues else {}
    where = ".".join(str(part) for part in first.get("loc", ()))
    message = f"{where}: {first['msg']}" if where and first.get("msg") else "Invalid request."
    detail = {"code": "invalid_request", "message": message, "errors": issues}
    return json_response({"detail": detail}, status_code=422)


async def server_error(_request: Request, _exc: Exception) -> Response:
    # Starlette sends this and then re-raises, so the traceback is still logged. The message
    # stays generic: exception text can carry paths or data.
    return json_response(
        error_body("internal_error", "The server failed to handle the request."),
        status_code=500,
    )


def install_error_handlers(app: FastAPI) -> None:
    # Starlette types a handler as taking any Exception, though it passes only its own kind.
    app.add_exception_handler(StarletteHTTPException, http_error)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, validation_error)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, server_error)
    _document_validation_errors(app)


def _document_validation_errors(app: FastAPI) -> None:
    """Describe FastAPI's automatic 422 responses with the error shape ``validation_error`` sends.

    FastAPI documents them with its own list schema, which the handler above replaces.
    """
    build = app.openapi

    def openapi() -> dict[str, Any]:
        document = app.openapi_schema
        if document is None:
            document = build()
            for item in document.get("paths", {}).values():
                for operation in item.values():
                    response = operation.get("responses", {}).get("422")
                    if response is not None:
                        response["description"] = ERROR_MEANINGS[422]
                        response["content"] = {
                            "application/json": {
                                "schema": {"$ref": "#/components/schemas/ErrorResponse"}
                            }
                        }
            schemas = document.get("components", {}).get("schemas", {})
            schemas.pop("HTTPValidationError", None)
            schemas.pop("ValidationError", None)
        return document

    app.openapi = openapi
