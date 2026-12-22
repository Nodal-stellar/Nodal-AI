"""
LangChain toolkit for the Nodal AI Agent.

Setup::

    pip install "nodal-ai-client[langchain]"

Usage::

    from nodal_ai_client.integrations.langchain import make_nodal_ai_toolkit

    tools = make_nodal_ai_toolkit(
        base_url="http://localhost:3000",
        api_token="my-secret-token",
        mcp_url="http://localhost:3001/mcp",
        mcp_token="my-mcp-token",
    )

    # Pass `tools` to a LangChain agent constructor.
"""

from __future__ import annotations

from typing import Optional

from ..client import NodalAIClient
from ._core import DEFAULT_MCP_URL, build_nodal_ai_tools

try:
    from langchain_core.tools import StructuredTool
except ImportError:  # pragma: no cover - LangChain is an optional dependency
    StructuredTool = None  # type: ignore[assignment,misc]


def make_nodal_ai_toolkit(
    base_url: str,
    api_token: Optional[str] = None,
    mcp_url: str = DEFAULT_MCP_URL,
    mcp_token: Optional[str] = None,
    client: Optional[NodalAIClient] = None,
) -> list:
    """
    Build the Nodal AI LangChain toolkit.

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
    A list of :class:`langchain_core.tools.StructuredTool` instances:
    ``nodal_ai_balance``, ``nodal_ai_pay``, ``nodal_ai_x402_fetch`` and
    ``nodal_ai_approvals_status``.

    Raises
    ------
    ImportError
        If ``langchain-core`` is not installed.
    """
    if StructuredTool is None:
        raise ImportError(
            "langchain-core is required to use the LangChain toolkit. "
            "Install it with: pip install nodal-ai-client[langchain]"
        )

    client = client or NodalAIClient(base_url=base_url, api_token=api_token)

    return [
        StructuredTool.from_function(func=t.func, name=t.name, description=t.description)
        for t in build_nodal_ai_tools(client, mcp_url=mcp_url, mcp_token=mcp_token)
    ]


__all__ = ["make_nodal_ai_toolkit"]
