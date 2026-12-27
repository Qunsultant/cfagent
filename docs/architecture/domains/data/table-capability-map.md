# Table to capability map

Source of truth for table ownership. Issues link here; issue is not documentation. Generated from `src/data/schema/<hub>/<capability>.ts` sqliteTable definitions, checked against baseline SQL. Regenerate on schema change; drift fails gate.

- Capabilities: 33 total (owner ruling 2026-12-25, docs/supra/supraops.md allocation; docs/supra/suprahub.md count 32 is stale, reconciliation owed by owning update); schema-owning capabilities in this map: 28; capabilities without schema tables: suprabox, supracap, supraexe, supraops, plus one further capability with no schema file in this map (suprapod/supraway are not capabilities)
- Mapped tables: 248
- Baseline tables: 244
- Unmapped baseline tables: 0 (owner ruling required, never guessed)

## bizhub / supramkt (13)

| Table | Schema file |
|---|---|
| `agent_ads` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_external_ads` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_offer_suppressions` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_referral_attributions` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_referral_code_rules` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_referral_codes` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_referral_rules` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_referral_trial_extensions` | `src/data/schema/bizhub/supramkt.ts` |
| `agent_referrals` | `src/data/schema/bizhub/supramkt.ts` |
| `mas_ads` | `src/data/schema/bizhub/supramkt.ts` |
| `mas_external_ads` | `src/data/schema/bizhub/supramkt.ts` |
| `mas_promotions` | `src/data/schema/bizhub/supramkt.ts` |
| `mas_referrals` | `src/data/schema/bizhub/supramkt.ts` |

## bizhub / suprasku (8)

| Table | Schema file |
|---|---|
| `agent_bundle_members` | `src/data/schema/bizhub/suprasku.ts` |
| `agent_categories` | `src/data/schema/bizhub/suprasku.ts` |
| `agent_price_catalogue` | `src/data/schema/bizhub/suprasku.ts` |
| `agent_product_bundles` | `src/data/schema/bizhub/suprasku.ts` |
| `agent_products` | `src/data/schema/bizhub/suprasku.ts` |
| `agent_store_operators` | `src/data/schema/bizhub/suprasku.ts` |
| `mas_categories` | `src/data/schema/bizhub/suprasku.ts` |
| `product_versions` | `src/data/schema/bizhub/suprasku.ts` |

## bizhub / suprasoc (4)

| Table | Schema file |
|---|---|
| `social_briefs` | `src/data/schema/bizhub/suprasoc.ts` |
| `social_drafts` | `src/data/schema/bizhub/suprasoc.ts` |
| `social_pending_approvals` | `src/data/schema/bizhub/suprasoc.ts` |
| `social_pipeline_runs` | `src/data/schema/bizhub/suprasoc.ts` |

## exphub / supraexp (5)

| Table | Schema file |
|---|---|
| `agent_nav_persona_defaults` | `src/data/schema/exphub/supraexp.ts` |
| `agent_nav_preset_state` | `src/data/schema/exphub/supraexp.ts` |
| `agent_nav_presets` | `src/data/schema/exphub/supraexp.ts` |
| `agent_nav_tenant_allowances` | `src/data/schema/exphub/supraexp.ts` |
| `agent_nav_user_allowlists` | `src/data/schema/exphub/supraexp.ts` |

## finhub / suprapay (28)

| Table | Schema file |
|---|---|
| `agent_approved_free_quota_counts` | `src/data/schema/finhub/suprapay.ts` |
| `agent_approved_free_quota_settings` | `src/data/schema/finhub/suprapay.ts` |
| `agent_approved_free_quotas` | `src/data/schema/finhub/suprapay.ts` |
| `agent_billing_customers` | `src/data/schema/finhub/suprapay.ts` |
| `agent_billing_policy` | `src/data/schema/finhub/suprapay.ts` |
| `agent_billing_policy_dunning` | `src/data/schema/finhub/suprapay.ts` |
| `agent_billing_policy_periods` | `src/data/schema/finhub/suprapay.ts` |
| `agent_billing_policy_stripe_prices` | `src/data/schema/finhub/suprapay.ts` |
| `agent_bundle_purchases` | `src/data/schema/finhub/suprapay.ts` |
| `agent_cfpay_channel_purchases` | `src/data/schema/finhub/suprapay.ts` |
| `agent_code_redemption_counts` | `src/data/schema/finhub/suprapay.ts` |
| `agent_code_redemptions` | `src/data/schema/finhub/suprapay.ts` |
| `agent_code_run_balances` | `src/data/schema/finhub/suprapay.ts` |
| `agent_commercial_accounts` | `src/data/schema/finhub/suprapay.ts` |
| `agent_credit_claims` | `src/data/schema/finhub/suprapay.ts` |
| `agent_credit_redemptions` | `src/data/schema/finhub/suprapay.ts` |
| `agent_free_access_grants` | `src/data/schema/finhub/suprapay.ts` |
| `agent_free_run_allowances` | `src/data/schema/finhub/suprapay.ts` |
| `agent_free_run_counts` | `src/data/schema/finhub/suprapay.ts` |
| `agent_native_ledger_rows` | `src/data/schema/finhub/suprapay.ts` |
| `agent_paid_submissions` | `src/data/schema/finhub/suprapay.ts` |
| `agent_payment_proof_redemptions` | `src/data/schema/finhub/suprapay.ts` |
| `agent_refund_policy` | `src/data/schema/finhub/suprapay.ts` |
| `agent_refunds` | `src/data/schema/finhub/suprapay.ts` |
| `agent_runs_pack_balances` | `src/data/schema/finhub/suprapay.ts` |
| `agent_runs_pack_drafts` | `src/data/schema/finhub/suprapay.ts` |
| `agent_runs_pack_versions` | `src/data/schema/finhub/suprapay.ts` |
| `agent_top_up_drafts` | `src/data/schema/finhub/suprapay.ts` |

## finhub / suprarev (3)

| Table | Schema file |
|---|---|
| `agent_journal_accounts` | `src/data/schema/finhub/suprarev.ts` |
| `agent_journal_entries` | `src/data/schema/finhub/suprarev.ts` |
| `agent_referral_earnings` | `src/data/schema/finhub/suprarev.ts` |

## finhub / suprasub (4)

| Table | Schema file |
|---|---|
| `agent_bundle_entitlements` | `src/data/schema/finhub/suprasub.ts` |
| `agent_subscription_plan_features` | `src/data/schema/finhub/suprasub.ts` |
| `agent_subscription_plans` | `src/data/schema/finhub/suprasub.ts` |
| `agent_subscriptions` | `src/data/schema/finhub/suprasub.ts` |

## grchub / supraaud (4)

| Table | Schema file |
|---|---|
| `agent_audit_chain` | `src/data/schema/grchub/supraaud.ts` |
| `agent_audit_policy_actions` | `src/data/schema/grchub/supraaud.ts` |
| `agent_audit_policy_settings` | `src/data/schema/grchub/supraaud.ts` |
| `agent_chain_audit` | `src/data/schema/grchub/supraaud.ts` |

## grchub / supraivv (2)

| Table | Schema file |
|---|---|
| `agent_conformance_cells` | `src/data/schema/grchub/supraivv.ts` |
| `agent_mesh_eval_results` | `src/data/schema/grchub/supraivv.ts` |

## invhub / suprares (46)

| Table | Schema file |
|---|---|
| `agent_market_edges` | `src/data/schema/invhub/suprares.ts` |
| `agent_market_nodes` | `src/data/schema/invhub/suprares.ts` |
| `agent_screener_task_entries` | `src/data/schema/invhub/suprares.ts` |
| `agent_thesis_realizations` | `src/data/schema/invhub/suprares.ts` |
| `mas_autopilot` | `src/data/schema/invhub/suprares.ts` |
| `mas_cancel_previews` | `src/data/schema/invhub/suprares.ts` |
| `mas_challenger_approvals` | `src/data/schema/invhub/suprares.ts` |
| `mas_challenger_promotions` | `src/data/schema/invhub/suprares.ts` |
| `mas_challengers` | `src/data/schema/invhub/suprares.ts` |
| `mas_discovery_alerts` | `src/data/schema/invhub/suprares.ts` |
| `mas_discovery_runs` | `src/data/schema/invhub/suprares.ts` |
| `mas_discovery_setup_runs` | `src/data/schema/invhub/suprares.ts` |
| `mas_events` | `src/data/schema/invhub/suprares.ts` |
| `mas_goals` | `src/data/schema/invhub/suprares.ts` |
| `mas_index_lists` | `src/data/schema/invhub/suprares.ts` |
| `mas_index_members` | `src/data/schema/invhub/suprares.ts` |
| `mas_job_outcomes` | `src/data/schema/invhub/suprares.ts` |
| `mas_job_outcomes_meta` | `src/data/schema/invhub/suprares.ts` |
| `mas_ladder_states` | `src/data/schema/invhub/suprares.ts` |
| `mas_opportunity_scans` | `src/data/schema/invhub/suprares.ts` |
| `mas_outcome_tracking` | `src/data/schema/invhub/suprares.ts` |
| `mas_outcomes` | `src/data/schema/invhub/suprares.ts` |
| `mas_run_aliases` | `src/data/schema/invhub/suprares.ts` |
| `mas_runs` | `src/data/schema/invhub/suprares.ts` |
| `mas_screener_presets` | `src/data/schema/invhub/suprares.ts` |
| `mas_screening_activity` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_bank_active` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_bank_proposals` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_gates` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_profiles` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_reviews` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_weight_caps` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_weight_versions` | `src/data/schema/invhub/suprares.ts` |
| `mas_strategy_weights_v2` | `src/data/schema/invhub/suprares.ts` |
| `mas_trades` | `src/data/schema/invhub/suprares.ts` |
| `mas_transactions` | `src/data/schema/invhub/suprares.ts` |
| `mas_watchlists` | `src/data/schema/invhub/suprares.ts` |
| `research_evaluations` | `src/data/schema/invhub/suprares.ts` |
| `research_runs` | `src/data/schema/invhub/suprares.ts` |
| `research_settings` | `src/data/schema/invhub/suprares.ts` |
| `stock_copilot_activity` | `src/data/schema/invhub/suprares.ts` |
| `stock_copilot_control` | `src/data/schema/invhub/suprares.ts` |
| `stock_copilot_positions` | `src/data/schema/invhub/suprares.ts` |
| `strategies` | `src/data/schema/invhub/suprares.ts` |
| `strategy_usage` | `src/data/schema/invhub/suprares.ts` |
| `strategy_versions` | `src/data/schema/invhub/suprares.ts` |

