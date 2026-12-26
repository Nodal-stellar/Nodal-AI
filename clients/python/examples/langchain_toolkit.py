"""
Run the Nodal AI LangChain toolkit against a local agent.

Start the agent API (port 3000) and its MCP HTTP server (port 3001), then::

    pip install "nodal-ai-client[langchain]"
    NODAL_API_TOKEN=... NODAL_MCP_TOKEN=... python -m examples.langchain_toolkit

Each tool is invoked directly so the example needs no LLM; pass ``tools`` to
any LangChain agent to let a model call them.
"""

from __future__ import annotations

import os

from nodal_ai_client.integrations.langchain import make_nodal_ai_toolkit


def main() -> None:
    tools = make_nodal_ai_toolkit(
        base_url=os.environ.get("NODAL_BASE_URL", "http://localhost:3000"),
        api_token=os.environ.get("NODAL_API_TOKEN"),
        mcp_url=os.environ.get("NODAL_MCP_URL", "http://localhost:3001/mcp"),
        mcp_token=os.environ.get("NODAL_MCP_TOKEN"),
    )
    by_name = {t.name: t for t in tools}

    print(by_name["nodal_ai_balance"].invoke({}))
    print(by_name["nodal_ai_approvals_status"].invoke({}))


if __name__ == "__main__":
    main()
