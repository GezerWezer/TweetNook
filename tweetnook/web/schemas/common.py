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


class ErrorDetail(ApiModel):
    code: str = Field(description="A stable identifier, such as `setup_required`.")
    message: str


class ValidationIssue(OpenModel):
    loc: list[str | int]
    msg: str
    type: str


class ErrorResponse(ApiModel):
    detail: str | ErrorDetail | list[ValidationIssue] = Field(
        description="A message, a coded error, or the request's validation problems."
    )


def errors(*codes: int) -> dict[int | str, dict[str, Any]]:
    """OpenAPI responses for the listed error statuses."""
    return {code: {"model": ErrorResponse, "description": ERROR_MEANINGS[code]} for code in codes}


ERROR_MEANINGS = {
    400: "The search query, cursor or collection is invalid.",
    401: "The password is missing or wrong (HTTP Basic, or the browser's session cookie).",
    404: "Nothing exists at this ID.",
    409: "The request conflicts with the current state; the message says how.",
    422: "A parameter or the request body is invalid.",
    503: "The archive or job service is still starting.",
}
