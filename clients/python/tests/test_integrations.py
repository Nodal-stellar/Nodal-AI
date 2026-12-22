"""
Tests for the LangChain and CrewAI toolkits in nodal_ai_client.integrations.

langchain-core and crewai are stubbed so these run without either installed;
the agent API and MCP endpoint are mocked at urlopen.
"""

from __future__ import annotations

import importlib
import json
from types import SimpleNamespace
from unittest import mock

import pytest

from nodal_ai_client import NodalAIClient

TOOL_NAMES = {
    "nodal_ai_balance",
    "nodal_ai_pay",
    "nodal_ai_x402_fetch",
    "nodal_ai_approvals_status",
}


class _FakeResp:
    def __init__(self, body: dict) -> None:
        self.status = 200
        self.headers = {"Content-Type": "application/json"}
        self._body = json.dumps(body).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self) -> bytes:
        return self._body


def _mcp_result(data: object) -> dict:
    return {"jsonrpc": "2.0", "id": 1, "result": {"content": [{"type": "text", "text": json.dumps(data)}]}}


class _FakeAPI:
    """Records requests and answers MCP tool calls and GET /approvals."""

    def __init__(self, tool_results: dict | None = None, approvals: list | None = None) -> None:
        self.tool_results = tool_results or {}
        self.approvals = approvals or []
        self.calls: list[dict] = []

    def __call__(self, req, timeout=None):  # noqa: ARG002
        if req.full_url.endswith("/mcp"):
            body = json.loads(req.data.decode("utf-8"))
            self.calls.append({"headers": dict(req.header_items()), **body["params"]})
            name = body["params"]["name"]
            if name not in self.tool_results:
                return _FakeResp({"jsonrpc": "2.0", "id": 1, "error": {"code": -32601, "message": f"Tool not found: {name}"}})
            return _FakeResp(_mcp_result(self.tool_results[name]))
        return _FakeResp({"approvals": self.approvals})


def _tools(api: _FakeAPI) -> dict:
    from nodal_ai_client.integrations import build_nodal_ai_tools

    client = NodalAIClient(base_url="http://localhost:3000", api_token="api-token")
    tools = build_nodal_ai_tools(client, mcp_url="http://localhost:3001/mcp", mcp_token="mcp-token")
    return {t.name: t for t in tools}


@pytest.fixture
def fake_api():
    api = _FakeAPI()
    with mock.patch("nodal_ai_client.integrations._core.urllib_request.urlopen", side_effect=api), \
            mock.patch("nodal_ai_client.client.urllib_request.urlopen", side_effect=api):
        yield api


# ── core tools ────────────────────────────────────────────────────────

def test_build_tools_names_and_docstrings(fake_api):
    tools = _tools(fake_api)
    assert set(tools) == TOOL_NAMES
    for t in tools.values():
        assert t.description
        assert t.func.__doc__


def test_balance_own_account_uses_account_info(fake_api):
    fake_api.tool_results["account_info"] = {"balances": [{"asset": "XLM", "balance": "100"}]}
    out = _tools(fake_api)["nodal_ai_balance"].func()
    assert "100" in out
    assert fake_api.calls[0]["name"] == "account_info"
    assert fake_api.calls[0]["headers"]["Authorization"] == "Bearer mcp-token"


def test_balance_other_account_uses_balance_check(fake_api):
    fake_api.tool_results["balance_check"] = {"balance": "42"}
    out = _tools(fake_api)["nodal_ai_balance"].func(public_key="GABC", asset_code="USDC", asset_issuer="GISSUER")
    assert "42" in out
    assert fake_api.calls[0]["arguments"] == {"publicKey": "GABC", "assetCode": "USDC", "assetIssuer": "GISSUER"}


