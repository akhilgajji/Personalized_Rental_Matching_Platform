import logging
import re
from typing import Any, Dict

SECRET_PATTERNS = [
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-_\.]+", re.IGNORECASE),
    re.compile(r"(sk-[A-Za-z0-9]{10,})"),
    re.compile(r"(password['\"]?\s*[:=]\s*['\"]?)([^'\",\s]+)", re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    """Redact API keys, bearer tokens, and passwords before writing logs."""
    result = text
    for pattern in SECRET_PATTERNS:
        if pattern.groups >= 2:
            result = pattern.sub(r"\1[REDACTED]", result)
        else:
            result = pattern.sub("[REDACTED]", result)
    return result


def get_logger(name: str = "rental_platform") -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
    return logger


def safe_log_agent_event(
    logger: logging.Logger,
    agent_name: str,
    model_version: str,
    details: Dict[str, Any],
) -> None:
    """Structured audit log for AI agent calls with secret redaction."""
    serialized = redact_secrets(str(details))
    logger.info("agent=%s model=%s details=%s", agent_name, model_version, serialized)
