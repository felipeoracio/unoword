"""Exercise real FastAPI auth dependencies with synthetic credentials and RPCs."""
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from lib import projects
from lib.auth import require_user
from lib.supabase_client import SupabaseAPIError
from routers import workspace
from server import app

BASE = "/api/workspace/ideas"
OWNER = str(uuid4())
ORIGIN = {"Origin": "https://unoword.app"}


@pytest.fixture
def studio(monkeypatch):
    calls = []

    async def rpc(method, path, token, json):
        assert method == "POST" and token == "private-jwt"
        calls.append((path, json))
        if json.get("p_revision") == 9:
            raise SupabaseAPIError(400, "idea_revision_conflict")
        return {"user_id": OWNER}

    async def pro(uid):
        assert uid == OWNER
        return {"plan": "pro", "status": "active"}

    monkeypatch.setattr(workspace, "get_entitlement", pro)
    monkeypatch.setattr(projects, "user_rest", rpc)
    app.dependency_overrides[require_user] = lambda: SimpleNamespace(id=OWNER, access_token="private-jwt")
    try:
        with TestClient(app) as client:
            yield client, calls
    finally:
        app.dependency_overrides.pop(require_user)


def test_personal_thought_routes(studio):
    client, calls = studio
    url = BASE + "/" + str(uuid4())
    data = dict(expected_user_id=OWNER, body=" One\ntwo  ", revision=0, mutation_id=str(uuid4()),
                project_ids=[str(uuid4())], archived=False)
    result = client.put(url, headers=ORIGIN, json=data)
    assert result.status_code == 200
    assert result.headers["cache-control"] == "private, no-store"
    assert calls[0][0] == "rpc/workspace_save_idea"
    assert calls[0][1]["p_owner"] == OWNER
    assert calls[0][1]["p_body"] == data["body"]
    assert calls[0][1]["p_projects"] == data["project_ids"]
    search = dict(expected_user_id=OWNER, inbox=True, search="Two")
    assert client.post(BASE + "/search", headers=ORIGIN, json=search).status_code == 200
    assert calls[1][0] == "rpc/workspace_find_ideas"
    assert calls[1][1]["p_inbox"] is True
    assert client.put(url, headers=ORIGIN, json={**data, "revision": 9}).status_code == 409


def test_reject_before_rpc(studio, monkeypatch):
    client, calls = studio
    url = BASE + "/" + str(uuid4())
    data = dict(expected_user_id=OWNER, body="A", revision=0, mutation_id=str(uuid4()),
                project_ids=[], archived=False)
    for patch, code in [({"expected_user_id": str(uuid4())}, 409), ({"body": " \t "}, 422),
                        ({"body": "x"*20001}, 422), ({"ai_allowed": True}, 422)]:
        assert client.put(url, headers=ORIGIN, json={**data, **patch}).status_code == code
    assert client.put(url, headers={"Origin":"https://untrusted.invalid"}, json=data).status_code == 403

    async def free(_):
        return None

    monkeypatch.setattr(workspace, "get_entitlement", free)
    assert client.put(url, headers=ORIGIN, json=data).status_code == 403
    assert client.post(BASE + "/search", headers=ORIGIN, json={"expected_user_id":OWNER}).status_code == 403
    assert not calls