## invhub / suprasim (2)

| Table | Schema file |
|---|---|
| `mas_comparison_arm_outcomes` | `src/data/schema/invhub/suprasim.ts` |
| `mas_scenarios` | `src/data/schema/invhub/suprasim.ts` |

## opshub / supradoc (2)

| Table | Schema file |
|---|---|
| `agent_reports` | `src/data/schema/opshub/supradoc.ts` |
| `mas_reports` | `src/data/schema/opshub/supradoc.ts` |

## opshub / suprapub (7)

| Table | Schema file |
|---|---|
| `agent_digest_pass_days` | `src/data/schema/opshub/suprapub.ts` |
| `agent_digest_sends` | `src/data/schema/opshub/suprapub.ts` |
| `agent_digest_subscriber_emails` | `src/data/schema/opshub/suprapub.ts` |
| `agent_notification_preferences` | `src/data/schema/opshub/suprapub.ts` |
| `agent_tenant_channels` | `src/data/schema/opshub/suprapub.ts` |
| `job_delivery_datasets` | `src/data/schema/opshub/suprapub.ts` |
| `mas_delivery_claims` | `src/data/schema/opshub/suprapub.ts` |

## opshub / suprasrv (4)

| Table | Schema file |
|---|---|
| `resource_alert_state` | `src/data/schema/opshub/suprasrv.ts` |
| `resource_comparison_reports` | `src/data/schema/opshub/suprasrv.ts` |
| `resource_daily_rollups` | `src/data/schema/opshub/suprasrv.ts` |
| `resource_sql_ops` | `src/data/schema/opshub/suprasrv.ts` |

