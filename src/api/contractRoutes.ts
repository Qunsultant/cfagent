/**
 * Issue #1024 P2 — the contract route table: one entry per route
 * mounted on the one Hono adapter (`src/api/honoAdapter.ts`).
 *
 * #7780: the sole entry (the duplicate GET /api/me proof route) is
 * removed — GET /api/v2/me (SupraSec gateway/identityRoutes) is the
 * one caller-status route. The table stays as the adapter's mount
 * point; it is empty until a family lane adds a contract route.
 */
import type { ContractRouteDef } from "./honoAdapter";

export const CONTRACT_ROUTES: ContractRouteDef[] = [];
