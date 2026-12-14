"""Base models and error responses shared by the public API's documentation."""

from __future__ import annotations

from typing import Annotated, Any, ClassVar

from fastapi import Path
from pydantic import BaseModel, ConfigDict, Field, WithJsonSchema

# Parameters are declared with Annotated so a handler called directly, as the tests call
# them, gets the plain default rather than FastAPI's marker object.
PostId = Annotated[str, Path(description="Numeric X post ID.")]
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
    """Details for a single invalid parameter or request body field."""

    loc: list[str | int] = Field(
        description='Location of the invalid value (for example, `["query", "limit"]`).'
    )
    msg: str = Field(description="Human-readable explanation of the validation error.")
    type: str = Field(description="Machine-readable validation error type.")


class ErrorDetail(ApiModel):
    """Structured error payload returned inside `ErrorResponse.detail`."""

    code: str = Field(
        description=(
            "Stable machine-readable error code. See the Errors section in the Overview and each "
            "operation's responses for possible codes. Handle unknown codes by their HTTP status."
        )
    )
    message: str = Field(
        description="Human-readable summary for display or logs; do not parse programmatically."
    )
    errors: list[ValidationIssue] | None = Field(
        None,
        description="Per-field validation issues; present only when `code` is `invalid_request`.",
    )


class ErrorResponse(ApiModel):
    """Standard JSON error envelope returned for API errors."""

    detail: ErrorDetail = Field(description="Structured error details.")


def errors(
    *statuses: int,
    codes: dict[int, str] | None = None,
    descriptions: dict[int, str] | None = None,
) -> dict[int | str, dict[str, Any]]:
    """OpenAPI responses for the listed error statuses.

    ``descriptions`` overrides the default sentence for a status when a route has a more
    specific failure condition; ``codes`` appends an operation's specific code list.
    """
    codes = codes or {}
    descriptions = descriptions or {}
    return {
        status: {
            "model": ErrorResponse,
            "description": descriptions[status]
            if status in descriptions
            else ERROR_MEANINGS[status] + (f" Code {codes[status]}." if status in codes else ""),
        }
        for status in statuses
    }


ERROR_MEANINGS = {
    400: "Invalid request parameters.",
    401: "Missing or invalid credentials (code `unauthorized`). Provide a valid bearer app "
    "password or browser session cookie.",
    403: "Forbidden. Either a read-only app password attempted a write (code `read_only`) or a "
    "browser sent a cross-origin write (code `cross_origin`).",
    404: "Requested resource not found (code `not_found`).",
    409: "Request conflicts with the current server state.",
    422: "Request parameters or body failed validation (code `invalid_request`). See "
    "`detail.errors` for per-field details.",
    503: "Archive is still opening or initializing (code `archive_not_ready`). Retry shortly.",
    500: "Unexpected server error (code `internal_error`). Check the server log for the traceback.",
}
