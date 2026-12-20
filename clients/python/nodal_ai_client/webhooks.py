"""
Typed webhook events and a one-call receiver helper.

The shapes match the JSON Schemas in ``docs/schemas/webhook/`` and what the
agent sends. Standard library only.

    from nodal_ai_client.webhooks import verify_and_parse, TaskResultEvent

    event = verify_and_parse(request.headers, request.get_data(), SECRET)
    if isinstance(event, TaskResultEvent):
        handle_task(event)
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any, Mapping, Optional, Union

DEFAULT_TOLERANCE_SEC = 300


class WebhookVerificationError(Exception):
    """The delivery is not authentic, is stale, or is not a known event."""


@dataclass
class TaskResultEvent:
    """The AgentResult sent after every task (no ``event`` field)."""

    success: bool
    task_type: str
    data: Any = None
    error: Optional[str] = None
    error_type: Optional[str] = None
    status_code: Optional[int] = None
    correlation_id: Optional[str] = None
    approval_id: Optional[str] = None
    pending_approval: bool = False
    duration_ms: Optional[float] = None
    sequence_index: Optional[int] = None
    delivery_id: Optional[str] = None

    @classmethod
    def from_dict(cls, d: Mapping[str, Any], delivery_id: Optional[str] = None) -> "TaskResultEvent":
        return cls(
            success=bool(d.get("success")),
            task_type=str(d["taskType"]),
            data=d.get("data"),
            error=d.get("error"),
            error_type=d.get("errorType"),
            status_code=d.get("statusCode"),
            correlation_id=d.get("correlationId"),
            approval_id=d.get("approvalId"),
            pending_approval=bool(d.get("pendingApproval", False)),
            duration_ms=d.get("durationMs"),
            sequence_index=d.get("sequenceIndex"),
            delivery_id=delivery_id,
        )


@dataclass
class AgentStateEvent:
    """``agent.paused`` or ``agent.resumed``."""

    event: str
    paused: bool
    timestamp: str
    reason: Optional[str] = None
    delivery_id: Optional[str] = None

    @classmethod
    def from_dict(cls, d: Mapping[str, Any], delivery_id: Optional[str] = None) -> "AgentStateEvent":
        return cls(event=str(d["event"]), paused=bool(d["paused"]), timestamp=str(d["timestamp"]),
                   reason=d.get("reason"), delivery_id=delivery_id)


@dataclass
class ChannelExpiredEvent:
    """``mpp.channel_expired``."""

    channel_id: str
    participant: str
    asset: str
    total_amount: str
    opened_at: str
    timeout_at: str
    timestamp: str
    event: str = "mpp.channel_expired"
    delivery_id: Optional[str] = None

    @classmethod
    def from_dict(cls, d: Mapping[str, Any], delivery_id: Optional[str] = None) -> "ChannelExpiredEvent":
        return cls(channel_id=str(d["channelId"]), participant=str(d["participant"]), asset=str(d["asset"]),
                   total_amount=str(d["totalAmount"]), opened_at=str(d["openedAt"]),
                   timeout_at=str(d["timeoutAt"]), timestamp=str(d["timestamp"]), delivery_id=delivery_id)


WebhookEvent = Union[TaskResultEvent, AgentStateEvent, ChannelExpiredEvent]


def _header(headers: Mapping[str, str], name: str) -> Optional[str]:
    wanted = name.lower()
    for key, value in headers.items():
        if key.lower() == wanted:
            return value
    return None


def verify_and_parse(
    headers: Mapping[str, str],
    raw_body: Union[str, bytes],
    secret: str,
    tolerance_sec: int = DEFAULT_TOLERANCE_SEC,
    now_sec: Optional[float] = None,
) -> WebhookEvent:
    """Verify a delivery's signature and return the typed event.

    Pass the RAW request body, not re-serialised JSON: the signature covers the
    exact bytes sent. The signed text is ``"<X-Nodal-Timestamp>.<body>"`` with
    HMAC-SHA256 and the shared secret.

    Raises :class:`WebhookVerificationError` for a missing, malformed, stale
    or wrong signature, or a body that is not a known event.
    """
    body = raw_body.decode("utf-8") if isinstance(raw_body, bytes) else raw_body
    signature = _header(headers, "X-Nodal-Signature")
    timestamp = _header(headers, "X-Nodal-Timestamp")
    if not signature or len(signature) != 64:
        raise WebhookVerificationError("missing or malformed X-Nodal-Signature")
    if not timestamp or not timestamp.isdigit():
        raise WebhookVerificationError("missing or malformed X-Nodal-Timestamp")
    now = time.time() if now_sec is None else now_sec
    if abs(now - int(timestamp)) > tolerance_sec:
        raise WebhookVerificationError("timestamp outside the tolerance window")

    expected = hmac.new(secret.encode("utf-8"), f"{int(timestamp)}.{body}".encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature.lower()):
        raise WebhookVerificationError("signature does not match")

    try:
        data = json.loads(body)
    except ValueError as exc:
        raise WebhookVerificationError("body is not valid JSON") from exc
    if not isinstance(data, dict):
        raise WebhookVerificationError("body is not a JSON object")

    delivery_id = _header(headers, "X-Nodal-Delivery-Id")
    event = data.get("event")
    try:
        if event in ("agent.paused", "agent.resumed"):
            return AgentStateEvent.from_dict(data, delivery_id)
        if event == "mpp.channel_expired":
            return ChannelExpiredEvent.from_dict(data, delivery_id)
        if event is None and "taskType" in data:
            return TaskResultEvent.from_dict(data, delivery_id)
    except KeyError as exc:
        raise WebhookVerificationError(f"event is missing field {exc}") from exc
    raise WebhookVerificationError("body is neither a task result nor a known event")
