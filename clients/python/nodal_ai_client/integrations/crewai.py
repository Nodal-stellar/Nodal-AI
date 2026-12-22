"""
CrewAI toolkit for the Nodal AI Agent.

Setup::

    pip install "nodal-ai-client[crewai]"

Usage::

    from crewai import Agent
    from nodal_ai_client.integrations.crewai import make_nodal_ai_toolkit

    tools = make_nodal_ai_toolkit(
        base_url="http://localhost:3000",
        api_token="my-secret-token",
        mcp_url="http://localhost:3001/mcp",
        mcp_token="my-mcp-token",
    )

    agent = Agent(role="Treasurer", goal="...", backstory="...", tools=tools)
"""

from __future__ import annotations

from typing import Optional

from ..client import NodalAIClient
from ._core import DEFAULT_MCP_URL, build_nodal_ai_tools

try:
    from crewai.tools import tool
except ImportError:  # pragma: no cover - CrewAI is an optional dependency
    tool = None  # type: ignore[assignment]


def make_nodal_ai_toolkit(
    base_url: str,
    api_token: Optional[str] = None,
    mcp_url: str = DEFAULT_MCP_URL,
    mcp_token: Optional[str] = None,
    client: Optional[NodalAIClient] = None,
) -> list:
    """
    Build the Nodal AI CrewAI toolkit.

    Parameters
    ----------
    base_url:
        Base URL of the agent API, e.g. ``"http://localhost:3000"``.
    api_token:
        Bearer token for the agent API.
    mcp_url:
        URL of the agent's MCP HTTP endpoint (balance, pay and x402 tools).
    mcp_token:
        Bearer token for the MCP endpoint (``MCP_API_TOKEN``).
    client:
        Optional pre-built client; ``base_url``/``api_token`` are ignored when given.

    Returns
    -------
    A list of CrewAI tools: ``nodal_ai_balance``, ``nodal_ai_pay``,
    ``nodal_ai_x402_fetch`` and ``nodal_ai_approvals_status``. Each tool's
    description is its function docstring, which the LLM reads.

    Raises
    ------
    ImportError
        If ``crewai`` is not installed.
    """
    if tool is None:
        raise ImportError(
            "crewai is required to use the CrewAI toolkit. "
            "Install it with: pip install nodal-ai-client[crewai]"
        )

    client = client or NodalAIClient(base_url=base_url, api_token=api_token)

    return [
        tool(t.name)(t.func)
        for t in build_nodal_ai_tools(client, mcp_url=mcp_url, mcp_token=mcp_token)
    ]


__all__ = ["make_nodal_ai_toolkit"]
