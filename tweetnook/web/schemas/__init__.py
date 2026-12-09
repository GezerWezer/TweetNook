"""Response models that document the public API (``/api/v1``).

They describe what handlers send; handlers return pre-serialized responses, so these
models never validate or re-serialize a response. ``tests/web/test_api_contract.py``
checks real responses against them, and the committed OpenAPI document against the app.
"""
