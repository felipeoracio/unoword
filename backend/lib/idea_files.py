"""Private, owner-bound thought files. No extraction or AI indexing."""
import hashlib
from io import BytesIO
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from fastapi import HTTPException
from PIL import Image
from lib.supabase_client import SupabaseAPIError, user_storage_upload, user_rest
from lib.supabase_config import require_supabase_runtime
from lib.projects import project_rpc

MAX_BYTES = 3 * 1024 * 1024


def web_link(url: str) -> str:
    try:
        parts = urlsplit(url)
        if (not url.startswith(("https://", "http://")) or not parts.hostname
                or parts.username is not None or "\\" in url or parts.port == 0
                or any(c.isspace() or ord(c) < 32 for c in url)):
            raise ValueError()
    except ValueError:
        raise HTTPException(422, "invalid_link") from None
    return url


def identify(data: bytes):
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file_too_large")
    if data.startswith(b"%PDF-") and b"%%EOF" in data[-1024:]:
        return "pdf", "application/pdf"
    if data.startswith(b"\x1aE\xdf\xa3") and b"webm" in data[:128] and b"A_OPUS" in data[:8192]:
        return "audio", "audio/webm"
    if data[4:8] == b"ftyp" and b"soun" in data[:65536]:
        return "audio", "audio/mp4"
    if data.startswith(b"OggS") and b"OpusHead" in data[:128]:
        return "audio", "audio/ogg"
    if data.startswith(b"RIFF") and data[8:12] == b"WAVE":
        return "audio", "audio/wav"
    try:
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 24000000 or getattr(image, "is_animated", False):
                raise ValueError()
            mime = Image.MIME[image.format]
            image.verify()
            return "image", mime
    except Exception:
        raise HTTPException(422, "unsupported_idea_attachment") from None


async def download(user, path):
    cfg = require_supabase_runtime()
    url = f"{cfg.url.rstrip('/')}/storage/v1/object/authenticated/ai-documents/{path}"
    headers = {"apikey": cfg.anon_key, "Authorization": "Bearer " + user.access_token}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            async with client.stream("GET", url, headers=headers) as response:
                if response.status_code != 200:
                    raise HTTPException(404, "attachment_unavailable")
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > MAX_BYTES:
                        raise HTTPException(413, "file_too_large")
                return bytes(data)
    except httpx.HTTPError:
        raise HTTPException(503, "attachment_unavailable") from None


def object_key(user, idea: UUID, asset: UUID, digest: str):
    return f"{user.id}/idea-studio/{idea}/{asset}-{digest}"


async def attach_file(user, idea, asset, file):
    try:
        data = await file.read(MAX_BYTES + 1)
    finally:
        await file.close()
    kind, mime = identify(data)
    name = (file.filename or kind).replace("\\", "/").split("/")[-1][:200].strip() or kind
    digest = hashlib.sha256(data).hexdigest()
    path = object_key(user, idea, asset, digest)
    extras = await project_rpc("workspace_idea_extras", user, {"p_owner": user.id, "p_idea": str(idea)})
    if len(extras["assets"]) >= 50 and not any(a["id"] == str(asset) for a in extras["assets"]):
        raise HTTPException(422, "attachment_limit")
    try:
        await user_storage_upload(path, user.access_token, data, mime)
    except SupabaseAPIError as exc:
        # Retry a lost upload acknowledgement only if the stored bytes match.
        if exc.response_status not in (400, 409):
            raise HTTPException(503, "attachment_unavailable") from None
        if await download(user, path) != data:
            raise HTTPException(409, "attachment_changed") from None
    return await project_rpc("workspace_attach_idea", user, {
        "p_owner": user.id, "p_idea": str(idea), "p_id": str(asset),
        "p_data": {"kind": kind, "name": name, "digest": digest},
    })


async def read_file(user, idea, asset):
    rows = await user_rest("GET", "writing_idea_assets", user.access_token, params={
        "user_id": "eq." + user.id, "idea_id": f"eq.{idea}", "id": f"eq.{asset}",
        "hidden": "eq.false", "select": "digest,kind", "limit": "1",
    })
    if not rows or not rows[0]["digest"]:
        raise HTTPException(404, "attachment_unavailable")
    digest = rows[0]["digest"]
    data = await download(user, object_key(user, idea, asset, digest))
    if hashlib.sha256(data).hexdigest() != digest:
        raise HTTPException(409, "attachment_changed")
    return data, identify(data)[1]