## opshub / supratik (11)

| Table | Schema file |
|---|---|
| `agent_schedule_loop_settings` | `src/data/schema/opshub/supratik.ts` |
| `agent_synthesized_schedules` | `src/data/schema/opshub/supratik.ts` |
| `goal_firing_markers` | `src/data/schema/opshub/supratik.ts` |
| `paused_schedules` | `src/data/schema/opshub/supratik.ts` |
| `pending_schedule_approvals` | `src/data/schema/opshub/supratik.ts` |
| `schedule_tick_history` | `src/data/schema/opshub/supratik.ts` |
| `schedule_watchdog_first_seen` | `src/data/schema/opshub/supratik.ts` |
| `tik_goal_provenance` | `src/data/schema/opshub/supratik.ts` |
| `tik_goals` | `src/data/schema/opshub/supratik.ts` |
| `unified_schedule_settings` | `src/data/schema/opshub/supratik.ts` |
| `unified_schedules` | `src/data/schema/opshub/supratik.ts` |

## rsihub / suprarsi (6)

| Table | Schema file |
|---|---|
| `agent_calibration_decisions` | `src/data/schema/rsihub/suprarsi.ts` |
| `agent_calibration_falsifying_outcomes` | `src/data/schema/rsihub/suprarsi.ts` |
| `agent_mesh_proposals` | `src/data/schema/rsihub/suprarsi.ts` |
| `mas_adaptation_audit` | `src/data/schema/rsihub/suprarsi.ts` |
| `mas_learnings` | `src/data/schema/rsihub/suprarsi.ts` |
| `stock_copilot_learnings` | `src/data/schema/rsihub/suprarsi.ts` |

