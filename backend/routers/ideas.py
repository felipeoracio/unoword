"""Owner-bound personal thoughts. No document writes or AI context changes."""
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field

from lib.auth import AuthenticatedUser
from lib.projects import project_rpc
from lib.request_security import trusted_origin
from routers.workspace import Owned, owner, private_response, require_workspace_user

router = APIRouter(
    prefix="/workspace/ideas", tags=["ideas"],
    dependencies=[Depends(private_response), Depends(trusted_origin)],
)


class IdeaSearch(Owned):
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
    return await project_rpc("workspace_find_ideas", user, {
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
