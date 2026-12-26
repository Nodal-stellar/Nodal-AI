"""
Framework-agnostic Nodal AI tools shared by the LangChain and CrewAI toolkits.

Approvals status is read through :class:`NodalAIClient` (``GET /approvals``).
Balance, pay and x402 are agent tools that the agent only exposes through its
MCP HTTP server (``POST /mcp``, JSON-RPC ``tools/call``), so those calls go to
``mcp_url`` with ``mcp_token`` as the Bearer token.

Every tool function returns a plain string so an LLM can read the result, and
never raises: failures are returned as ``"... failed: <reason>"``.

Note: tool functions deliberately use runtime (non-string) annotations so the
CrewAI and LangChain schema builders can read the argument types.
"""

import json
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional
from urllib import request as urllib_request
from urllib.error import HTTPError, URLError

from ..client import NodalAIClient
from ..exceptions import NodalAIAPIError, NodalAIClientError

DEFAULT_MCP_URL = "http://localhost:3001/mcp"


@dataclass
class NodalAITool:
    """A framework-agnostic tool: name, LLM-readable description and callable."""

    name: str
    description: str
    func: Callable[..., str]


def call_mcp_tool(
    mcp_url: str,
    name: str,
    arguments: Dict[str, Any],
    mcp_token: Optional[str] = None,
    timeout: float = 30.0,
) -> Any:
    """
    Call an agent tool via the MCP HTTP server's JSON-RPC ``tools/call``.

    Returns the decoded tool result (the JSON text of the first content item),
    or the raw text when it is not JSON.

    Raises
    ------
    NodalAIClientError
        On network errors, non-2xx responses or a JSON-RPC error.
    """
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments},
    }
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if mcp_token:
        headers["Authorization"] = f"Bearer {mcp_token}"

    req = urllib_request.Request(
        mcp_url, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST"
    )

    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
    except HTTPError as err:
        body = err.read().decode("utf-8") if err.fp else ""
        NodalAIClient._raise_for_status(err.code, body)
        raise NodalAIAPIError(f"HTTP {err.code}", status_code=err.code, response_body=body)
    except URLError as err:
        raise NodalAIClientError(f"MCP request failed: {err}") from err

    try:
        response = json.loads(raw)
    except json.JSONDecodeError as err:
        raise NodalAIClientError(f"Invalid JSON response: {err}") from err

    if response.get("error"):
        raise NodalAIClientError(str(response["error"].get("message", "MCP tool call failed")))

    content = (response.get("result") or {}).get("content") or []
    text = content[0].get("text", "") if content else ""
    try:
        return json.loads(text)
    except (json.JSONDecodeError, TypeError):
        return text


def build_nodal_ai_tools(
    client: NodalAIClient,
    mcp_url: str = DEFAULT_MCP_URL,
    mcp_token: Optional[str] = None,
) -> List[NodalAITool]:
    """
    Build the four Nodal AI tools around ``client`` and the agent MCP endpoint.

    Returns
    -------
    ``nodal_ai_balance``, ``nodal_ai_pay``, ``nodal_ai_x402_fetch`` and
    ``nodal_ai_approvals_status`` as :class:`NodalAITool` instances.
    """

    def mcp(name: str, arguments: Dict[str, Any]) -> Any:
        return call_mcp_tool(mcp_url, name, arguments, mcp_token=mcp_token)

    def balance(public_key: str = "", asset_code: str = "XLM", asset_issuer: str = "") -> str:
        """
        Look up Stellar balances.

        Leave public_key empty to get the agent's own account balances.
        Otherwise pass a Stellar public key (G...) and optionally an asset_code
        (default "XLM") and asset_issuer (required for non-XLM assets).
        """
        try:
            if not public_key:
                data = mcp("account_info", {})
            else:
                arguments: Dict[str, Any] = {"publicKey": public_key, "assetCode": asset_code}
                if asset_issuer:
                    arguments["assetIssuer"] = asset_issuer
                data = mcp("balance_check", arguments)
            return f"Balance: {json.dumps(data)}"
        except Exception as exc:
            return f"Balance query failed: {exc}"

    def pay(
        destination: str,
        amount: str,
        asset_code: str = "XLM",
        asset_issuer: str = "",
        memo: str = "",
    ) -> str:
        """
        Send a Stellar payment from the agent's account.

        destination is a Stellar public key (G...), muxed account (M...) or
        federation address (name*domain.com). amount is a positive decimal
        string with up to 7 decimal places, e.g. "10.5". asset_code defaults to
        "XLM"; asset_issuer is required for non-XLM assets. memo is an optional
        text memo. The agent enforces its spending limit and may hold the
        payment for human approval.
        """
        try:
            arguments: Dict[str, Any] = {
                "destination": destination,
                "amount": amount,
                "assetCode": asset_code,
            }
            if asset_issuer:
                arguments["assetIssuer"] = asset_issuer
            if memo:
                arguments["memo"] = memo
            data = mcp("stellar_payment", arguments)
            return f"Payment submitted: {json.dumps(data)}"
        except Exception as exc:
            return f"Payment failed: {exc}"

    def x402_fetch(
        resource: str,
        amount: str,
        pay_to: str,
        nonce: str,
        expires_at: str,
        asset_code: str = "",
        asset_issuer: str = "",
    ) -> str:
        """
        Pay an x402 "402 Payment Required" challenge so a paid resource can be fetched.

        Copy the fields from the 402 challenge: resource (the resource URL),
        amount, pay_to (Stellar public key to pay), nonce (UUID v4) and
        expires_at (ISO-8601 datetime). asset_code and asset_issuer are
        optional and default to the agent's configured x402 asset. Returns the
        payment proof to retry the request with. Spending limit enforced.
        """
        try:
            arguments: Dict[str, Any] = {
                "resource": resource,
                "amount": amount,
                "payTo": pay_to,
                "nonce": nonce,
                "expiresAt": expires_at,
            }
            if asset_code:
                arguments["assetCode"] = asset_code
            if asset_issuer:
                arguments["assetIssuer"] = asset_issuer
            data = mcp("x402_respond", arguments)
            return f"x402 payment proof: {json.dumps(data)}"
        except Exception as exc:
            return f"x402 payment failed: {exc}"

    def approvals_status() -> str:
        """List the agent's tasks currently awaiting a human approve/deny decision."""
        try:
            approvals = client.list_approvals().approvals
            if not approvals:
                return "No pending approvals."
            lines = [
                f"{a.id}: {a.task_type} amount={a.amount} expires_at={a.expires_at}"
                for a in approvals
            ]
            return f"{len(approvals)} pending approval(s): " + "; ".join(lines)
        except Exception as exc:
            return f"Approvals query failed: {exc}"

    return [
        NodalAITool(
            name="nodal_ai_balance",
            description=(
                "Look up Stellar balances. Leave public_key empty for the agent's own "
                "account, or pass a public key with an optional asset_code/asset_issuer."
            ),
            func=balance,
        ),
        NodalAITool(
            name="nodal_ai_pay",
            description=(
                "Send a Stellar payment (destination, amount, optional asset_code, "
                "asset_issuer, memo) from the agent's account. Spending limit enforced."
            ),
            func=pay,
        ),
        NodalAITool(
            name="nodal_ai_x402_fetch",
            description=(
                "Pay an x402 402 Payment Required challenge (resource, amount, pay_to, "
                "nonce, expires_at) and return the payment proof for fetching the resource."
            ),
            func=x402_fetch,
        ),
        NodalAITool(
            name="nodal_ai_approvals_status",
            description="List the agent's tasks awaiting a human approve/deny decision.",
            func=approvals_status,
        ),
    ]