## rsihub / suprasyn (1)

| Table | Schema file |
|---|---|
| `agent_synthesized_source` | `src/data/schema/rsihub/suprasyn.ts` |

## sechub / suprasec (27)

| Table | Schema file |
|---|---|
| `agent_governance` | `src/data/schema/sechub/suprasec.ts` |
| `agent_proposal_transitions` | `src/data/schema/sechub/suprasec.ts` |
| `agent_proposals` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_access_requests` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_agent_access` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_api_keys` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_audit_events` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_bootstrap_proposals` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_broker_tokens` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_claims` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_genesis_markers` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_grant_proposals` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_identity_aliases` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_identity_bindings` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_mail_suppressions` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_memberships` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_permission_denials` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_policy_proposals` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_privacy_preferences` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_service_tokens` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_sessions` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_slack_principal_links` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_user_email_destinations` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_user_login_counts` | `src/data/schema/sechub/suprasec.ts` |
| `iaaa_user_quotas` | `src/data/schema/sechub/suprasec.ts` |
| `mas_policy_verdicts` | `src/data/schema/sechub/suprasec.ts` |
| `webhook_replay_nonces` | `src/data/schema/sechub/suprasec.ts` |

## sechub / suprawho (10)

| Table | Schema file |
|---|---|
| `account_binding_registries` | `src/data/schema/sechub/suprawho.ts` |
| `account_bindings` | `src/data/schema/sechub/suprawho.ts` |
| `agent_chain_identities` | `src/data/schema/sechub/suprawho.ts` |
| `agent_identity_attribute_index` | `src/data/schema/sechub/suprawho.ts` |
| `agent_onboarding_state` | `src/data/schema/sechub/suprawho.ts` |
| `agent_profile_idempotency_keys` | `src/data/schema/sechub/suprawho.ts` |
| `agent_report_identities` | `src/data/schema/sechub/suprawho.ts` |
| `agent_user_profiles` | `src/data/schema/sechub/suprawho.ts` |
| `tenants` | `src/data/schema/sechub/suprawho.ts` |
| `users` | `src/data/schema/sechub/suprawho.ts` |

## tekhub / supraflo (14)

| Table | Schema file |
|---|---|
| `agent_async_jobs` | `src/data/schema/tekhub/supraflo.ts` |
| `agent_chains` | `src/data/schema/tekhub/supraflo.ts` |
| `agent_shard_jobs` | `src/data/schema/tekhub/supraflo.ts` |
| `job_analyzed_datasets` | `src/data/schema/tekhub/supraflo.ts` |
| `job_enriched_datasets` | `src/data/schema/tekhub/supraflo.ts` |
| `job_generated_datasets` | `src/data/schema/tekhub/supraflo.ts` |
| `job_pipeline_artifacts` | `src/data/schema/tekhub/supraflo.ts` |
| `job_pipeline_definition_versions` | `src/data/schema/tekhub/supraflo.ts` |
| `job_pipeline_definitions` | `src/data/schema/tekhub/supraflo.ts` |
| `job_pipeline_instances` | `src/data/schema/tekhub/supraflo.ts` |
| `mas_async_jobs` | `src/data/schema/tekhub/supraflo.ts` |
| `mas_enrichment_runs` | `src/data/schema/tekhub/supraflo.ts` |
| `mas_stage_claims` | `src/data/schema/tekhub/supraflo.ts` |
| `screen_run_locks` | `src/data/schema/tekhub/supraflo.ts` |

## tekhub / supraque (4)

| Table | Schema file |
|---|---|
| `agent_breaker_state` | `src/data/schema/tekhub/supraque.ts` |
| `agent_dead_letter_records` | `src/data/schema/tekhub/supraque.ts` |
| `breaker_trip_alerts` | `src/data/schema/tekhub/supraque.ts` |
| `dlq_depth_state` | `src/data/schema/tekhub/supraque.ts` |

## tekhub / suprareg (5)

| Table | Schema file |
|---|---|
| `agent_bulk_move_targets` | `src/data/schema/tekhub/suprareg.ts` |
| `agent_bulk_moves` | `src/data/schema/tekhub/suprareg.ts` |
| `agent_fleet_registry` | `src/data/schema/tekhub/suprareg.ts` |
| `agent_version_moves` | `src/data/schema/tekhub/suprareg.ts` |
| `platforms` | `src/data/schema/tekhub/suprareg.ts` |

## tekhub / supraset (6)

| Table | Schema file |
|---|---|
| `agent_feed_job_config` | `src/data/schema/tekhub/supraset.ts` |
| `agent_tenant_settings` | `src/data/schema/tekhub/supraset.ts` |
| `kv_store` | `src/data/schema/tekhub/supraset.ts` |
| `mas_settings` | `src/data/schema/tekhub/supraset.ts` |
| `otel_config_overrides` | `src/data/schema/tekhub/supraset.ts` |
| `quote_source_setting` | `src/data/schema/tekhub/supraset.ts` |

## tekhub / supravia (2)

| Table | Schema file |
|---|---|
| `agent_mcp_jobs` | `src/data/schema/tekhub/supravia.ts` |
| `agent_mcp_settings` | `src/data/schema/tekhub/supravia.ts` |

## wishub / suprakno (2)

| Table | Schema file |
|---|---|
| `mas_agent_workspace_files` | `src/data/schema/wishub/suprakno.ts` |
| `mas_memory` | `src/data/schema/wishub/suprakno.ts` |

## wishub / supralin (6)

| Table | Schema file |
|---|---|
| `agent_mesh_trace_hops` | `src/data/schema/wishub/supralin.ts` |
| `agent_trace_records` | `src/data/schema/wishub/supralin.ts` |
| `agent_usage_events` | `src/data/schema/wishub/supralin.ts` |
| `usage_events` | `src/data/schema/wishub/supralin.ts` |
| `user_request_quota_charges` | `src/data/schema/wishub/supralin.ts` |
| `user_request_quota_overrides` | `src/data/schema/wishub/supralin.ts` |

## wishub / suprarec (11)

| Table | Schema file |
|---|---|
| `agent_work_item_events` | `src/data/schema/wishub/suprarec.ts` |
| `data_lifecycle_recreate_reports` | `src/data/schema/wishub/suprarec.ts` |
| `job_run_records` | `src/data/schema/wishub/suprarec.ts` |
| `job_stage_events` | `src/data/schema/wishub/suprarec.ts` |
| `mas_do_schema_marker` | `src/data/schema/wishub/suprarec.ts` |
| `mas_messages` | `src/data/schema/wishub/suprarec.ts` |
| `mas_report_confirmations` | `src/data/schema/wishub/suprarec.ts` |
| `mas_schema_migrations` | `src/data/schema/wishub/suprarec.ts` |
| `research_task_history` | `src/data/schema/wishub/suprarec.ts` |
| `research_task_store` | `src/data/schema/wishub/suprarec.ts` |
| `research_tasks` | `src/data/schema/wishub/suprarec.ts` |

## wishub / supratap (11)

| Table | Schema file |
|---|---|
| `agent_data_captures` | `src/data/schema/wishub/supratap.ts` |
| `agent_data_provider_routes` | `src/data/schema/wishub/supratap.ts` |
| `agent_data_providers` | `src/data/schema/wishub/supratap.ts` |
| `agent_iv_history` | `src/data/schema/wishub/supratap.ts` |
| `mas_data_captures` | `src/data/schema/wishub/supratap.ts` |
| `mas_data_provider_routes` | `src/data/schema/wishub/supratap.ts` |
| `mas_data_providers` | `src/data/schema/wishub/supratap.ts` |
| `mas_feed_datasets` | `src/data/schema/wishub/supratap.ts` |
| `mas_feed_snapshots` | `src/data/schema/wishub/supratap.ts` |
| `mas_iv_history` | `src/data/schema/wishub/supratap.ts` |
| `mas_options_chain_cache` | `src/data/schema/wishub/supratap.ts` |

## Unmapped (0)

In baseline SQL, no schema definition owner. Adapter/port move blocked for these until owner ruled.


#CDO-mha7
