"""Owner-bound personal thoughts. No document writes or AI context changes."""
from datetime import date, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Form, UploadFile, Response
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

from lib.supabase_client import user_rest
from lib.auth import AuthenticatedUser
from lib import idea_files
from lib.idea_clarity import ClarityRequest, clarity
from lib.projects import project_rpc
from lib.request_security import trusted_origin
from routers.workspace import Owned, owner, private_response, require_workspace_user

router = APIRouter(
    prefix="/workspace/ideas", tags=["ideas"],
    dependencies=[Depends(private_response), Depends(trusted_origin)],
)


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: str | None = Field(default=None, max_length=80)
    tag: str | None = Field(default=None, max_length=100)
    date: str | None = Field(default=None, pattern=r"^(undated|[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?)$")
    pinned: bool = False
    board: UUID | None = None
    document: UUID | None = None
    kind: Literal["image", "pdf", "link", "source", "document", "audio"] | None = None
    color: Literal["cream", "blue", "sage", "lavender", "rose", "amber", "gray"] | None = None


class IdeaSearch(Owned):
    filters: Filters | None = None
    search: str = Field(default="", max_length=200)
    archived: bool = False
    inbox: bool = False
    project_id: UUID | None = None
    before: datetime | None = None
    before_id: UUID | None = None


class IdeaSave(Owned):
    body: str = Field(min_length=1, max_length=20000)
    revision: int = Field(ge=0)
    mutation_id: UUID
    project_ids: list[UUID] = Field(max_length=100)
    archived: bool


