"""Regression: list endpoints must not redirect paths without trailing slash to http://.

When uvicorn runs with --no-proxy-headers, FastAPI default trailing-slash redirect
builds Location as http:// instead of https://, causing Mixed Content errors in browser.

Solution: each list endpoint accepts both /path and /path/ without redirect.
"""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.mark.parametrize("path", [
    "/admin/events",
    "/admin/organizers",
    "/admin/articles",
    "/admin/placement-requests",
])
def test_admin_list_endpoints_no_307_without_trailing_slash(path):
    """Admin list endpoints must accept paths without trailing slash and return 401/403, never 307."""
    response = client.get(path)
    # 401/403 expected (no auth in this test). Never 307.
    assert response.status_code in (401, 403), \
        f"GET {path} returned {response.status_code}, expected 401/403 without redirect"
    assert "location" not in response.headers.keys(), \
        f"GET {path} must not redirect; got Location: {response.headers.get('location')}"


@pytest.mark.parametrize("path", [
    "/admin/events/?page=1&limit=50",
    "/admin/organizers/",
    "/admin/articles/?page=1",
    "/admin/placement-requests/",
])
def test_admin_list_endpoints_with_trailing_slash_still_work(path):
    """Admin list endpoints with trailing slash must continue to work (backward compatibility)."""
    response = client.get(path)
    assert response.status_code in (401, 403), \
        f"GET {path} returned {response.status_code}, expected 401/403"
    assert "location" not in response.headers.keys(), \
        f"GET {path} must not redirect"


@pytest.mark.parametrize("path,query", [
    ("/admin/events", "?page=1&limit=50&sort=desc"),
    ("/admin/articles", "?status=draft"),
])
def test_query_parameters_preserved_without_slash(path, query):
    """Query parameters must be preserved when path has no trailing slash."""
    response = client.get(path + query)
    assert response.status_code in (401, 403)
    assert "location" not in response.headers.keys(), \
        f"GET {path}{query} redirected to {response.headers.get('location')}"