def test_pay_maps_arguments(fake_api):
    fake_api.tool_results["stellar_payment"] = {"txHash": "abc123"}
    out = _tools(fake_api)["nodal_ai_pay"].func(destination="GDEST", amount="1.5", memo="hi")
    assert "abc123" in out
    assert fake_api.calls[0]["name"] == "stellar_payment"
    assert fake_api.calls[0]["arguments"] == {"destination": "GDEST", "amount": "1.5", "assetCode": "XLM", "memo": "hi"}


def test_x402_fetch_calls_x402_respond(fake_api):
    fake_api.tool_results["x402_respond"] = {"protocol": "x402", "txHash": "deadbeef"}
    out = _tools(fake_api)["nodal_ai_x402_fetch"].func(
        resource="https://api.example.com/data",
        amount="0.01",
        pay_to="GPAYTO",
        nonce="7f1c3c1e-2d1a-4b4e-9b1a-0c1d2e3f4a5b",
        expires_at="2026-12-31T00:00:00Z",
    )
    assert "deadbeef" in out
    assert fake_api.calls[0]["name"] == "x402_respond"
    assert fake_api.calls[0]["arguments"]["payTo"] == "GPAYTO"
    assert "assetCode" not in fake_api.calls[0]["arguments"]


def test_mcp_error_is_returned_not_raised(fake_api):
    out = _tools(fake_api)["nodal_ai_pay"].func(destination="GDEST", amount="1")
    assert out.startswith("Payment failed:")
    assert "Tool not found" in out


def test_approvals_status(fake_api):
    fake_api.approvals = [{"id": "a1", "taskType": "stellar_payment", "amount": "5", "expiresAt": 123}]
    out = _tools(fake_api)["nodal_ai_approvals_status"].func()
    assert "1 pending approval(s)" in out
    assert "a1: stellar_payment amount=5" in out


def test_approvals_status_empty(fake_api):
    assert _tools(fake_api)["nodal_ai_approvals_status"].func() == "No pending approvals."


# ── LangChain toolkit ─────────────────────────────────────────────────

def test_langchain_toolkit(fake_api):
    created = []

    def from_function(func, name, description):
        created.append({"func": func, "name": name, "description": description})
        return SimpleNamespace(name=name, func=func)

    stub = SimpleNamespace(StructuredTool=SimpleNamespace(from_function=from_function))
    with mock.patch.dict("sys.modules", {"langchain_core": stub, "langchain_core.tools": stub}):
        mod = importlib.reload(importlib.import_module("nodal_ai_client.integrations.langchain"))
        tools = mod.make_nodal_ai_toolkit(base_url="http://localhost:3000")

    assert {t.name for t in tools} == TOOL_NAMES
    assert all(c["description"] for c in created)


def test_langchain_toolkit_without_langchain():
    with mock.patch.dict("sys.modules", {"langchain_core": None, "langchain_core.tools": None}):
        mod = importlib.reload(importlib.import_module("nodal_ai_client.integrations.langchain"))
        with pytest.raises(ImportError, match="langchain-core"):
            mod.make_nodal_ai_toolkit(base_url="http://localhost:3000")


# ── CrewAI toolkit ────────────────────────────────────────────────────

def test_crewai_toolkit(fake_api):
    def tool(name):
        def decorate(func):
            assert func.__doc__, "CrewAI tools need a docstring"
            return SimpleNamespace(name=name, func=func)
        return decorate

    stub = SimpleNamespace(tool=tool)
    with mock.patch.dict("sys.modules", {"crewai": stub, "crewai.tools": stub}):
        mod = importlib.reload(importlib.import_module("nodal_ai_client.integrations.crewai"))
        tools = mod.make_nodal_ai_toolkit(base_url="http://localhost:3000")

    assert {t.name for t in tools} == TOOL_NAMES


def test_crewai_toolkit_without_crewai():
    with mock.patch.dict("sys.modules", {"crewai": None, "crewai.tools": None}):
        mod = importlib.reload(importlib.import_module("nodal_ai_client.integrations.crewai"))
        with pytest.raises(ImportError, match="crewai"):
            mod.make_nodal_ai_toolkit(base_url="http://localhost:3000")
