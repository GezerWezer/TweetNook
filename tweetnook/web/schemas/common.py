"""Base models and error responses shared by the public API's documentation."""

from __future__ import annotations

from typing import Annotated, Any, ClassVar

from fastapi import Path
from pydantic import BaseModel, ConfigDict, Field, WithJsonSchema

# Parameters are declared with Annotated so a handler called directly, as the tests call
# them, gets the plain default rather than FastAPI's marker object.
PostId = Annotated[str, Path(description="The post's X ID.")]
# Every time the API sends: ISO 8601 UTC with Z, to the second (run times to the millisecond).
Time = Annotated[str, WithJsonSchema({"type": "string", "format": "date-time"})]


class ApiModel(BaseModel):
    """A documented object. Clients must accept fields added in later releases."""

    model_config = ConfigDict(extra="allow")
    # The contract test reports fields a response carries but its model doesn't list. An
    # open model lists only its main fields, and others may appear without notice.
    open: ClassVar[bool] = False


class OpenModel(ApiModel):
    open: ClassVar[bool] = True


class ValidationIssue(OpenModel):
    loc: list[str | int]
    msg: str
    type: str


class ErrorDetail(ApiModel):
    code: str = Field(
        description=(
            "A stable identifier; each response lists the codes it can carry. They are "
            "`unauthorized` (401), `not_found` (404), `invalid_request` (422), "
            "`internal_error` (500), `archive_not_ready` and `unavailable` (503); "
            "`invalid_query`, `invalid_cursor` and `invalid_sort` (400); `setup_required`, "
            "`cursor_expired`, `already_running`, `already_queued`, `server_stopping`, "
            "`not_queued`, `not_running`, `not_stoppable` and `stop_failed` (409); "
            "`invalid_options` (422); and `start_failed` (503). New codes may appear: "
            "treat an unknown one by its HTTP status."
        )
    )
    message: str = Field(description="A sentence for people; don't parse it.")
    errors: list[ValidationIssue] | None = Field(
        None,
        description="With `invalid_request` or `invalid_options`: each invalid parameter or "
        "body field.",
    )


class ErrorResponse(ApiModel):
    detail: ErrorDetail


def errors(*statuses: int, codes: dict[int, str] | None = None) -> dict[int | str, dict[str, Any]]:
    """OpenAPI responses for the listed error statuses; ``codes`` names an operation's own
    error codes for a status, as a phrase such as "`not_queued`"."""
    codes = codes or {}
    return {
        status: {
            "model": ErrorResponse,
            "description": ERROR_MEANINGS[status]
            + (f" Code {codes[status]}." if status in codes else ""),
        }
        for status in statuses
    }


ERROR_MEANINGS = {
    400: "The search query or cursor is invalid, or the parameters don't go together.",
    401: "The app password (a bearer token) or the browser's session cookie is missing or "
    "wrong (code `unauthorized`).",
    404: "Nothing exists at this ID (code `not_found`).",
    409: "The request conflicts with the current state.",
    422: "A parameter or the request body is invalid (code `invalid_request`, with `errors`).",
    503: "The archive or job service is still starting (code `archive_not_ready` or "
    "`unavailable`).",
    500: "The server failed unexpectedly (code `internal_error`); the traceback is in its log.",
}