# Keep private search terms out of request URLs and access logs.
@router.post("/search")
async def find_ideas(payload: IdeaSearch, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    if (payload.before is None) != (payload.before_id is None):
        raise HTTPException(422, "invalid_cursor")
    data = payload.model_dump(mode="json")
    rich = payload.filters is not None
    return await project_rpc("workspace_search_thoughts" if rich else "workspace_find_ideas", user, {
        **({"p_filters": data["filters"]} if rich else {}),
        "p_owner": user.id, "p_search": payload.search.strip(), "p_archived": payload.archived,
        "p_inbox": payload.inbox, "p_project": data["project_id"],
        "p_before": data["before"], "p_before_id": data["before_id"],
    })


@router.put("/{idea_id}")
async def save_idea(idea_id: UUID, payload: IdeaSave, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    if not payload.body.strip():
        raise HTTPException(422, "invalid_idea")
    return await project_rpc("workspace_save_idea", user, {
        "p_owner": user.id, "p_id": str(idea_id), "p_revision": payload.revision,
        "p_mutation": str(payload.mutation_id), "p_body": payload.body,
        "p_archived": payload.archived, "p_projects": [str(key) for key in payload.project_ids],
    })


class CanvasScope(Owned):
    project_id: UUID | None = None
    board_id: UUID


class CanvasRect(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    x: int = Field(ge=-1000000, le=1000000)
    y: int = Field(ge=-1000000, le=1000000)


class Group(CanvasRect):
    name: str = Field(min_length=1, max_length=80)
    w: int = Field(ge=260, le=1000000)
    h: int = Field(ge=200, le=1000000)


class Placement(CanvasRect):
    group_id: UUID | None
    width: int = Field(ge=200, le=560)
    color: Literal["cream", "blue", "sage", "lavender", "rose", "amber", "gray"]
    expanded: bool


class Removal(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    removed: Literal[True]


class CanvasSave(CanvasScope):
    revision: int = Field(ge=0)
    mutation_id: UUID
    name: str = Field(min_length=1, max_length=80)
    groups: list[Group] = Field(max_length=200)
    changes: list[Placement | Removal] = Field(max_length=10000)


def canvas_scope(payload, user):
    owner(payload, user)
    return {"p_owner": user.id, "p_board": str(payload.board_id),
            "p_project": str(payload.project_id) if payload.project_id else None}


@router.post("/canvas")
async def load_canvas(payload: CanvasScope, user: AuthenticatedUser = Depends(require_workspace_user)):
    return await project_rpc("workspace_idea_canvas", user, canvas_scope(payload, user))


@router.put("/canvas/save")
async def save_canvas(payload: CanvasSave, user: AuthenticatedUser = Depends(require_workspace_user)):
    args = canvas_scope(payload, user)
    data = payload.model_dump(mode="json")
    for field in ("name", "groups", "changes", "revision"):
        args["p_" + field] = data[field]
    args["p_mutation"] = str(payload.mutation_id)
    return await project_rpc("workspace_save_canvas", user, args)


@router.post("/read/{idea_id}")
async def read_thought(idea_id: UUID, payload: Owned,
                       user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    rows = await user_rest("GET", "writing_ideas", user.access_token, params={
        "user_id": f"eq.{user.id}", "id": f"eq.{idea_id}", "archived_at": "is.null",
        "select": "id,user_id,revision,body,updated_at,mutation_id,archived_at,writing_idea_projects(project_id)", "limit": "1",
    })
    if not rows:
        raise HTTPException(404, "idea_not_found")
    row = rows[0]
    row["project_ids"] = [link["project_id"] for link in row.pop("writing_idea_projects")]
    return row


class StoryColumn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    name: str = Field(min_length=1, max_length=100)
    collapsed: bool
    document_id: UUID | None
    cards: list[UUID] = Field(max_length=10000)


class StorySave(CanvasScope):
    revision: int = Field(ge=0)
    mutation_id: UUID
    columns: list[StoryColumn] = Field(min_length=1, max_length=150)


class MarkSave(Owned):
    idea_id: UUID
    revision: int = Field(ge=0)
    mutation_id: UUID
    pinned: bool
    documents: list[UUID] = Field(max_length=200)


class ManuscriptScope(Owned):
    document_id: UUID | None


@router.post("/storyboard")
async def storyboard(payload: CanvasScope, user: AuthenticatedUser = Depends(require_workspace_user)):
    return await project_rpc("workspace_storyboard", user, canvas_scope(payload, user))


@router.put("/storyboard/save")
async def save_storyboard(payload: StorySave, user: AuthenticatedUser = Depends(require_workspace_user)):
    args = canvas_scope(payload, user)
    ids = [card for column in payload.columns for card in column.cards]
    if (len(ids) != len(set(ids)) or len(ids) > 10000
            or len({column.id for column in payload.columns}) != len(payload.columns)
            or any(not column.name.strip() for column in payload.columns)):
        raise HTTPException(422, "invalid_storyboard")
    return await project_rpc("workspace_save_storyboard", user, {
        **args, "p_revision": payload.revision, "p_mutation": str(payload.mutation_id),
        "p_columns": payload.model_dump(mode="json")["columns"],
    })


@router.put("/storyboard/mark")
async def mark_idea(payload: MarkSave, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    return await project_rpc("workspace_mark_idea", user, {
        "p_owner": user.id, "p_idea": str(payload.idea_id), "p_revision": payload.revision,
        "p_mutation": str(payload.mutation_id), "p_pinned": payload.pinned,
        "p_documents": [str(doc) for doc in payload.documents],
    })


@router.post("/manuscript")
async def manuscript_ideas(payload: ManuscriptScope, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    return await project_rpc("workspace_manuscript_ideas", user, {
        "p_owner": user.id, "p_document": str(payload.document_id) if payload.document_id else None,
    })


class TimelineEvent(Owned):
    idea_id: UUID
    revision: int = Field(ge=0)
    mutation_id: UUID
    starts_on: str | None = Field(pattern=r"^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$")
    ends_on: str | None = Field(pattern=r"^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$")
    approximate: bool
    theme: str = Field(max_length=80)


@router.post("/timeline")
async def timeline(payload: CanvasScope, user: AuthenticatedUser = Depends(require_workspace_user)):
    return await project_rpc("workspace_idea_timeline", user, canvas_scope(payload, user))


@router.put("/timeline/save")
async def save_event(payload: TimelineEvent, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    start, end = payload.starts_on, payload.ends_on
    try:
        for part in (start, end):
            if part:
                date.fromisoformat(part + "-01" * (2 - part.count("-")))
    except ValueError:
        raise HTTPException(422, "invalid_idea_event") from None
    if not start and (end or payload.approximate):
        raise HTTPException(422, "invalid_idea_event")
    if start and end:
        width = min(len(start), len(end))
        if start[:width] > end[:width]:
            raise HTTPException(422, "invalid_idea_event")
    return await project_rpc("workspace_save_idea_event", user, {
        "p_owner": user.id, "p_idea": str(payload.idea_id), "p_revision": payload.revision,
        "p_mutation": str(payload.mutation_id), "p_start": start, "p_end": end,
        "p_approximate": payload.approximate, "p_theme": payload.theme.strip(),
    })


class MapNode(CanvasRect):
    width: int = Field(ge=200, le=560)
    expanded: bool
    central: bool


class MapLink(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: UUID
    target: UUID
    label: str = Field(default="", max_length=80)
    removed: bool = False


class MapSave(CanvasScope):
    revision: int = Field(ge=0)
    mutation_id: UUID
    nodes: list[MapNode] = Field(max_length=10000)
    links: list[MapLink] = Field(max_length=10000)


@router.post("/map")
async def mind_map(payload: CanvasScope, user: AuthenticatedUser = Depends(require_workspace_user)):
    return await project_rpc("workspace_idea_map", user, canvas_scope(payload, user))


@router.put("/map/save")
async def save_mind_map(payload: MapSave, user: AuthenticatedUser = Depends(require_workspace_user)):
    args = canvas_scope(payload, user)
    if (any(link.source == link.target for link in payload.links)
            or len({(link.source, link.target) for link in payload.links}) != len(payload.links)
            or len({node.id for node in payload.nodes}) != len(payload.nodes)):
        raise HTTPException(422, "invalid_idea_map")
    data = payload.model_dump(mode="json")
    return await project_rpc("workspace_save_idea_map", user, {
        **args, "p_revision": payload.revision, "p_mutation": data["mutation_id"],
        "p_nodes": data["nodes"], "p_links": data["links"],
    })


@router.post("/clarity")
async def suggest_clarity(payload: ClarityRequest, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    return await clarity(payload, user)


class BatchCard(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    body: str = Field(min_length=1, max_length=20000)


class Batch(Owned):
    cards: list[BatchCard] = Field(min_length=1, max_length=50)
    project_id: UUID | None


@router.post("/batch")
async def save_batch(payload: Batch, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    if (len(set(c.id for c in payload.cards)) != len(payload.cards)
            or sum(len(c.body) for c in payload.cards) > 20000 or any(not c.body.strip() for c in payload.cards)):
        raise HTTPException(422, "invalid_idea")
    data = payload.model_dump(mode="json")
    return await project_rpc("workspace_capture_batch", user, {
        "p_owner": user.id, "p_cards": data["cards"], "p_project": data["project_id"],
    })


class Details(Owned):
    mutation_id: UUID
    revision: int = Field(ge=0)
    title: str = Field(max_length=150)
    notes: str = Field(max_length=5000)
    category: str = Field(max_length=80)
    tags: str = Field(max_length=500)
    people: str = Field(max_length=300)
    location: str = Field(max_length=200)


@router.post("/extras/{idea}")
async def extras(idea: UUID, payload: Owned, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    return await project_rpc("workspace_idea_extras", user, {"p_owner": user.id, "p_idea": str(idea)})


@router.put("/details/{idea}")
async def save_details(idea: UUID, payload: Details, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    return await project_rpc("workspace_save_idea_details", user, {
        "p_owner": user.id, "p_idea": str(idea), "p_revision": payload.revision,
        "p_mutation": str(payload.mutation_id),
        "p_data": payload.model_dump(exclude={"mutation_id", "expected_user_id", "revision"}),
    })


class Asset(Owned):
    kind: Literal["source", "document", "link", "visibility"]
    ref: UUID | None = None
    url: str = Field(default="", max_length=2048)
    hidden: bool | None = None


@router.put("/assets/{idea}/{asset}")
async def attach(idea: UUID, asset: UUID, payload: Asset, user: AuthenticatedUser = Depends(require_workspace_user)):
    owner(payload, user)
    data = {"kind": payload.kind}
    if payload.kind == "link":
        data.update(url=idea_files.web_link(payload.url), name=payload.url[:200])
    elif payload.kind == "visibility" and payload.hidden is not None:
        data.update(hidden=payload.hidden)
    elif payload.kind in {"source", "document"} and payload.ref:
        data.update(ref=str(payload.ref))
    else:
        raise HTTPException(422, "invalid_resource_selection")
    return await project_rpc("workspace_attach_idea", user, {
        "p_owner": user.id, "p_idea": str(idea), "p_id": str(asset), "p_data": data,
    })


@router.post("/files/{idea}/{asset}")
async def upload(idea: UUID, asset: UUID, file: UploadFile, expected_user_id: UUID = Form(),
                 user: AuthenticatedUser = Depends(require_workspace_user)):
    if user.id != str(expected_user_id):
        raise HTTPException(409, "account_changed")
    return await idea_files.attach_file(user, idea, asset, file)


# Browser GET requests can omit Origin. Use POST so the existing origin
# checks apply to private downloads without relaxing the router policy.
@router.post("/files/{idea}/{asset}/download")
async def fetch_file(idea: UUID, asset: UUID, expected_user_id: UUID = Form(),
                     user: AuthenticatedUser = Depends(require_workspace_user)):
    if user.id != str(expected_user_id):
        raise HTTPException(409, "account_changed")
    data, mime = await idea_files.read_file(user, idea, asset)
    return Response(data, media_type=mime, headers={"Cache-Control": "private, no-store",
                    "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff",
                    "Content-Security-Policy": "default-src 'none'; sandbox"})
