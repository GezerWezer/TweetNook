import math
from pathlib import Path

from fastapi import APIRouter

from tweetnook.web.responses import json_response


def test_json_response_keeps_mixed_fallback_payload_valid(make_web_client):
    router = APIRouter()

    @router.get("/payload")
    def payload():
        return json_response({"big": 2**70, "nested": [{1: math.nan, "infinite": math.inf}]})

    response = make_web_client(router).get("/payload")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"
    assert response.json() == {
        "big": 1180591620717411303424,
        "nested": [{"1": None, "infinite": None}],
    }


def test_json_response_converts_values_json_has_no_type_for(make_web_client):
    router = APIRouter()

    @router.get("/payload")
    def payload():
        return json_response({"ids": {"7"}, "path": Path("media/a.jpg")}, status_code=202)

    response = make_web_client(router).get("/payload")

    assert response.status_code == 202
    assert response.json() == {"ids": ["7"], "path": "media/a.jpg"}
