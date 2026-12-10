"""A lighter copy of a large progressive JPEG, cut from the file itself.

A progressive JPEG sends every coefficient coarsely first, then refinement scans that add
the last bit of precision to the AC coefficients. Those trailing refinements are close to
half of a photo's bytes, and at the size the feed shows a picture they change little.
Dropping them leaves a complete picture at full size, made without decoding the file or
storing a copy. The media viewer still loads the original.
"""

from __future__ import annotations

# Below this, the bytes saved don't outweigh reading the file into memory.
PREVIEW_MIN_BYTES = 200_000

_SOF2 = 0xC2  # start of frame, progressive DCT
_SOS = 0xDA
_EOI = b"\xff\xd9"


def _entropy_end(data: bytes, start: int) -> int:
    """The offset of the first marker after a scan's entropy-coded data."""
    position = start
    while True:
        position = data.index(b"\xff", position)
        following = data[position + 1]
        # FF00 is a stuffed FF byte, FFD0-FFD7 a restart marker, and FFFF fill before a marker.
        if following == 0x00 or 0xD0 <= following <= 0xD7:
            position += 2
        elif following == 0xFF:
            position += 1
        else:
            return position


def progressive_preview(data: bytes) -> bytes | None:
    """The JPEG without its trailing AC refinement scans, or None if it has none to drop.

    Returns None for anything that isn't a well-formed progressive JPEG.
    """
    try:
        if data[:2] != b"\xff\xd8":
            return None
        progressive = False
        scans: list[tuple[int, bool]] = []  # (end of the scan's data, is an AC refinement)
        position = 2
        while position < len(data):
            if data[position] != 0xFF:
                return None
            marker = data[position + 1]
            if marker == 0xFF:
                position += 1
                continue
            if marker == _EOI[1]:
                break
            length = int.from_bytes(data[position + 2 : position + 4], "big")
            if marker == _SOF2:
                progressive = True
            if marker != _SOS:
                position += 2 + length
                continue
            header = data[position + 4 : position + 2 + length]
            components = header[0]
            spectral_start = header[1 + 2 * components]
            approximation_high = header[3 + 2 * components] >> 4
            end = _entropy_end(data, position + 2 + length)
            scans.append((end, spectral_start > 0 and approximation_high > 0))
            position = end
    except (IndexError, ValueError):
        return None
    if not progressive or not scans:
        return None
    kept = len(scans)
    while kept > 0 and scans[kept - 1][1]:
        kept -= 1
    if kept == len(scans) or kept == 0:
        return None
    return data[: scans[kept - 1][0]] + _EOI


def read_preview(path: str) -> bytes | None:
    with open(path, "rb") as file:
        return progressive_preview(file.read())
