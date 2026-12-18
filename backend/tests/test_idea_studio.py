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


def test_board_routes(studio, monkeypatch):
    client, calls = studio
    scope = {"expected_user_id": OWNER, "board_id": OWNER, "project_id": None}
    result = client.post(BASE + "/canvas", headers=ORIGIN, json=scope)
    assert result.status_code == 200
    assert result.headers["cache-control"] == "private, no-store"
    assert calls[0] == ("rpc/workspace_idea_canvas", {"p_owner": OWNER, "p_board": OWNER, "p_project": None})
    place = dict(id=str(uuid4()), x=-100, y=20, width=252, group_id=None, color="rose", expanded=True)
    change = dict(**scope, name="Canvas", revision=0, mutation_id=str(uuid4()), changes=[place], groups=[])
    endpoint = BASE + "/canvas/save"
    assert client.put(endpoint, headers=ORIGIN, json=change).status_code == 200
    assert calls[1][0] == "rpc/workspace_save_canvas"
    assert calls[1][1]["p_changes"] == [place]
    for invalid in [dict(width=0), dict(color="script"), dict(body="Cannot edit text here")]:
        assert client.put(endpoint, headers=ORIGIN, json={**change, "changes": [{**place, **invalid}]}).status_code == 422
    assert client.put(endpoint, headers=ORIGIN, json={**change, "expected_user_id":str(uuid4())}).status_code == 409
    assert client.put(endpoint, headers={"Origin":"https://untrusted.invalid"}, json=change).status_code == 403

    async def expired(_):
        return None

    monkeypatch.setattr(workspace, "get_entitlement", expired)
    assert client.put(endpoint, headers=ORIGIN, json=change).status_code == 403
    assert client.post(BASE + "/canvas", headers=ORIGIN, json=scope).status_code == 403
    assert len(calls)==2


def test_only_owner_loads_full_card(studio, monkeypatch):
    client, _ = studio
    key = str(uuid4())
    link = str(uuid4())
    async def provider(method, table, token, params):
        assert method == "GET" and table == "writing_ideas" and token == "private-jwt"
        assert params["id"] == "eq."+key and params["user_id"] == "eq."+OWNER
        assert params["archived_at"] == "is.null"
        return [{"id":key, "body":"A"*2000, "writing_idea_projects":[{"project_id":link}]}]
    monkeypatch.setattr("routers.ideas.user_rest",provider)
    endpoint = BASE+"/read/"+key
    assert client.post(endpoint,headers=ORIGIN,json={"expected_user_id":str(uuid4())}).status_code == 409
    data=client.post(endpoint,headers=ORIGIN,json={"expected_user_id":OWNER}).json()
    assert data["project_ids"]==[link] and len(data["body"])==2000


def test_storyboard(studio, monkeypatch):
    client, calls = studio
    scope = dict(expected_user_id=OWNER, board_id=OWNER, project_id=None)
    assert client.post(BASE + "/storyboard", headers=ORIGIN, json=scope).status_code == 200
    idea, doc = str(uuid4()), str(uuid4())
    column = dict(id=str(uuid4()), name="Leaving", collapsed=False, document_id=doc, cards=[idea])
    save = dict(**scope, columns=[column], mutation_id=str(uuid4()), revision=0)
    url = BASE + "/storyboard/save"
    assert client.put(url, headers=ORIGIN, json=save).status_code == 200
    assert calls[-1][1]["p_columns"] == [column]
    for cols in ([], [column, column], [{**column, "cards": [idea, idea]}], [{**column, "name": " "}]):
        assert client.put(url, headers=ORIGIN, json={**save, "columns": cols}).status_code == 422
    mark = dict(expected_user_id=OWNER, idea_id=idea, documents=[doc], revision=0, mutation_id=str(uuid4()), pinned=True)
    assert client.put(BASE + "/storyboard/mark", headers=ORIGIN, json=mark).status_code == 200
    assert calls[-1][1]["p_documents"] == [doc]
    panel = dict(expected_user_id=OWNER, document_id=doc)
    assert client.post(BASE + "/manuscript", headers=ORIGIN, json=panel).status_code == 200
    assert client.put(url, headers=ORIGIN, json={**save, "expected_user_id":str(uuid4())}).status_code == 409
    assert client.put(url, headers={"Origin":"https://untrusted.invalid"}, json=save).status_code == 403

    async def free(_):
        return None

    monkeypatch.setattr(workspace, "get_entitlement", free)
    assert client.post(BASE + "/manuscript", headers=ORIGIN, json=panel).status_code == 403
    assert client.put(url, headers=ORIGIN, json=save).status_code == 403
    assert len(calls) == 4


