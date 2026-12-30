"""Fetch X's HLS subtitle renditions with a shared byte budget per video."""

import asyncio
import html
import json
import re
from urllib.parse import urljoin, urlsplit

import httpx

from tweetnook.core.captions import Cue, Track, without_notes
from tweetnook.storage.backend import ArchiveStore
from tweetnook.storage.common import numeric_media_id

_LIMIT = 8_000_000
_TIME = re.compile(r"(?:(\d+):)?(\d\d):(\d\d)\.(\d{3})")
_ATTR = re.compile(r'([A-Z0-9-]+)=("[^"]*"|[^,]*)')
_READ_ERRORS = (httpx.HTTPError, ValueError, KeyError, IndexError)
# How many times in a row X may refuse one video before the rest wait for the next run.
_RATE_LIMIT_TRIES = 3


class RateLimited(Exception):
    """X asked for a pause of ``delay`` seconds before the next request."""

    def __init__(self, delay: int):
        super().__init__(f"Rate limited for {delay} seconds")
        self.delay = delay


def _url(base: str, ref: str, suffix: str) -> str:
    url = urljoin(base, ref)
    parts = urlsplit(url)
    if (
        parts.scheme != "https"
        or parts.netloc != "video.twimg.com"
        or not parts.path.endswith(suffix)
        or "\\" in url
        or any(c.isspace() for c in url)
    ):
        raise ValueError("Unexpected subtitle URL")
    return url


def _ms(value: str) -> int:
    match = _TIME.fullmatch(value)
    if not match:
        raise ValueError("Invalid cue time")
    h, m, s, ms = (int(n or 0) for n in match.groups())
    return ((h * 60 + m) * 60 + s) * 1000 + ms


def parse_vtt(data: str) -> list[Cue]:
    if not data.startswith("WEBVTT"):
        raise ValueError("Expected WebVTT")
    cues = []
    for block in re.split(r"\n\s*\n", data):
        lines = block.splitlines()
        if not lines or lines[0].startswith(("NOTE", "STYLE", "REGION")):
            continue
        for i, line in enumerate(lines[:2]):
            if "-->" not in line:
                continue
            start, end = line.split("-->", 1)
            begin, finish = _ms(start.strip()), _ms(end.strip().split(" ")[0])
            text = html.unescape(re.sub(r"<[^>]*>", "", "\n".join(lines[i + 1 :]))).strip()
            if text and finish > begin:
                cues.append(Cue(start_ms=begin, end_ms=finish, text=text))
            break
    return cues


def _track(attrs: dict[str, str], cues: list[Cue]) -> Track:
    cues.sort(key=lambda c: c["start_ms"])
    auto = (
        "auto" in (attrs.get("NAME", "") + attrs.get("CHARACTERISTICS", "") + attrs["URI"]).lower()
    )
    return Track(attrs.get("LANGUAGE", "und"), auto, without_notes(cues) if auto else cues)


def _failure(error: Exception) -> str:
    if isinstance(error, httpx.HTTPStatusError) and error.response.status_code in (403, 404, 410):
        return "unavailable"
    return "failed"


async def fetch_captions(client: httpx.AsyncClient, master: str) -> tuple[str, list[Track]]:
    """A video's status and the subtitle tracks that could be read. Raises RateLimited."""
    remaining = _LIMIT
    next_request = 0.0

    async def read(url: str) -> str:
        nonlocal remaining, next_request
        loop = asyncio.get_running_loop()
        if next_request > loop.time():
            await asyncio.sleep(next_request - loop.time())
        next_request = loop.time() + 0.12
        async with client.stream("GET", url, follow_redirects=False) as response:
            if response.status_code == 429:
                delay = response.headers.get("Retry-After", "")
                raise RateLimited(min(120, int(delay)) if delay.isdigit() else 60)
            response.raise_for_status()
            data = bytearray()
            async for chunk in response.aiter_bytes(65536):
                remaining -= len(chunk)
                if remaining < 0:
                    raise ValueError("Subtitle size limit exceeded")
                data.extend(chunk)
        return data.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")

    async def read_track(attrs: dict[str, str]) -> list[Cue]:
        ref = attrs["URI"]
        if urlsplit(ref).path.endswith(".vtt"):
            segments = [_url(master, ref, ".vtt")]
        else:
            sub = _url(master, ref, ".m3u8")
            listing = await read(sub)
            if not listing.startswith("#EXTM3U"):
                raise ValueError("Expected subtitle playlist")
            segments = [
                _url(sub, s.strip(), ".vtt")
                for s in listing.splitlines()
                if s.strip() and not s.startswith("#")
            ]
        cues = []
        seen = set()
        for segment in segments:
            for cue in parse_vtt(await read(segment)):
                key = tuple(cue.values())
                if key not in seen:
                    seen.add(key)
                    cues.append(cue)
        return cues

    try:
        master = _url("", master, ".m3u8")
        playlist = await read(master)
        if not playlist.startswith("#EXTM3U"):
            raise ValueError("Expected HLS playlist")
    except _READ_ERRORS as error:
        return _failure(error), []
    tracks = []
    failure = None
    for line in playlist.splitlines():
        if not line.startswith("#EXT-X-MEDIA:"):
            continue
        attrs = {k: v.strip('"') for k, v in _ATTR.findall(line)}
        if attrs.get("TYPE") != "SUBTITLES":
            continue
        # One broken or empty rendition must not cost the video its other languages.
        try:
            track = _track(attrs, await read_track(attrs))
            if track.cues:
                tracks.append(track)
        except _READ_ERRORS as error:
            # A failure that may pass outranks one that won't, so the video is tried again.
            if failure != "failed":
                failure = _failure(error)
    return ("saved" if tracks else failure or "no_track"), tracks


async def _fetch_patiently(
    client: httpx.AsyncClient, master: str
) -> tuple[str, list[Track]] | None:
    """fetch_captions(), waiting out rate limits; None when X keeps refusing."""
    for tries_left in reversed(range(_RATE_LIMIT_TRIES)):
        try:
            return await fetch_captions(client, master)
        except RateLimited as limit:
            if tries_left:
                await asyncio.sleep(limit.delay)
    return None


async def download_captions(
    store: ArchiveStore, client: httpx.AsyncClient, targets, progress
) -> bool:
    """Fetch and save the targets' captions. False when a rate limit left some for the next run,
    since the run holds the archive lock while it waits."""
    results = {}
    for row in targets:
        key = row["media_key"]
        video = numeric_media_id(key) or key
        if video not in results:
            if results:
                await asyncio.sleep(0.25)
            variants = json.loads(row["variants_json"])
            master = next((v["url"] for v in variants if ".m3u8" in v.get("url", "")), "")
            result = await _fetch_patiently(client, master)
            if result is None:
                return False
            results[video] = result
        store.save_captions(row["tweet_id"], key, *results[video])
        progress(row)
    return True
