from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import extract_search_criteria_from_nl
from app.core.permissions import get_current_user, get_optional_user
from app.database.models import (
    MatchResult,
    MatchRun,
    Property,
    PropertyAmenity,
    SavedSearch,
    User,
)
from app.database.session import get_db
from app.optimization.genetic import optimize_ranking_with_ga
from app.optimization.scoring import (
    DEFAULT_WEIGHTS,
    SearchCriteria,
    evaluate_property,
    normalize_weights,
    weighted_sort_baseline,
)
from app.schemas.dto import MatchRequest, SavedSearchCreate
from app.services.helpers import serialize_property

router = APIRouter(prefix="/matches", tags=["AI Matching & Genetic Optimization"])


@router.post("")
def run_matching(
    payload: MatchRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    extracted = None
    if payload.natural_query:
        extracted = extract_search_criteria_from_nl(payload.natural_query)

    effective_location = payload.location_query or (extracted.location_query if extracted else None)
    effective_budget_max = payload.budget_max if payload.budget_max is not None else (extracted.budget_max if extracted else None)
    effective_types = payload.property_types or (extracted.property_types if extracted else [])
    effective_billing = payload.billing_period or (extracted.billing_period if extracted else "monthly")
    effective_guests = payload.guests_count or (extracted.guests_count if extracted else 1)
    effective_pref_am = payload.preferred_amenities or (extracted.preferred_amenities if extracted else [])
    effective_tags = payload.lifestyle_tags or (extracted.lifestyle_tags if extracted else [])

    weights = normalize_weights(payload.weights or DEFAULT_WEIGHTS)
    criteria = SearchCriteria(
        location_query=effective_location,
        target_lat=payload.target_lat,
        target_lon=payload.target_lon,
        radius_km=payload.radius_km,
        budget_min=payload.budget_min,
        budget_max=effective_budget_max,
        billing_period=effective_billing,
        property_types=effective_types,
        move_in_date=payload.move_in_date,
        duration_days=payload.duration_days,
        guests_count=effective_guests,
        required_amenities=payload.required_amenities,
        preferred_amenities=effective_pref_am,
        lifestyle_tags=effective_tags,
        weights=weights,
    )

    props = (
        db.query(Property)
        .options(
            joinedload(Property.prices),
            joinedload(Property.images),
            joinedload(Property.property_amenities).joinedload(PropertyAmenity.amenity),
            joinedload(Property.availability_periods),
            joinedload(Property.owner),
        )
        .filter(Property.status == "published")
        .all()
    )

    evaluations = [evaluate_property(p, criteria) for p in props]

    if payload.use_ga:
        opt = optimize_ranking_with_ga(evaluations, top_k=payload.top_k)
        ranked = opt.ranked_candidates
        excluded = opt.excluded_candidates
        algo_ver = opt.algorithm_version
        baseline_top = opt.baseline_top_score
        ga_top = opt.ga_top_score
        strategy = opt.selected_strategy
        exec_ms = opt.execution_ms
        gens = opt.generations_run
    else:
        ranked = weighted_sort_baseline(evaluations)
        excluded = [e for e in evaluations if not e.passed_hard_filters]
        algo_ver = "weighted-baseline-v1"
        baseline_top = ranked[0].total_score if ranked else 0.0
        ga_top = baseline_top
        strategy = "baseline"
        exec_ms = 1.0
        gens = 0

    run = MatchRun(
        user_id=current_user.id if current_user else None,
        criteria_json={
            "natural_query": payload.natural_query,
            "location_query": effective_location,
            "budget_max": effective_budget_max,
            "billing_period": effective_billing,
            "property_types": effective_types,
            "guests_count": effective_guests,
            "required_amenities": payload.required_amenities,
            "preferred_amenities": effective_pref_am,
        },
        algorithm_version=algo_ver,
        weights_json=weights,
        baseline_top_score=baseline_top,
        ga_top_score=ga_top,
        selected_strategy=strategy,
        execution_ms=exec_ms,
    )
    db.add(run)
    db.flush()

    results_out = []
    for idx, cand in enumerate(ranked, start=1):
        mr = MatchResult(
            match_run_id=run.id,
            property_id=cand.property_obj.id,
            rank=idx,
            total_score=cand.total_score,
            score_breakdown=cand.score_breakdown,
            explanation=cand.explanation,
            passed_hard_filters=True,
            failed_constraints=[],
        )
        db.add(mr)
        results_out.append(
            {
                "rank": idx,
                "total_score": cand.total_score,
                "score_breakdown": cand.score_breakdown,
                "effective_price": cand.effective_price,
                "distance_km": cand.distance_km,
                "explanation": cand.explanation,
                "property": serialize_property(
                    cand.property_obj,
                    viewer_user_id=current_user.id if current_user else None,
                ),
            }
        )

    db.commit()

    return {
        "run_id": run.id,
        "algorithm_version": algo_ver,
        "selected_strategy": strategy,
        "generations_run": gens,
        "execution_ms": exec_ms,
        "baseline_top_score": baseline_top,
        "ga_top_score": ga_top,
        "weights": weights,
        "extracted_criteria": extracted.model_dump() if extracted else None,
        "matches": results_out,
        "excluded_count": len(excluded),
        "excluded_samples": [
            {
                "property_id": ex.property_obj.id,
                "title": ex.property_obj.title,
                "failed_constraints": ex.failed_constraints,
            }
            for ex in excluded[:5]
        ],
    }


@router.get("/saved-searches")
def list_saved_searches(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SavedSearch)
        .filter(SavedSearch.user_id == current_user.id)
        .order_by(SavedSearch.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "name": r.name,
                "search_json": r.search_json,
                "alert_enabled": r.alert_enabled,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.post("/saved-searches", status_code=201)
def create_saved_search(
    payload: SavedSearchCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = SavedSearch(
        user_id=current_user.id,
        name=payload.name.strip(),
        search_json=payload.search_json,
        alert_enabled=payload.alert_enabled,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "name": item.name,
        "search_json": item.search_json,
        "alert_enabled": item.alert_enabled,
    }


@router.get("/{run_id}")
def get_match_run(run_id: int, db: Session = Depends(get_db)):
    run = (
        db.query(MatchRun)
        .options(joinedload(MatchRun.results).joinedload(MatchResult.property))
        .filter(MatchRun.id == run_id)
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Match run not found.")
    return {
        "run_id": run.id,
        "algorithm_version": run.algorithm_version,
        "selected_strategy": run.selected_strategy,
        "weights": run.weights_json,
        "criteria": run.criteria_json,
        "results": [
            {
                "rank": r.rank,
                "property_id": r.property_id,
                "total_score": r.total_score,
                "score_breakdown": r.score_breakdown,
                "explanation": r.explanation,
            }
            for r in sorted(run.results, key=lambda x: x.rank)
        ],
    }
