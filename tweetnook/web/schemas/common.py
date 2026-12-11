"""Base models and error responses shared by the public API's documentation."""

from __future__ import annotations

from typing import Annotated, Any, ClassVar

from fastapi import Path
from pydantic import BaseModel, ConfigDict, Field

# Parameters are declared with Annotated so a handler called directly, as the tests call
# them, gets the plain default rather than FastAPI's marker object.
PostId = Annotated[str, Path(description="The post's X ID.")]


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
            "A stable identifier. Specific codes such as `setup_required` or "
            "`archive_not_ready` name a state; otherwise it names the status, such as "
            "`not_found`, `conflict` or `invalid_request`."
        )
    )
    message: str = Field(description="A sentence for people; don't parse it.")
    errors: list[ValidationIssue] | None = Field(
        None, description="With `invalid_request`: each invalid parameter or body field."
    )


class ErrorResponse(ApiModel):
    detail: ErrorDetail


def errors(*codes: int) -> dict[int | str, dict[str, Any]]:
    """OpenAPI responses for the listed error statuses."""
    return {code: {"model": ErrorResponse, "description": ERROR_MEANINGS[code]} for code in codes}


ERROR_MEANINGS = {
    400: "The search query or cursor is invalid, or the parameters don't go together.",
    401: "The app password (a bearer token) or the browser's session cookie is missing or wrong.",
    404: "Nothing exists at this ID.",
    409: "The request conflicts with the current state; the message says how.",
    422: "A parameter or the request body is invalid.",
    503: "The archive or job service is still starting.",
    500: "The server failed unexpectedly (code `internal_error`); the traceback is in its log.",
}
