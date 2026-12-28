"""Video subtitles saved with the archive."""

from .common import ApiModel


class CaptionMetadata(ApiModel):
    language: str
    auto: bool


class Cue(ApiModel):
    start_ms: int
    end_ms: int
    text: str


class CaptionMatch(Cue):
    media_key: str
    index: int


class CaptionTrack(CaptionMetadata):
    media_key: str
    index: int
    cues: list[Cue]


class PostCaptions(ApiModel):
    tweet_id: str
    tracks: list[CaptionTrack]
    text: str
    image_text: str
