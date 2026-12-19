"""Thin wrapper over the read-only Hirist MCP server."""
import json
from contextlib import asynccontextmanager

from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

from . import config

PAGE_SIZE = 50  # server rejects limit > 50


class MCPToolError(RuntimeError):
    pass


@asynccontextmanager
async def hirist_session():
    headers = {"Authorization": f"Bearer {config.MCP_TOKEN}"} if config.MCP_TOKEN else {}
    async with streamablehttp_client(config.MCP_URL, headers=headers) as (r, w, _):
        async with ClientSession(r, w) as session:
            await session.initialize()
            yield HiristClient(session)


class HiristClient:
    def __init__(self, session: ClientSession):
        self.s = session

    async def call(self, tool: str, **args):
        res = await self.s.call_tool(tool, args)
        text = "".join(getattr(c, "text", "") for c in res.content)
        if res.isError:
            raise MCPToolError(f"{tool} failed: {text[:300]}")
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return text

    async def get_job(self, job_id):
        return await self.call("get_job", job_id=job_id)

    async def run_sql(self, query: str):
        return await self.call("run_sql", sql=query)

    async def list_applications(self, job_id, **kw):
        return await self.call("list_applications", job_id=job_id, **kw)

    async def list_all_applications(self, job_id, max_pages: int = 200) -> list[dict]:
        """Every application for a job, following the server's offset/has_more paging."""
        out, offset = [], 0
        for _ in range(max_pages):
            page = await self.list_applications(job_id, limit=PAGE_SIZE, offset=offset)
            rows = page.get("results", []) if isinstance(page, dict) else []
            out.extend(rows)
            if not rows or not (isinstance(page, dict) and page.get("has_more")):
                break
            offset += len(rows)
        return out

    async def get_candidate(self, candidate_id):
        return await self.call("get_candidate", candidate_id=candidate_id)