def test_timeline(studio, monkeypatch):
    client, calls = studio
    scope = dict(expected_user_id=OWNER, board_id=OWNER, project_id=None)
    assert client.post(BASE + "/timeline", headers=ORIGIN, json=scope).status_code == 200
    assert calls[0][0] == "rpc/workspace_idea_timeline"
    url = BASE + "/timeline/save"
    event = dict(expected_user_id=OWNER, idea_id=str(uuid4()), revision=0, mutation_id=str(uuid4()),
                 starts_on="2012-02-29", ends_on="2013-07", theme=" Travel ", approximate=True)
    assert client.put(url, headers=ORIGIN, json=event).status_code == 200
    assert calls[1][1]["p_start"] == "2012-02-29" and calls[1][1]["p_end"] == "2013-07"
    assert calls[1][1]["p_theme"] == "Travel"
    for invalid in (dict(starts_on="2019-02-29"), dict(ends_on="2011"), dict(starts_on=None),
                    dict(starts_on="0000"), dict(starts_on="2012-13"), dict(ends_on="2015-1"),
                    dict(theme="x"*81), dict(body="no changes")):
        assert client.put(url, headers=ORIGIN, json={**event, **invalid}).status_code == 422
    assert client.put(url, headers=ORIGIN, json={**event, "expected_user_id": str(uuid4())}).status_code == 409
    assert client.put(url, headers={"Origin": "https://untrusted.invalid"}, json=event).status_code == 403

    async def free(_):
        return None

    monkeypatch.setattr(workspace, "get_entitlement", free)
    assert client.post(BASE + "/timeline", headers=ORIGIN, json=scope).status_code == 403
    assert client.put(url, headers=ORIGIN, json=event).status_code == 403
    assert len(calls) == 2


def test_mind_map(studio, monkeypatch):
    client, calls = studio
    scope = dict(expected_user_id=OWNER, board_id=OWNER, project_id=None)
    assert client.post(BASE + "/map", headers=ORIGIN, json=scope).status_code == 200
    assert calls[0][0] == "rpc/workspace_idea_map"
    url = BASE + "/map/save"
    node = dict(id=str(uuid4()), x=-76, y=1, width=240, expanded=False, central=True)
    link = dict(source=node["id"], target=str(uuid4()), label="Reminds me of")
    save = dict(**scope, revision=0, mutation_id=str(uuid4()), nodes=[node], links=[link])
    assert client.put(url, headers=ORIGIN, json=save).status_code == 200
    assert calls[-1][0] == "rpc/workspace_save_idea_map"
    assert calls[-1][1]["p_links"] == [dict(**link, removed=False)]
    for patch in [dict(links=[link, link]), dict(nodes=[node, node]), dict(nodes=[{**node,"body":"no"}]),
                  dict(links=[{**link,"label":"a"*81}]), dict(links=[{**link,"source":link["target"]}])]:
        assert client.put(url, headers=ORIGIN, json={**save, **patch}).status_code == 422
    assert client.put(url, headers=ORIGIN, json={**save, "expected_user_id":str(uuid4())}).status_code == 409
    assert client.put(url, headers={"Origin":"https://untrusted.invalid"}, json=save).status_code == 403

    async def free(_):
        return None

    monkeypatch.setattr(workspace, "get_entitlement", free)
    assert client.post(BASE + "/map", headers=ORIGIN, json=scope).status_code == 403
    assert client.put(url, headers=ORIGIN, json=save).status_code == 403
    assert len(calls) == 2


