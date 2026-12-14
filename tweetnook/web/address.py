"""Normalize listener hosts and resolve user-facing Web UI addresses."""

from __future__ import annotations

import ipaddress
import socket

from tweetnook.core.exceptions import ConfigError


def normalize_listener_host(bind_host: str) -> str:
    """Accept surrounding whitespace and URL brackets on IPv6 listener hosts."""
    host = bind_host.strip()
    if host.startswith("[") and host.endswith("]") and ":" in host:
        host = host[1:-1]
    if not host:
        raise ConfigError("Web host must not be blank.")
    return host


def _usable_device_address(value: str) -> bool:
    candidate = value.split("%", 1)[0]
    try:
        address = ipaddress.ip_address(candidate)
    except ValueError:
        return False
    # A server-local IPv6 zone cannot identify the interface in another device's browser.
    return not (
        address.is_unspecified
        or address.is_loopback
        or address.is_multicast
        or (address.version == 6 and address.is_link_local)
    )


def _discover_device_address(family: socket.AddressFamily) -> str | None:
    destination = ("192.0.2.1", 80) if family == socket.AF_INET else ("2001:db8::1", 80, 0, 0)
    try:
        with socket.socket(family, socket.SOCK_DGRAM) as probe:
            probe.connect(destination)
            candidate = str(probe.getsockname()[0])
            if _usable_device_address(candidate):
                return candidate
    except OSError:
        pass

    try:
        addresses = socket.getaddrinfo(
            socket.gethostname(),
            None,
            family=family,
            type=socket.SOCK_DGRAM,
        )
    except OSError:
        return None
    for address in addresses:
        candidate = str(address[4][0])
        if _usable_device_address(candidate):
            return candidate
    return None


def display_web_host(bind_host: str) -> str:
    """Return a reachable host for display while leaving concrete bind hosts unchanged."""

    host = normalize_listener_host(bind_host)
    if host == "0.0.0.0":
        return _discover_device_address(socket.AF_INET) or "127.0.0.1"
    if host == "::":
        return _discover_device_address(socket.AF_INET6) or "::1"
    return host


def display_web_url(bind_host: str, port: int) -> str:
    """Build the Web UI URL a user can actually open in a browser."""

    return _web_url(display_web_host(bind_host), port)


def network_web_url(bind_host: str, port: int) -> str | None:
    """The Web UI URL another device on the network can use, or None when the server
    listens on this device only."""
    host = display_web_host(bind_host)
    try:
        if ipaddress.ip_address(host.split("%", 1)[0]).is_loopback:
            return None
    except ValueError:
        if host.lower() == "localhost" or host.lower().endswith(".localhost"):
            return None
    return _web_url(host, port)


def _web_url(host: str, port: int) -> str:
    if host.startswith("[") and host.endswith("]"):
        url_host = host
    elif ":" in host:
        url_host = f"[{host.replace('%', '%25')}]"
    else:
        url_host = host
    return f"http://{url_host}:{port}"
