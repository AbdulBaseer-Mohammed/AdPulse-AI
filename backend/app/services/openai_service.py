import json
from typing import Any, Literal, Type, TypeVar

from openai import OpenAI
from pydantic import BaseModel, Field

from app.core.config import get_settings

T = TypeVar("T", bound=BaseModel)


class AdCreativeOutputSchema(BaseModel):
    headlines: list[str] = Field(min_length=3, max_length=3)
    primary_ad_text: list[str] = Field(default_factory=list)
    descriptions: list[str] = Field(min_length=3, max_length=3)
    captions: list[str] = Field(min_length=2, max_length=3)
    ctas: list[str] = Field(min_length=2, max_length=3)
    hashtags: list[str] = Field(min_length=3, max_length=6)
    creative_variations: list[str] = Field(min_length=2, max_length=3)
    creative_strategy: str
    image_prompt: str = ""
    targeting_recommendations: list[str] = Field(default_factory=list)
    keyword_suggestions: list[str] = Field(default_factory=list)
    placement_suggestions: list[str] = Field(default_factory=list)


class OptimizationExplanationSchema(BaseModel):
    problem_identified: str
    why_it_happened: str
    explanation: str
    suggested_action: str
    supporting_data: str
    confidence_note: str


class CompetitorPositioningSchema(BaseModel):
    tone: str
    primary_value_prop: str
    gap_opportunity: str
    comparison_summary: str


class AssistantReplySchema(BaseModel):
    answer: str
    data_sources_used: list[str]
    disclaimer: str


def _is_demo_ai() -> bool:
    settings = get_settings()
    if settings.DEMO_MODE:
        return True
    key = (settings.OPENAI_API_KEY or "").strip()
    return not key or key.startswith("sk-your-")


def get_ai_service_status() -> dict[str, Any]:
    """Return non-secret AI service configuration status for Copilot & Admin Monitoring."""
    settings = get_settings()
    key = (settings.OPENAI_API_KEY or "").strip()
    key_configured = bool(key and not key.startswith("sk-your-"))
    live_enabled = (not settings.DEMO_MODE) and key_configured
    return {
        "demo_mode": settings.DEMO_MODE,
        "openai_model": settings.OPENAI_MODEL,
        "openai_key_configured": key_configured,
        "live_ai_enabled": live_enabled,
        "mode_label": "Live OpenAI Responses API" if live_enabled else "Simulated Demo / Fallback Mode",
    }


def call_structured_responses_api(
    *,
    system_prompt: str,
    user_prompt: str,
    schema: Type[T],
    demo_payload: dict[str, Any],
) -> T:
    """Invoke OpenAI Responses API with strict Pydantic v2 structured outputs and DEMO_MODE fallback."""
    result, _ = call_structured_responses_api_with_source(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        schema=schema,
        demo_payload=demo_payload,
    )
    return result


def call_structured_responses_api_with_source(
    *,
    system_prompt: str,
    user_prompt: str,
    schema: Type[T],
    demo_payload: dict[str, Any],
    conversation_history: list[dict[str, str]] | None = None,
) -> tuple[T, str]:
    """Invoke OpenAI Responses API and return (validated_model, source_label)."""
    if _is_demo_ai():
        return schema.model_validate(demo_payload), "simulated_demo"

    settings = get_settings()
    client = OpenAI(api_key=settings.OPENAI_API_KEY, timeout=30.0)
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    if conversation_history:
        for msg in conversation_history[-12:]:
            role = msg.get("role")
            content = (msg.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": user_prompt})

    try:
        response = client.responses.parse(
            model=settings.OPENAI_MODEL,
            input=messages,
            text_format=schema,
        )
        if response.output_parsed is not None:
            return response.output_parsed, "openai"
        return schema.model_validate_json(response.output_text), "openai"
    except Exception:
        return schema.model_validate(demo_payload), "fallback_openai_error"


def generate_ad_creative_structured(inputs: dict[str, Any]) -> tuple[AdCreativeOutputSchema, str]:
    product = inputs.get("product", "Your Product")
    brand = inputs.get("brand", "Your Brand")
    audience = inputs.get("audience", "Growth Teams")
    platform = inputs.get("platform", "google_ads")
    objective = inputs.get("objective", "conversions")
    tone = inputs.get("tone", "professional")
    location = inputs.get("location", "Global")
    language = inputs.get("language", "English")
    benefits = inputs.get("benefits") or "high durability, fast delivery, and proven value"

    demo_payload = {
        "headlines": [
            f"{product}: Built for {audience}",
            f"Scale {objective.title()} with {brand}",
            f"Smarter {platform.replace('_', ' ').title()} Results",
        ],
        "primary_ad_text": [
            f"Discover {product} by {brand} — crafted for {audience} in {location} with {benefits}.",
            f"Ready to upgrade? Experience {product} today with a {tone} touch tailored for {platform.replace('_', ' ')}.",
        ],
        "descriptions": [
            f"{brand} helps {audience} in {location} achieve measurable {objective} with {tone} messaging.",
            f"Key benefits: {benefits}. Launch high-clarity campaigns for {product} today.",
            f"Turn interest into action. Try {product} by {brand}.",
        ],
        "captions": [
            f"Ready to upgrade? Meet {product} by {brand} — built with {benefits}.",
            f"Designed for {audience} in {location} who expect performance and comfort.",
        ],
        "ctas": ["Shop Now", "Learn More", "Claim Offer"],
        "hashtags": ["#AdPulseAI", "#PerformanceCreative", f"#{brand.replace(' ', '')}"],
        "creative_variations": [
            f"Variation A (Benefit-Led Hook): Spotlight {benefits} for {audience}.",
            f"Variation B (Outcome Hook): Lead with {objective} urgency in {location}.",
        ],
        "creative_strategy": (
            f"Uses a {tone} voice in {language} tailored for {platform.replace('_', ' ')} ({objective}). "
            f"Highlights {benefits} for {audience}."
        ),
        "image_prompt": (
            f"High-resolution studio lifestyle photo of {product} by {brand}, clean modern lighting, "
            f"showing {benefits}, tailored for {audience} in {location}, no embedded text."
        ),
        "targeting_recommendations": [
            f"Core Audience: {audience} in {location}",
            f"Interests: {product}, Online Shopping, Brand Engagement",
            "Exclude recent 14-day converters for prospecting campaigns",
        ],
        "keyword_suggestions": [
            f"{brand} {product}",
            f"buy {product} {location}",
            f"best {product} for {audience}",
        ],
        "placement_suggestions": [
            "Facebook Feed",
            "Instagram Feed",
            "Instagram Reels",
            "Instagram Stories",
        ],
    }

    return call_structured_responses_api_with_source(
        system_prompt=(
            "You are a senior performance copywriter. Return structured ad copy matching the exact schema. "
            "Do not invent fake statistics."
        ),
        user_prompt=f"Generate ad copy for: {json.dumps(inputs)}",
        schema=AdCreativeOutputSchema,
        demo_payload=demo_payload,
    )
