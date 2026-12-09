"""Every JSON error has one shape: {"detail": {"code", "message"}}."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.testclient import TestClient

from tweetnook.web import server
from tweetnook.web.deps import require_store, server_state

router = APIRouter()


@router.get("/plain")
def plain() -> None:
    raise HTTPException(status_code=404, detail="Tweet not found")


@router.get("/coded")
def coded() -> None:
    raise HTTPException(status_code=409, detail={"code": "like_order_changed", "message": "Retry."})


@router.get("/bare")
def bare() -> None:
    raise HTTPException(status_code=503)


@router.get("/limited")
def limited(limit: Annotated[int, Query(ge=1, le=10)] = 5) -> dict[str, int]:
    return {"limit": limit}


@router.get("/needs-store")
def needs_store(_store: Annotated[object, Depends(require_store)]) -> None:
    return None


def test_a_plain_message_gets_the_status_code(make_web_client) -> None:
    response = make_web_client(router).get("/plain")
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "not_found", "message": "Tweet not found"}}


def test_a_chosen_code_is_kept(make_web_client) -> None:
    response = make_web_client(router).get("/coded")
    assert response.json() == {"detail": {"code": "like_order_changed", "message": "Retry."}}


def test_an_error_without_a_message_uses_the_status_phrase(make_web_client) -> None:
    response = make_web_client(router).get("/bare")
    assert response.json() == {"detail": {"code": "unavailable", "message": "Service Unavailable"}}


def test_a_rejected_parameter_names_it_and_lists_every_problem(make_web_client) -> None:
    response = make_web_client(router).get("/limited", params={"limit": 50})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "invalid_request"
    assert detail["message"].startswith("query.limit: ")
    assert [issue["loc"] for issue in detail["errors"]] == [["query", "limit"]]


def test_the_archive_dependency_keeps_its_code(make_web_client) -> None:
    response = make_web_client(router).get("/needs-store")
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "archive_not_ready"


def test_the_real_app_answers_unknown_paths_and_wrong_passwords_in_the_same_shape() -> None:
    # Without its lifespan the app opens no archive; any configured password asks for a login.
    server_state["password_hash"] = "unused"
    client = TestClient(server.app)
    unknown = client.get("/api/v1/no-such-thing")
    assert unknown.status_code == 404
    assert unknown.json() == {"detail": {"code": "not_found", "message": "Not Found"}}

    refused = client.get("/api/v1/about")
    assert refused.status_code == 401
    assert refused.headers["www-authenticate"] == "Basic"
    assert refused.json() == {"detail": {"code": "unauthorized", "message": "Incorrect password"}}
