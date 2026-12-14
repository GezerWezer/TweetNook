"""Text read from a post's images and videos by `tweetnook ocr run`."""

from fastapi import APIRouter, Depends

from tweetnook.storage.ocr import ocr_post_text
from tweetnook.web.deps import API_V1, require_known_tweet, require_store, verify_api_credentials
from tweetnook.web.responses import json_response
from tweetnook.web.runs import iso_time
from tweetnook.web.schemas.common import PostId, errors
from tweetnook.web.schemas.ocr import PostOcr

router = APIRouter(prefix=API_V1, tags=["Posts"], responses=errors(401, 503))


@router.get(
    "/tweets/{tweet_id}/ocr",
    response_model=PostOcr,
    response_description="Text read from the post's media, with each line's position.",
    operation_id="getTweetOcr",
    summary="Get text in media",
    responses=errors(404, descriptions={404: "Post not found in the archive (code `not_found`)."}),
)
def api_tweet_ocr(
    tweet_id: PostId,
    store=Depends(require_store),  # noqa: B008
    _auth: bool = Depends(verify_api_credentials),
):
    """Return the text `tweetnook ocr run` read from a post's photos, link-card images, video
    posters and video frames, with where each line sits in its image. OCR reads saved posts and
    the posts they quote or link to, once their media is downloaded; `parts` is empty until it
    reaches this one."""
    require_known_tweet(store, tweet_id)
    payload = ocr_post_text(store.db_path, tweet_id) or {
        "tweet_id": tweet_id,
        "text": "",
        "parts": [],
        "readings": [],
    }
    for part in payload["parts"]:
        part["read_at"] = iso_time(part["read_at"])
    return json_response(payload)
