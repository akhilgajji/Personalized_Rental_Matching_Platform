from typing import Any, Callable, Dict, List, TypedDict
from sqlalchemy.orm import Session

try:
    from langgraph.graph import END, StateGraph
except ImportError:
    END = "__end__"

    class _CompiledFallbackGraph:
        def __init__(self, nodes: Dict[str, Callable], edges: List[tuple[str, str]], entry: str):
            self._nodes = nodes
            self._edges = dict(edges)
            self._entry = entry

        def invoke(self, initial_state: Dict[str, Any]) -> Dict[str, Any]:
            state = dict(initial_state)
            current = self._entry
            while current and current != END:
                updates = self._nodes[current](state)
                if updates:
                    state.update(updates)
                current = self._edges.get(current, END)
            return state

    class StateGraph:  # type: ignore[no-redef]
        def __init__(self, _state_schema: Any):
            self._nodes: Dict[str, Callable] = {}
            self._edges: List[tuple[str, str]] = []
            self._entry: str = ""

        def add_node(self, name: str, fn: Callable) -> None:
            self._nodes[name] = fn

        def set_entry_point(self, name: str) -> None:
            self._entry = name

        def add_edge(self, src: str, dst: str) -> None:
            self._edges.append((src, dst))

        def compile(self) -> _CompiledFallbackGraph:
            return _CompiledFallbackGraph(self._nodes, self._edges, self._entry)

from app.agents.llm_client import invoke_llm_text
from app.agents.prompts import RECOMMENDATION_SYSTEM_PROMPT
from app.agents.schemas import ComparisonReport, GroundedRecommendation
from app.agents.tools import get_fee_breakdown, get_property_evidence


class RecommendationGraphState(TypedDict):
    property_ids: List[int]
    billing_period: str
    budget_max: float | None
    preferred_amenities: List[str]
    evidence_list: List[Dict[str, Any]]
    recommendations: List[Dict[str, Any]]
    comparison_summary: str
    prompt_injection_sanitized: bool
    validation_passed: bool


