from typing import Optional
from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("agents.llm")


def get_chat_model():
    """
    Return a configured LangChain chat model when provider keys are set,
    otherwise return None so workflows run deterministically without network failures.
    """
    settings = get_settings()
    provider = (settings.LLM_PROVIDER or "fallback").lower()

    if provider == "openai" and settings.OPENAI_API_KEY:
        try:
            from langchain_openai import ChatOpenAI

            return ChatOpenAI(
                model=settings.LLM_MODEL or "gpt-4o-mini",
                api_key=settings.OPENAI_API_KEY,
                timeout=12,
                max_retries=1,
                temperature=0.2,
            )
        except Exception as exc:
            logger.warning("OpenAI client unavailable, falling back: %s", exc)
            return None

    if provider in ("google", "gemini") and settings.GOOGLE_API_KEY:
        try:
            from langchain_google_genai import ChatGoogleGenerativeAI

            return ChatGoogleGenerativeAI(
                model=settings.LLM_MODEL or "gemini-2.0-flash",
                google_api_key=settings.GOOGLE_API_KEY,
                timeout=12,
                temperature=0.2,
            )
        except Exception as exc:
            logger.warning("Gemini client unavailable, falling back: %s", exc)
            return None

    return None


def invoke_llm_text(prompt: str, system_prompt: str = "") -> Optional[str]:
    """Safely invoke the configured LLM with timeout/fallback protection."""
    model = get_chat_model()
    if model is None:
        return None
    try:
        from langchain_core.messages import HumanMessage, SystemMessage

        messages = []
        if system_prompt:
            messages.append(SystemMessage(content=system_prompt))
        messages.append(HumanMessage(content=prompt))
        response = model.invoke(messages)
        return getattr(response, "content", None)
    except Exception as exc:
        logger.warning("LLM invocation failed; using deterministic fallback: %s", exc)
        return None
