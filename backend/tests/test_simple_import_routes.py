from app.main import app


def test_import_source_routes_are_distinct():
    paths = [route.path for route in app.routes if 'GET' in getattr(route, 'methods', set())]
    assert paths.count('/admin/import/sources') == 1
    assert paths.count('/admin/import/simple/sources') == 1


def test_simple_import_actions_have_dedicated_paths():
    paths = [route.path for route in app.routes if 'POST' in getattr(route, 'methods', set())]
    assert '/admin/import/simple/fetch' in paths
    assert '/admin/import/simple/create' in paths
