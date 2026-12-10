/**
 * Issue #7146 — the read-only GraphQL surface over the run ledger
 * and the job definitions (drizzle-graphql).
 *
 * POST /api/ledger/graphql accepts a GraphQL query document and
 * executes it against the D1 tables through a schema derived from
 * the Drizzle tables — the same tables the seed writes and the
 * engine records into. It is a READ surface only: mutations are
 * omitted (`mutations: false`) and relations are not traversed
 * (`relationsDepthLimit: 0`), so a query can read the ledger and
 * the definitions but cannot write anything or fan out through
 * foreign keys.
 *
 * It does not fix the FKs — it is the read surface over the tables
 * the seed fix makes consistent. Auth: the Worker entry
 * establishes the API request context before this handler runs
 * (src/server.ts), so an unauthenticated caller never reaches it.
 */
import { graphql } from "graphql";
import { buildSchema } from "drizzle-graphql";
import { createDrizzleD1Db } from "../../data/d1QueryLogger";
import {
  jobPipelineDefinitionVersions,
  jobPipelineDefinitions,
  jobRunRecords,
  jobStageEvents,
} from "../../data/drizzleSchema";
import type { Env } from "../../types";

/** The GraphQL schema over the ledger + definitions tables. */
export function buildLedgerGraphqlSchema(d1: D1Database) {
  const db = createDrizzleD1Db(d1, {
    schema: {
      jobPipelineDefinitions,
      jobPipelineDefinitionVersions,
      jobRunRecords,
      jobStageEvents,
    },
  });
  // Read-only: no mutations, no relation traversal.
  return buildSchema(db, { mutations: false, relationsDepthLimit: 0 });
}

export async function handleLedgerGraphqlRoutes(
  request: Request,
  env: Env,
  _url: URL,
  path: string,
): Promise<Response | null> {
    // The branch is indented 4 spaces, like the other route modules:
    // the route-inventory pin (tests/server_route_inventory_2902.test.ts)
    // reads only indent-4 `if (` branches.
    if (path === "/api/ledger/graphql" && request.method === "POST") {
      if (!env.AGENT_DB) {
        return new Response(
          JSON.stringify({ errors: [{ message: "AGENT_DB is not bound." }] }),
          { status: 503, headers: { "content-type": "application/json" } },
        );
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return new Response(
          JSON.stringify({ errors: [{ message: "Request body must be JSON." }] }),
          { status: 400, headers: { "content-type": "application/json" } },
        );
      }
      const query =
        body && typeof body === "object" && typeof (body as { query?: unknown }).query === "string"
          ? (body as { query: string }).query
          : null;
      if (!query) {
        return new Response(
          JSON.stringify({ errors: [{ message: "Request body must carry a string `query`." }] }),
          { status: 400, headers: { "content-type": "application/json" } },
        );
      }
      const variables =
        body && typeof body === "object" && (body as { variables?: unknown }).variables
          ? ((body as { variables: Record<string, unknown> }).variables ?? {})
          : {};
      const { schema } = buildLedgerGraphqlSchema(env.AGENT_DB);
      const result = await graphql({
        schema,
        source: query,
        variableValues: variables,
      });
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
  return null;
}