def test_rich_capture(studio, monkeypatch):
    client, calls = studio
    idea, asset = str(uuid4()), str(uuid4())
    scope = dict(expected_user_id=OWNER)
    batch = dict(**scope, project_id=None, cards=[dict(id=idea, body=" First\nSecond ")])
    assert client.post(BASE + "/batch", headers=ORIGIN, json=batch).status_code == 200
    assert calls[-1][1]["p_cards"] == batch["cards"]
    for body in [[], batch["cards"] * 2, [dict(id=idea, body=" ")]]:
        assert client.post(BASE + "/batch", headers=ORIGIN, json={**batch, "cards": body}).status_code == 422
    link = f"{BASE}/assets/{idea}/{asset}"
    for url in ["javascript:alert(1)", "https://private@site.test", "https://no space", "file:///etc"]:
        assert client.put(link, headers=ORIGIN, json=dict(**scope, kind="link", url=url)).status_code == 422
    assert client.put(link, headers=ORIGIN, json=dict(**scope, kind="link", url="https://example.org")).status_code == 200
    assert client.post(BASE + "/search", headers=ORIGIN, json=dict(**scope, filters={"kind":"pdf"})).status_code == 200
    assert calls[-1][0] == "rpc/workspace_search_thoughts"
    assert client.post(BASE + "/batch", headers={"Origin": "https://other.invalid"}, json=batch).status_code == 403

    async def free(_):
        return None

    monkeypatch.setattr(workspace, "get_entitlement", free)
    assert client.post(BASE + "/batch", headers=ORIGIN, json=batch).status_code == 403
    assert client.post(f"{BASE}/files/{idea}/{asset}/download", data=scope, headers=ORIGIN).status_code == 403


def test_private_idea_files(studio, monkeypatch):
    from io import BytesIO
    from lib import idea_files
    from PIL import Image

    client, _ = studio
    idea, asset = str(uuid4()), str(uuid4())
    scope = dict(expected_user_id=OWNER)
    path = f"{BASE}/files/{idea}/{asset}"
    objects = {}
    metadata = []
    png = BytesIO()
    Image.new("RGB", (16, 16)).save(png, "PNG")

    async def rpc(name, user, data):
        assert data["p_owner"] == user.id == OWNER and data["p_idea"] == idea
        if name == "workspace_idea_extras":
            return {"assets": metadata}
        assert name == "workspace_attach_idea"
        row = dict(id=asset, **data["p_data"])
        if not metadata:
            metadata.append(row)
        assert metadata == [row]
        return {"user_id": OWNER, "id": asset}

    async def upload(key, jwt, content, mime):
        assert jwt == "private-jwt" and key.startswith(f"{OWNER}/idea-studio/{idea}/{asset}-")
        assert mime == "image/png"
        if key in objects:
            raise SupabaseAPIError(409, "duplicate")
        objects[key] = content

    async def read(user, key):
        assert user.id == OWNER
        return objects[key]

    async def rows(method, name, jwt, params):
        assert method == "GET" and name == "writing_idea_assets" and jwt == "private-jwt"
        assert params["user_id"] == "eq." + OWNER and params["hidden"] == "eq.false"
        return metadata

    monkeypatch.setattr(idea_files, "project_rpc", rpc)
    monkeypatch.setattr(idea_files, "user_storage_upload", upload)
    monkeypatch.setattr(idea_files, "download", read)
    monkeypatch.setattr(idea_files, "user_rest", rows)

    def send(data, uid=OWNER):
        return client.post(path, data={"expected_user_id":uid}, headers=ORIGIN,
                           files={"file":("../photo.png", data, "image/png")})

    assert send(b"<svg/>").status_code == 422
    assert send(b"0" * (idea_files.MAX_BYTES + 1)).status_code == 413
    assert send(png.getvalue(), str(uuid4())).status_code == 409
    assert client.post(path + "/download", data=scope, headers=ORIGIN).status_code == 404
    for _ in range(2):
        assert send(png.getvalue()).status_code == 200
    assert metadata[0]["name"] == "photo.png" and len(objects) == 1
    assert client.post(path + "/download", data=scope).status_code == 403
    response = client.post(path + "/download", data=scope, headers=ORIGIN)
    assert response.content == png.getvalue()
    assert response.headers["content-type"] == "image/png"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    objects[next(iter(objects))] = b"changed"
    assert client.post(path + "/download", data=scope, headers=ORIGIN).status_code == 409
    assert idea_files.identify(b"%PDF-1.5\n%%EOF")[0] == "pdf"
    assert idea_files.identify(b"RIFF0000WAVE")[0] == "audio"
