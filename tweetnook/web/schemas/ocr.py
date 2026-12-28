"""Text read from posts' images and videos by `tweetnook ocr run`."""

from __future__ import annotations

from pydantic import Field

from tweetnook.web.schemas.common import ApiModel, Time


class OcrLine(ApiModel):
    repeats_caption: bool = Field(False, description="The line repeats speech near this frame.")
    """One line of text read from an image or video frame."""

    text: str = Field(description="The line's text.")
    score: float = Field(description="The recogniser's confidence, from 0 to 1.")
    box: list[list[int]] = Field(
        description="The line's four corners as `[x, y]` pairs, clockwise from the top left, in "
        "the pixels of the image or frame (`width` by `height`) it was read from."
    )
    words: list[list[float]] | None = Field(
        None,
        description="Where each word of `text` lies along `box`, as `[start, end]` fractions of "
        "its length from the left edge (0) to the right edge (1); cut `box` at them for a word's "
        "box. Words are runs of letters and digits, as search splits text, so CJK text without "
        "spaces is one word. Words with no space between them, as in `end-to-end`, are placed by "
        "their letters' rough widths. Omitted when the reader couldn't place the words.",
    )
    span: list[int] | None = Field(
        None,
        description="For a line read from video frames, when it is on screen: `[from, until]` in "
        "milliseconds, from the first frame showing it to the frame after the last. Omitted for "
        "images and posters, and for frames read before OCR followed captions through a video.",
    )


class OcrReading(ApiModel):
    """The lines read from one image or video frame, in reading order."""

    media_key: str = Field(description="`media_key` of the post's media item read.")
    part: str = Field(
        description="What was read: `image` (a photo or link-card image), `poster` (a video's "
        "or GIF's poster) or `frames` (frames read through a video or GIF). New values may "
        "appear."
    )
    time_ms: int | None = Field(
        description="For `frames`, the time in milliseconds of the frame its lines were read "
        "from; `null` otherwise."
    )
    width: int = Field(description="Width in pixels of the image or frame read.")
    height: int = Field(description="Height in pixels of the image or frame read.")
    lines: list[OcrLine] = Field(description="Lines read, top to bottom and left to right.")


class OcrMatchLine(OcrLine):
    """A line containing a search term."""

    matched: list[int] = Field(
        description="Indexes of the words of `text` that matched, counting as `words` does."
    )


class OcrMatch(OcrReading):
    """An image or video frame with lines that contain a search term, and only those lines."""

    lines: list[OcrMatchLine] = Field(description="Matching lines, in reading order.")  # type: ignore[assignment]


class OcrPartState(ApiModel):
    """When one part of a media item was read, and whether reading it failed."""

    media_key: str = Field(description="`media_key` of the media item.")
    part: str = Field(description="The part read; see `OcrReading.part`.")
    reader: str = Field(
        description="The OCR model and rules that read it. A part read by an older reader is "
        "read again by the next run."
    )
    read_at: Time | None = Field(description="When it was read.")
    error: str | None = Field(description="Why the file couldn't be read; `null` if it was.")


class PostOcr(ApiModel):
    """Text read from a post's images and videos, returned by `GET /api/v1/tweets/{id}/ocr`."""

    tweet_id: str = Field(description="Numeric X post ID.")
    text: str = Field(
        description="All lines read from the post's media, each kept once, joined with "
        "newlines: what search matches. Empty when no text was found or nothing is read yet."
    )
    parts: list[OcrPartState] = Field(
        description="Each part of the post's media read so far, in media order. Empty when OCR "
        "hasn't reached the post, or its media isn't downloaded."
    )
    readings: list[OcrReading] = Field(
        description="Each image or frame in which text was found, in media order; a video's "
        "poster comes before its frames, which are in time order."
    )
