"""Share one status watcher across connected browsers."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncGenerator, Callable, Hashable
from typing import Any

logger = logging.getLogger(__name__)

_UNREAD = object()


class _Subscriber:
    __slots__ = ("closed", "pending", "ready")

    def __init__(self) -> None:
        # Each event's latest payload not yet sent; a newer one replaces it.
        self.pending: dict[str, str] = {}
        self.ready = asyncio.Event()
        self.closed = False


class EventStream:
    """Latest-state delivery of named events; slow readers coalesce updates, never build a backlog.

    All subscriber and task state belongs to the server's event loop. Reads run off that
    loop and hold no database connection between samples. The watcher exists only while a
    browser subscribes.

    `read` returns each event's payload and whether a job is running. While one runs it is
    read every `interval`; otherwise every `idle_interval`, or at the next `interval` tick
    after `wake_key`, a cheap in-memory check, changes.
    """

    def __init__(
        self,
        read: Callable[[], tuple[dict[str, Any], bool]],
        *,
        wake_key: Callable[[], Hashable] | None = None,
        interval: float = 0.25,
        idle_interval: float = 1.0,
        heartbeat: float = 15,
    ) -> None:
        self.read = read
        self.wake_key = wake_key
        self.interval = interval
        self.idle_interval = idle_interval
        self.heartbeat = heartbeat
        self._subscribers: set[_Subscriber] = set()
        self._task: asyncio.Task[None] | None = None
        self._latest: dict[str, str] = {}

    def _sample(self) -> tuple[dict[str, str], bool]:
        events, busy = self.read()
        return {
            name: json.dumps(value, separators=(",", ":"), sort_keys=True)
            for name, value in events.items()
        }, busy

    def _publish(self, name: str, payload: str) -> None:
        for subscriber in self._subscribers:
            subscriber.pending[name] = payload
            subscriber.ready.set()

    async def _watch(self) -> None:
        loop = asyncio.get_running_loop()
        wake: Any = _UNREAD
        next_read = 0.0
        while True:
            try:
                key = self.wake_key() if self.wake_key is not None else None
            except Exception:
                logger.exception("Could not check the event stream's wake key")
                key = None
            if key != wake or loop.time() >= next_read:
                wake = key
                busy = False
                try:
                    payloads, busy = await asyncio.to_thread(self._sample)
                    for name, payload in payloads.items():
                        if self._latest.get(name) != payload:
                            self._latest[name] = payload
                            self._publish(name, payload)
                except Exception:
                    # Preserve existing connections during transient filesystem errors.
                    logger.exception("Could not read the event stream's status")
                next_read = loop.time() + (self.interval if busy else self.idle_interval)
            await asyncio.sleep(self.interval)

    async def events(self) -> AsyncGenerator[str]:
        subscriber = _Subscriber()
        self._subscribers.add(subscriber)
        if self._task is None:
            self._latest = {}
            self._task = asyncio.create_task(self._watch(), name="event-stream")
        elif self._latest:
            subscriber.pending.update(self._latest)
            subscriber.ready.set()
        try:
            yield "retry: 2000\n\n"
            while True:
                try:
                    await asyncio.wait_for(subscriber.ready.wait(), timeout=self.heartbeat)
                except TimeoutError:
                    # Comments keep intermediaries alive; the named event also
                    # lets browsers detect a silently stalled open connection.
                    yield ": keepalive\nevent: heartbeat\ndata: {}\n\n"
                    continue
                if subscriber.closed:
                    break
                subscriber.ready.clear()
                pending, subscriber.pending = subscriber.pending, {}
                yield "".join(
                    f"event: {name}\ndata: {payload}\n\n" for name, payload in pending.items()
                )
        finally:
            self._subscribers.discard(subscriber)
            if not self._subscribers:
                await self._stop()

    async def _stop(self) -> None:
        task, self._task = self._task, None
        self._latest = {}
        if task is not None:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

    async def close(self) -> None:
        for subscriber in self._subscribers:
            subscriber.closed = True
            subscriber.ready.set()
        await self._stop()
