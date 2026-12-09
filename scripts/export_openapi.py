"""Write the public API's OpenAPI document to docs/openapi-v1.json.

The committed document is the API's contract: tests/web/test_api_contract.py fails while
it differs from what the server describes, and says whether a difference would break
existing clients. Run this after a deliberate, additive change to /api/v1:

    uv run python scripts/export_openapi.py
"""

from __future__ import annotations

import json
from pathlib import Path

from tweetnook.web.server import app

OUTPUT = Path(__file__).resolve().parents[1] / "docs" / "openapi-v1.json"


def main() -> None:
    OUTPUT.write_text(json.dumps(app.openapi(), indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {OUTPUT}")


if __name__ == "__main__":
    main()
