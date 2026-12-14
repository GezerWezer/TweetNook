"""Images an agent looks at: downscaled photos, contact sheets and frames from videos.

An agent's cost grows with every image it reads, so each is a small JPEG: a photo at most
768 pixels on a side, unless the agent asks for a closer look. A post with many photos is
packed into numbered sheets the agent can zoom into, and a video becomes one grid of six
frames instead of a poster, which is often a black or title frame.
"""

from __future__ import annotations

import io
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from tweetnook.config import XDGPaths

IMAGE_SIZE = 768
FRAME_COUNT = 6
# A closer look at a video when an agent asks for frames: 3x3 at 512px matches image zoom's
# 1536px width while covering more of the clip.
ZOOM_FRAME_COUNT = 9
ZOOM_FRAME_CELL = 512
# A post with this many photos is sent as contact sheets of up to SHEET_TILES each.
SHEET_FROM = 5
SHEET_TILES = 9
# A photo past these loses its small text at IMAGE_SIZE: any large one, or a smaller one so
# long and narrow (a scrolled page, a chat log) that its short side ends up a sliver.
LARGE_SIDE = 1600
NARROW_SIDE = 1000
NARROW_RATIO = 2.5
JPEG_QUALITY = 80


class MediaError(ValueError):
    """The media can't be shown: not saved, not readable, or not that kind."""


@dataclass(frozen=True)
class Frames:
    jpeg: bytes
    # Where each frame was taken, in seconds, in grid order.
    seconds: list[float]


def saved_media_file(paths: XDGPaths, relative: str | None) -> Path | None:
    """The file a saved media path names, or None when it isn't saved.

    Saved paths are relative to the data folder; resolving links keeps a stray ``..`` or a
    link from naming a file outside the media folder, as the media routes do.
    """
    if not relative:
        return None
    root = os.path.realpath(paths.media_dir)
    target = os.path.realpath(os.path.join(paths.data_dir, relative))
    if not target.startswith(root + os.sep) or not os.path.isfile(target):
        return None
    return Path(target)


def loses_small_text(path: Path) -> bool:
    """Whether a photo's small text may be unreadable at IMAGE_SIZE, by the size its header
    gives. True for a photo that can't be read, which the agent isn't shown at all."""
    from PIL import Image

    try:
        with Image.open(path) as source:
            short, long = sorted(source.size)
    except (OSError, Image.DecompressionBombError):
        return True
    return long > LARGE_SIDE or (long > NARROW_SIDE and long >= NARROW_RATIO * short)


def photo_jpeg(path: Path, size: int = IMAGE_SIZE) -> bytes:
    from PIL import Image

    try:
        with Image.open(path) as source:
            source.thumbnail((size, size))
            return _jpeg(source.convert("RGB"))
    except OSError as exc:
        raise MediaError("the image can't be read") from exc


def contact_sheet(tiles: list[tuple[str, Path]], cell: int = IMAGE_SIZE // 2) -> bytes:
    """Photos packed into one labeled grid; unreadable ones are left out."""
    from PIL import Image

    images: list[tuple[str, Any]] = []
    for label, path in tiles:
        try:
            with Image.open(path) as source:
                images.append((label, source.convert("RGB")))
        except OSError:
            continue
    if not images:
        raise MediaError("none of the images can be read")
    return _grid(images, cell)


def video_frames(
    path: Path, *, frame_count: int = FRAME_COUNT, cell: int = IMAGE_SIZE // 2
) -> Frames:
    """Frames spread through a video, as one grid; one image costs far less than separate ones."""
    import cv2
    from PIL import Image

    capture = cv2.VideoCapture(str(path))
    frames: list[tuple[str, Any]] = []
    seconds: list[float] = []
    try:
        total = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = capture.get(cv2.CAP_PROP_FPS) or 0
        # Skip the first and last few percent, which are often fades.
        if frame_count <= 1:
            positions = [total // 2] if total > 0 else []
        else:
            step = 0.9 / (frame_count - 1)
            positions = sorted({int(total * (0.05 + step * i)) for i in range(frame_count)})
        for position in positions if total > 0 else []:
            capture.set(cv2.CAP_PROP_POS_FRAMES, position)
            ok, frame = capture.read()
            if not ok:
                continue
            at = round(position / fps, 1) if fps else float(position)
            frames.append((f"{at}s", Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))))
            seconds.append(at)
    finally:
        capture.release()
    if not frames:
        raise MediaError("no frames can be read from the video")
    return Frames(_grid(frames, cell), seconds)


def _grid(tiles: list[tuple[str, Any]], cell: int) -> bytes:
    """Labeled tiles left to right, top to bottom: two columns up to four, else three."""
    from PIL import Image, ImageDraw

    for _label, image in tiles:
        image.thumbnail((cell, cell))
    width = max(image.width for _label, image in tiles)
    height = max(image.height for _label, image in tiles)
    columns = 3 if len(tiles) > 4 else 2
    rows = -(-len(tiles) // columns)
    grid = Image.new("RGB", (columns * width, rows * height), "black")
    draw = ImageDraw.Draw(grid)
    for index, (label, image) in enumerate(tiles):
        x, y = (index % columns) * width, (index // columns) * height
        grid.paste(image, (x, y))
        draw.rectangle((x, y, x + 8 + 7 * len(label), y + 16), fill="black")
        draw.text((x + 4, y + 2), label, fill="white")
    return _jpeg(grid)


def _jpeg(image: Any) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=JPEG_QUALITY)
    return buffer.getvalue()
