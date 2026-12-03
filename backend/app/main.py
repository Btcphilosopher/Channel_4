"""
FastAPI Backend Service for Independent Streaming Concept.
Modular monolith providing PostgreSQL-backed catalogue, playback authorization,
sequence-checked progress updates, and S3-backed media pipeline orchestration.
"""
import hashlib
import hmac
import json
import os
import time
from typing import Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql+asyncpg://stream4:stream4dev@localhost:5432/stream4")
PLAYBACK_SECRET = os.environ.get("PLAYBACK_TOKEN_SECRET", "").encode("utf-8")

engine = create_async_engine(DATABASE_URL, pool_pre_ping=True)
app = FastAPI(title="Stream4 FastAPI Backend", version="1.0.0")


class PlaybackSessionRequest(BaseModel):
    episode_id: str
    profile_id: str
    territory: str = "GB"


class ProgressRequest(BaseModel):
    episode_id: str
    profile_id: str
    playback_session_id: str
    sequence_no: int
    position_sec: int
    delta_watch_sec: int = 0
    restart: bool = False


def sign_playback_token(payload: dict, ttl_sec: int = 7200) -> str:
    if not PLAYBACK_SECRET:
        raise RuntimeError("PLAYBACK_TOKEN_SECRET must be set in environment.")
    body = json.dumps({**payload, "exp": int(time.time()) + ttl_sec}, separators=(",", ":")).encode("utf-8")
    sig = hmac.new(PLAYBACK_SECRET, body, hashlib.sha256).hexdigest()
    return f"{body.hex()}.{sig}"


@app.get("/health")
async def health():
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
    return {"ok": True, "service": "fastapi-streaming-api"}


@app.get("/api/v1/catalogue")
async def list_catalogue(genre: Optional[str] = None, q: Optional[str] = None, limit: int = 24, offset: int = 0):
    clauses = ["s.status = 'published'"]
    params: dict = {"limit": min(50, limit), "offset": max(0, offset)}
    if genre and genre.lower() != "all":
        clauses.append("LOWER(s.genre) = LOWER(:genre)")
        params["genre"] = genre
    if q:
        clauses.append("(LOWER(s.title) LIKE :q OR LOWER(s.synopsis) LIKE :q)")
        params["q"] = f"%{q.lower()}%"

    sql = f"""
        SELECT s.id, s.slug, s.title, s.format, s.genre, s.tagline, s.required_tier
        FROM series s
        WHERE {' AND '.join(clauses)}
        ORDER BY s.featured_rank ASC
        LIMIT :limit OFFSET :offset
    """
    async with engine.connect() as conn:
        rows = (await conn.execute(text(sql), params)).mappings().all()
    return {"items": [dict(r) for r in rows]}


@app.post("/api/v1/playback/progress")
async def update_progress(body: ProgressRequest):
    if body.sequence_no < 1:
        raise HTTPException(status_code=400, detail="sequence_no must be >= 1")
    async with engine.begin() as conn:
        sess = (
            await conn.execute(
                text("SELECT last_sequence_no FROM playback_sessions WHERE id = :sid AND profile_id = :pid"),
                {"sid": body.playback_session_id, "pid": body.profile_id},
            )
        ).mappings().first()
        if not sess:
            raise HTTPException(status_code=404, detail="Playback session not found")
        if body.sequence_no <= sess["last_sequence_no"]:
            return {"ok": True, "ignored_stale": True, "accepted_sequence_no": sess["last_sequence_no"]}

        await conn.execute(
            text("UPDATE playback_sessions SET last_sequence_no = :seq WHERE id = :sid"),
            {"seq": body.sequence_no, "sid": body.playback_session_id},
        )
        pos = 0 if body.restart else max(0, body.position_sec)
        await conn.execute(
            text("""
                INSERT INTO viewing_progress (id, profile_id, episode_id, resume_position_sec, accumulated_watch_sec, last_sequence_no, last_session_id, updated_at)
                VALUES (:id, :pid, :eid, :pos, :delta, :seq, :sid, NOW())
                ON CONFLICT (profile_id, episode_id) DO UPDATE SET
                    resume_position_sec = EXCLUDED.resume_position_sec,
                    accumulated_watch_sec = viewing_progress.accumulated_watch_sec + :delta,
                    last_sequence_no = EXCLUDED.last_sequence_no,
                    last_session_id = EXCLUDED.last_session_id,
                    updated_at = NOW()
            """),
            {
                "id": f"vp-{body.profile_id}-{body.episode_id}",
                "pid": body.profile_id,
                "eid": body.episode_id,
                "pos": pos,
                "delta": max(0, min(30, body.delta_watch_sec)),
                "seq": body.sequence_no,
                "sid": body.playback_session_id,
            },
        )
    return {"ok": True, "accepted_sequence_no": body.sequence_no, "resume_position_sec": pos}
