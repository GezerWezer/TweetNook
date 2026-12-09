from tests.search.conftest import _real_store, _row
from tweetnook.web.routes import tweets


def test_web_search_accepts_a_pasted_post_link(tmp_path, make_web_client):
    store = _real_store(tmp_path, [_row("1", "first post"), _row("2", "second post")])
    try:
        client = make_web_client(tweets.router, store=store)
        response = client.get("/api/v1/tweets", params={"q": "https://x.com/alice/status/1?s=20"})
        assert response.status_code == 200
        assert [row["tweet_id"] for row in response.json()["tweets"]] == ["1"]
    finally:
        store.close()
