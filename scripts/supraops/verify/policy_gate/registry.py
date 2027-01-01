"""Policy Gate check registry (#8758 slice 3).

Order is the original evaluate_policy order, preserved exactly so
failure lists are byte-identical: body checks (a, b, c, x, h, k, l, o, q)
gated on not-diff-only and not-pure-docs, then (d), (e), (f), (i),
(j), (m), (n), (p)/(y), (r), (s), (t), (u), (v), (w), (z), (aa), (ab), (ac), (ad)
— (y)/(z)/(aa) ported from current main at reconform. (g) is superseded by
(i) and registered as a no-op so the letter census stays complete.
"""
from __future__ import annotations

from typing import List, Optional

from .checks import (
    check_a_linked_issue,
    check_b_lane_label,
    check_c_agent_hashtag,
    check_d_changelog,
    check_e_docs_scope,
    check_f_stale_base,
    check_g_superseded,
    check_h_process_documentation,
    check_i_no_deletion,
    check_j_deprecation,
    check_k_out_of_scope,
    check_l_reuse_dependencies,
    check_m_aop,
    check_n_pin_discipline,
    check_o_doc_sync,
    check_p_client_boundary,
    check_q_generation,
    check_r_mirrored_tests,
    check_s_do_growth,
    check_t_root_layout,
    check_u_manual_surface,
    check_v_register_tool,
    check_w_residency,
    check_x_product_name,
    check_z_archive_convergence,
    check_aa_duplicate_home,
    check_ab_owner_reviews,
    check_ac_standards,
    check_ad_pr_scope,
    check_ae_identity,
    check_af_census_claim,
    check_ag_doors_ban,
    check_ah_duplicate_diff,
    check_ai_generated_proof,
    check_aj_consumer_proof,
    check_ak_architecture,
    check_al_criteria_registry,
)
from .context import build_context

# Body/attribution checks: skipped for diff-only and pure-docs PRs.
BODY_CHECKS = [
    check_a_linked_issue.check,
    check_b_lane_label.check,
    check_c_agent_hashtag.check,
    check_x_product_name.check,
    check_h_process_documentation.check,
    check_k_out_of_scope.check,
    check_l_reuse_dependencies.check,
    check_o_doc_sync.check,
    check_q_generation.check,
]

# Diff checks, in original order. (g) sits between (f) and (i) as the
# superseded no-op; each check carries its own pure-docs gating, as
# the original sections did.
DIFF_CHECKS = [
    check_d_changelog.check,
    check_e_docs_scope.check,
    check_f_stale_base.check,
    check_g_superseded.check,
    check_i_no_deletion.check,
    check_j_deprecation.check,
    check_m_aop.check,
    check_n_pin_discipline.check,
    check_p_client_boundary.check,
    check_r_mirrored_tests.check,
    check_s_do_growth.check,
    check_t_root_layout.check,
    check_u_manual_surface.check,
    check_v_register_tool.check,
    check_w_residency.check,
    check_z_archive_convergence.check,
    check_aa_duplicate_home.check,
    check_ab_owner_reviews.check,
    check_ac_standards.check,
    check_ad_pr_scope.check,
    # Pre-merge gate (ae)-(ak), owner 2026-12-30, CEO-aimp sole
    # owner: recomputed from the diff, run on pure-docs too
    # (identity/scope never skipped by file type).
    check_ae_identity.check,
    check_af_census_claim.check,
    check_ag_doors_ban.check,
    check_ah_duplicate_diff.check,
    check_ai_generated_proof.check,
    check_aj_consumer_proof.check,
    check_ak_architecture.check,
    check_al_criteria_registry.check,
]


def evaluate_policy(
    base: str = "origin/main",
    head: str = "HEAD",
    title: str = "",
    body: str = "",
    labels: Optional[List[str]] = None,
    diff_only: bool = False,
    skip_stale_base: bool = False,
    pr_number: Optional[int] = None,
    pr_author: str = "",
    pr_created_at: str = "",
    pr_reopened: bool = False,
) -> List[str]:
    """Run all policy gate evaluations and return any failure reasons."""
    ctx = build_context(
        base=base,
        head=head,
        title=title,
        body=body,
        labels=labels,
        diff_only=diff_only,
        skip_stale_base=skip_stale_base,
        pr_number=pr_number,
        pr_author=pr_author,
        pr_created_at=pr_created_at,
        pr_reopened=pr_reopened,
    )
    failures: List[str] = []
    if not diff_only and not ctx.is_pure_docs:
        for check in BODY_CHECKS:
            failures.extend(check(ctx))
    for check in DIFF_CHECKS:
        failures.extend(check(ctx))
    return failures