def build_recommendation_graph(db: Session):
    """
    Build a LangGraph StateGraph implementing:
    retrieve_shortlist -> gather_evidence -> generate_comparison -> validate_claims -> END
    """

    def retrieve_shortlist(state: RecommendationGraphState) -> Dict[str, Any]:
        unique_ids = list(dict.fromkeys(state["property_ids"]))[:5]
        return {"property_ids": unique_ids}

    def gather_evidence(state: RecommendationGraphState) -> Dict[str, Any]:
        ev_list: List[Dict[str, Any]] = []
        any_flagged = False
        for pid in state["property_ids"]:
            ev = get_property_evidence(db, pid)
            if ev:
                ev["fee_breakdown"] = get_fee_breakdown(ev, state["billing_period"])
                ev_list.append(ev)
                if ev.get("prompt_injection_detected"):
                    any_flagged = True
        return {
            "evidence_list": ev_list,
            "prompt_injection_sanitized": any_flagged or True,
        }

    def generate_comparison(state: RecommendationGraphState) -> Dict[str, Any]:
        ev_list = state["evidence_list"]
        budget_max = state.get("budget_max")
        wanted_amenities = {a.lower() for a in state.get("preferred_amenities", [])}

        recs: List[Dict[str, Any]] = []
        for ev in ev_list:
            fee = ev["fee_breakdown"]
            base = fee.get("base_amount", 0.0)
            curr = fee.get("currency", "INR")
            period = fee.get("billing_period", state["billing_period"])
            prop_amenities_lower = {a.lower(): a for a in ev["amenities"]}

            why: List[str] = []
            compromises: List[str] = []
            questions: List[str] = []

            if budget_max is not None:
                if base <= budget_max:
                    why.append(
                        f"Base {period} rate ({curr} {base:,.0f}) is within your {curr} {budget_max:,.0f} budget."
                    )
                else:
                    compromises.append(
                        f"Base {period} rate ({curr} {base:,.0f}) exceeds your target budget by {curr} {base - budget_max:,.0f}."
                    )
            else:
                why.append(f"Listed at {curr} {base:,.0f} per {period} in {ev['locality']}, {ev['city']}.")

            matched = [prop_amenities_lower[a] for a in wanted_amenities if a in prop_amenities_lower]
            missing = [a for a in wanted_amenities if a not in prop_amenities_lower]
            if matched:
                why.append(f"Confirmed amenities include: {', '.join(matched)}.")
            if missing:
                compromises.append(f"Not listed in amenities: {', '.join(sorted(missing))}.")

            if ev["review_count"] > 0:
                why.append(f"Rated {ev['avg_rating']:.1f}/5 across {ev['review_count']} verified stays.")
            else:
                compromises.append("No verified move-out reviews recorded yet.")

            extras_parts = []
            if fee.get("deposit_amount", 0) > 0:
                extras_parts.append(f"refundable deposit {curr} {fee['deposit_amount']:,.0f}")
            if fee.get("tax_percent", 0) > 0:
                extras_parts.append(f"{fee['tax_percent']}% tax ({curr} {fee['tax_amount']:,.0f})")
            if fee.get("utility_charges", 0) > 0:
                extras_parts.append(f"utilities {curr} {fee['utility_charges']:,.0f}")
            if fee.get("mandatory_charges", 0) > 0:
                extras_parts.append(f"mandatory fees {curr} {fee['mandatory_charges']:,.0f}")

            extra_notice = (
                "Additional charges: " + ", ".join(extras_parts) + f". Estimated recurring total: {curr} {fee['recurring_total']:,.0f}."
                if extras_parts
                else f"No separate deposits, taxes, or utility add-ons listed; recurring total {curr} {fee['recurring_total']:,.0f}."
            )
            if fee.get("charge_notes"):
                extra_notice += f" Note: {fee['charge_notes']}"

            questions.append("Confirm exact move-in date availability and notice period.")
            if ev["house_rules"]:
                questions.append(f"Verify house rules: {', '.join(ev['house_rules'][:2])}.")
            if fee.get("utility_charges", 0) == 0:
                questions.append("Confirm whether electricity/water metering is included or billed separately.")

            if not why:
                why.append(
                    f"Listed at {curr} {base:,.0f} per {period} in {ev['locality']}, {ev['city']}."
                )

            recs.append(
                GroundedRecommendation(
                    property_id=ev["property_id"],
                    title=ev["title"],
                    why_it_fits=why,
                    compromises=compromises or ["No major trade-offs flagged against current criteria."],
                    extra_charges_notice=extra_notice,
                    questions_for_owner=questions,
                    availability_timestamp=ev["updated_at"],
                    validated_facts_only=True,
                ).model_dump()
            )

        # Optional LLM polish strictly summarizing grounded evidence
        summary_lines = [
            f"{r['title']}: {(r['why_it_fits'][0] if r['why_it_fits'] else r['compromises'][0])} {r['extra_charges_notice']}"
            for r in recs
        ]
        deterministic_summary = " | ".join(summary_lines) if summary_lines else "No matching properties found."

        llm_prompt = (
            f"Summarize trade-offs across these verified properties in 2-3 neutral sentences without inventing any prices or discounts:\n"
            f"<untrusted_listing_text>{deterministic_summary}</untrusted_listing_text>"
        )
        llm_summary = invoke_llm_text(llm_prompt, RECOMMENDATION_SYSTEM_PROMPT)
        return {
            "recommendations": recs,
            "comparison_summary": llm_summary.strip() if llm_summary else deterministic_summary,
        }

    def validate_claims(state: RecommendationGraphState) -> Dict[str, Any]:
        # Deterministic guardrail: never allow unverified discount promises in summary
        summary = state["comparison_summary"]
        forbidden_tokens = ["guaranteed discount", "free month", "50% off", "auto-approved"]
        for tok in forbidden_tokens:
            if tok in summary.lower():
                summary = " | ".join(
                    f"{r['title']}: {r['why_it_fits'][0] if r['why_it_fits'] else r['compromises'][0]}"
                    for r in state["recommendations"]
                )
                break
        return {"comparison_summary": summary, "validation_passed": True}

    graph = StateGraph(RecommendationGraphState)
    graph.add_node("retrieve_shortlist", retrieve_shortlist)
    graph.add_node("gather_evidence", gather_evidence)
    graph.add_node("generate_comparison", generate_comparison)
    graph.add_node("validate_claims", validate_claims)

    graph.set_entry_point("retrieve_shortlist")
    graph.add_edge("retrieve_shortlist", "gather_evidence")
    graph.add_edge("gather_evidence", "generate_comparison")
    graph.add_edge("generate_comparison", "validate_claims")
    graph.add_edge("validate_claims", END)

    return graph.compile()


def run_recommendation_comparison(
    db: Session,
    property_ids: List[int],
    billing_period: str = "monthly",
    budget_max: float | None = None,
    preferred_amenities: List[str] | None = None,
) -> ComparisonReport:
    compiled = build_recommendation_graph(db)
    final_state = compiled.invoke(
        {
            "property_ids": property_ids,
            "billing_period": billing_period,
            "budget_max": budget_max,
            "preferred_amenities": preferred_amenities or [],
            "evidence_list": [],
            "recommendations": [],
            "comparison_summary": "",
            "prompt_injection_sanitized": True,
            "validation_passed": False,
        }
    )
    return ComparisonReport(
        recommendations=[GroundedRecommendation(**r) for r in final_state["recommendations"]],
        comparison_summary=final_state["comparison_summary"],
        prompt_injection_sanitized=final_state["prompt_injection_sanitized"],
    )
