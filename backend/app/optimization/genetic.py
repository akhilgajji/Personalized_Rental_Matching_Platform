import random
import time
from dataclasses import dataclass
from typing import List, Sequence

from app.optimization.scoring import (
    CandidateEvaluation,
    weighted_sort_baseline,
)

ALGORITHM_VERSION = "ga-v1.0-shortlist-optimizer"


@dataclass
class OptimizationResult:
    ranked_candidates: List[CandidateEvaluation]
    excluded_candidates: List[CandidateEvaluation]
    baseline_top_score: float
    ga_top_score: float
    selected_strategy: str  # "ga" | "baseline"
    generations_run: int
    execution_ms: float
    algorithm_version: str = ALGORITHM_VERSION


def _shortlist_fitness(
    indices: Sequence[int],
    pool: Sequence[CandidateEvaluation],
    top_k: int,
) -> float:
    """
    Evaluate a candidate shortlist chromosome.
    Rewards high individual Fitness(p, u) weighted by rank position + modest locality/type diversity,
    and heavily penalizes duplicate indices or invalid hard-filter failures.
    """
    chosen = list(indices[:top_k])
    if len(set(chosen)) != len(chosen):
        return -10.0

    score = 0.0
    seen_localities = set()
    seen_types = set()
    for rank_idx, idx in enumerate(chosen):
        cand = pool[idx]
        if not cand.passed_hard_filters:
            return -10.0
        rank_decay = 1.0 / (1.0 + 0.12 * rank_idx)
        score += cand.total_score * rank_decay
        seen_localities.add(cand.property_obj.locality.lower())
        seen_types.add(cand.property_obj.property_type.lower())

    # Mild diversity bonus so top-K shortlists offer meaningful trade-offs
    diversity_bonus = 0.015 * (len(seen_localities) + len(seen_types))
    return round(score + diversity_bonus, 6)


def optimize_ranking_with_ga(
    evaluations: List[CandidateEvaluation],
    top_k: int = 5,
    population_size: int = 28,
    max_generations: int = 30,
    seed: int = 42,
) -> OptimizationResult:
    """
    Run Genetic Algorithm over valid candidates and compare against weighted-sort baseline.
    Always keeps the higher-scoring valid shortlist.
    """
    start = time.perf_counter()
    baseline_ranked = weighted_sort_baseline(evaluations)
    excluded = [e for e in evaluations if not e.passed_hard_filters]

    n_valid = len(baseline_ranked)
    if n_valid == 0:
        return OptimizationResult(
            ranked_candidates=[],
            excluded_candidates=excluded,
            baseline_top_score=0.0,
            ga_top_score=0.0,
            selected_strategy="baseline",
            generations_run=0,
            execution_ms=round((time.perf_counter() - start) * 1000, 2),
        )

    effective_k = min(top_k, n_valid)
    baseline_fitness = _shortlist_fitness(
        list(range(effective_k)), baseline_ranked, effective_k
    )

    if n_valid <= 2:
        return OptimizationResult(
            ranked_candidates=baseline_ranked,
            excluded_candidates=excluded,
            baseline_top_score=baseline_fitness,
            ga_top_score=baseline_fitness,
            selected_strategy="baseline",
            generations_run=0,
            execution_ms=round((time.perf_counter() - start) * 1000, 2),
        )

    rng = random.Random(seed)
    all_indices = list(range(n_valid))

    # Initialize population with baseline seeded as an elite chromosome
    population: List[List[int]] = [list(range(effective_k))]
    while len(population) < population_size:
        chrom = rng.sample(all_indices, effective_k)
        population.append(chrom)

    best_chrom = list(population[0])
    best_fit = _shortlist_fitness(best_chrom, baseline_ranked, effective_k)
    plateau_count = 0
    generations_run = 0

    for gen in range(max_generations):
        generations_run = gen + 1
        scored_pop = [
            (_shortlist_fitness(chrom, baseline_ranked, effective_k), chrom)
            for chrom in population
        ]
        scored_pop.sort(key=lambda item: item[0], reverse=True)

        if scored_pop[0][0] > best_fit + 1e-6:
            best_fit = scored_pop[0][0]
            best_chrom = list(scored_pop[0][1])
            plateau_count = 0
        else:
            plateau_count += 1

        if plateau_count >= 8:
            break

        # Elitism: preserve top 2 chromosomes
        next_pop: List[List[int]] = [list(scored_pop[0][1]), list(scored_pop[1][1])]

        while len(next_pop) < population_size:
            # Tournament selection (k=3)
            p1 = max(rng.sample(scored_pop, min(3, len(scored_pop))), key=lambda x: x[0])[1]
            p2 = max(rng.sample(scored_pop, min(3, len(scored_pop))), key=lambda x: x[0])[1]

            # Order-preserving crossover without duplicates
            cut = rng.randint(1, max(1, effective_k - 1))
            child = list(p1[:cut])
            for gene in p2:
                if gene not in child and len(child) < effective_k:
                    child.append(gene)
            for gene in all_indices:
                if gene not in child and len(child) < effective_k:
                    child.append(gene)

            # Mutation: swap a gene inside shortlist or pull an unseen candidate from pool
            if rng.random() < 0.30:
                pos = rng.randrange(effective_k)
                outside = [idx for idx in all_indices if idx not in child]
                if outside and rng.random() < 0.65:
                    child[pos] = rng.choice(outside)
                elif effective_k > 1:
                    pos2 = rng.randrange(effective_k)
                    child[pos], child[pos2] = child[pos2], child[pos]

            next_pop.append(child)

        population = next_pop

    if best_fit >= baseline_fitness:
        chosen_set = set(best_chrom)
        ga_ranked = [baseline_ranked[i] for i in best_chrom] + [
            baseline_ranked[i] for i in all_indices if i not in chosen_set
        ]
        selected_strategy = "ga"
        final_ranked = ga_ranked
    else:
        selected_strategy = "baseline"
        final_ranked = baseline_ranked

    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    return OptimizationResult(
        ranked_candidates=final_ranked,
        excluded_candidates=excluded,
        baseline_top_score=baseline_fitness,
        ga_top_score=best_fit,
        selected_strategy=selected_strategy,
        generations_run=generations_run,
        execution_ms=elapsed_ms,
    )
