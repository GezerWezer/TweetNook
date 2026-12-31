"""HTML renderer for the RapiDoc API reference page.

Kept to the standard library so ``scripts/build_pages_demo.py`` can build the static
GitHub Pages reference without installing package dependencies.
"""

from __future__ import annotations

import html
from urllib.parse import quote

# favicon.svg as ASCII art, under the reference's title. Braces mark the arch, the icon's
# accent-coloured path.
_LOGO = r'''
   .88888
 d88888888b.
d88888888888888888888.
8888    "88888888888888.
8888      """""""""88888
8888                8888
8888    {88888888}    8888
8888  {.8888888888.}  8888
8888  {d888Y}  {Y888b}  8888
8888  {8888}    {8888}  8888
8888   {""}      {""}  d888P
8888       888....88888
8888      Y8888888888Y
Y88Y       "88888888"
'''.strip("\n")

_LOGO_HTML = html.escape(_LOGO).replace("{", '<span class="is-accent">').replace("}", "</span>")

_LOGO_BLOCK = (
    '<pre slot="overview" class="api-docs-logo" role="img" aria-label="TweetNook">'
    f"{_LOGO_HTML}</pre>"
)

# The app's XDS icons: arrow-left for Back, and the sun and moon from archive-icons.js.
_BACK_ICON = '<path d="m12.41 6-5 5H20v2H7.41l5 5L11 19.41 3.59 12 11 4.59z" />'
_SUN_ICON = (
    '<path d="M13 23h-2v-3h2zm-5.95-4.64L4.93 20.5 3.5 19.07l2.13-2.12zm13.44.71-1.42 1.42-2.12'
    '-2.13 1.41-1.41z"/><path d="M12 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12m0 2a4 4 0 1 0 0 8 4 4 0 0 0 '
    '0-8"/><path d="M4 13H1v-2h3zm19 0h-3v-2h3zM7.05 5.64 5.64 7.05 3.5 4.93 4.93 3.5zm13.44-.71'
    '-2.13 2.12-1.41-1.41 2.12-2.13zM13 4h-2V1h2z"/>'
)
_MOON_ICON = (
    '<path d="M3 12a10 10 0 0 0 19.17 4H22a10 10 0 0 1-9.17-14A10 10 0 0 0 3 12m7-6q0-.73.09'
    '-1.45a8 8 0 1 0 8.66 13A12 12 0 0 1 10 6"/>'
)


def _icon(paths: str, extra_class: str = "") -> str:
    class_attr = f' class="{extra_class}"' if extra_class else ""
    return (
        f'<svg{class_attr} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" '
        f'height="24" fill="currentColor" aria-hidden="true" focusable="false">{paths}</svg>'
    )


_SCHEME_TOGGLE = (
    '<button type="button" class="nook-icon-button is-lg api-docs-scheme">'
    f"{_icon(_MOON_ICON, 'api-docs-moon')}{_icon(_SUN_ICON, 'api-docs-sun')}</button>"
)


def render_api_docs_page(
    *,
    spec_url: str,
    base_path: str = "/",
    version: str | None = None,
    allow_try: bool = True,
    back_href: str | None = None,
    back_label: str = "Back to archive",
    demo: bool = False,
) -> str:
    """Render the RapiDoc API reference page for a live server or static GitHub Pages.

    Asset paths use ``base_path`` directly instead of ``<base href>`` so in-page hash links
    stay on ``/api/docs/`` under subpath deployments.
    """
    prefix = "/" if base_path == "/" else "/" + base_path.strip("/") + "/"
    suffix = f"?v={quote(version, safe='')}" if version else ""

    def asset(path: str) -> str:
        return f"{prefix}{path.lstrip('/')}{suffix}"

    target_back = prefix if back_href is None else back_href
    safe_label = html.escape(back_label, quote=True)
    back = (
        f'<a class="nook-icon-button is-lg" href="{html.escape(target_back, quote=True)}" '
        f'aria-label="{safe_label}" title="{safe_label}">{_icon(_BACK_ICON)}</a>'
    )
    demo_script = "    <script>window.TWEETNOOK_DEMO = true;</script>\n" if demo else ""
    static_attrs = (
        "" if allow_try else '\n        allow-try="false"\n        allow-authentication="false"'
    )
    # RapiDoc's own header would offer loading another spec; the page's header has the app's
    # look instead. color-scheme="auto" follows the color-scheme themes.js sets on <html>, and
    # css-file copies the XDS icon overrides into RapiDoc's shadow root. The spec lists no
    # servers, so the server picker would only show this page's origin, which Try uses anyway.
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>TweetNook API</title>
    <link rel="icon" type="image/svg+xml" href="{asset("static/favicon.svg")}">
    <link rel="stylesheet" href="{asset("static/css/styles.css")}">
    <link rel="stylesheet" href="{asset("static/css/controls.css")}">
    <link rel="stylesheet" href="{asset("static/css/api-docs.css")}">
    <link rel="stylesheet" href="{asset("static/css/api-docs-rapidoc.css")}">
{demo_script}    <script src="{asset("static/js/themes.js")}"></script>
    <script src="{asset("static/js/api-docs.js")}"></script>
    <script type="module" src="{asset("static/vendor/rapidoc/rapidoc-min.js")}"></script>
</head>
<body class="api-docs">
    <header class="api-docs-header">
        {back}
        <h1>API reference</h1>
        {_SCHEME_TOGGLE}
    </header>
    <rapi-doc
        spec-url="{html.escape(spec_url, quote=True)}"
        render-style="read"
        color-scheme="auto"
        show-header="false"
        css-file="api-docs-rapidoc.css"
        allow-server-selection="false"
        allow-spec-url-load="false"
        allow-spec-file-load="false"
        allow-spec-file-download="true"{static_attrs}
    >
        {_LOGO_BLOCK}
    </rapi-doc>
</body>
</html>
"""
