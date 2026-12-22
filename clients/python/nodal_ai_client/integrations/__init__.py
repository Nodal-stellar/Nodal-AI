"""
Agent-framework toolkits built on :class:`nodal_ai_client.NodalAIClient`.

* ``nodal_ai_client.integrations.langchain`` - LangChain ``StructuredTool`` toolkit
* ``nodal_ai_client.integrations.crewai`` - CrewAI tool toolkit

Both expose the same four tools: balance, pay, x402 fetch and approvals
status. The framework packages are optional dependencies and are only
imported when the matching toolkit module is used.
"""

from ._core import DEFAULT_MCP_URL, NodalAITool, build_nodal_ai_tools, call_mcp_tool

__all__ = ["DEFAULT_MCP_URL", "NodalAITool", "build_nodal_ai_tools", "call_mcp_tool"]
