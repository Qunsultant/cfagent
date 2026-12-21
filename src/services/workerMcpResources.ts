/**
 * Issue #6769 (Epic #6765, Slice 2 — FS-3 Services):
 * Worker-safe D1 marketplace ports and D1 schema metadata helpers so
 * Worker-hosted MCP tools and resources (`sqlite://categories/list`,
 * `sqlite://external-ads/inventory`, `sqlite://revenue/summary`,
 * `sqlite://schema/tables`, `mcp_rec_list_database_tables`) operate over D1
 * (`AGENT_DB`) without requiring a Durable Object `DatabaseORM`.
 */
import {
  createD1MarketplaceDb,
  createD1MarketplacePorts,
  ensureD1Marketplace,
} from "../data/d1MarketplaceAdapter";
import type { MarketplacePorts } from "../data/marketplacePorts";
import { MissingOrmError, type DatabaseORM, type TableMetadata } from "../data/ormFacade";
import { D1_CATALOGUE_ENTRIES } from "../data/schemaComponent/d1Catalogue.deprecated";

export async function getMarketplacePortsForMcp(
  env: { AGENT_DB?: unknown } | undefined,
  orm?: DatabaseORM,
): Promise<MarketplacePorts> {
  if (orm) {
    return orm.marketplacePorts(env ?? {});
  }
  const d1 = env?.AGENT_DB as D1Database | undefined;
  if (!d1) {
    throw new MissingOrmError("getMarketplacePortsForMcp (AGENT_DB unbound and no DatabaseORM injected)");
  }
  const db = createD1MarketplaceDb(d1);
  await ensureD1Marketplace(db);
  return createD1MarketplacePorts(db);
}

export function listD1CatalogueTableMetadata(): TableMetadata[] {
  const tables = new Map<string, TableMetadata>();
  for (const entry of D1_CATALOGUE_ENTRIES) {
    if (entry.kind !== "schema") continue;
    const upper = entry.statement.trim().toUpperCase();
    if (upper.startsWith("DROP ")) {
      tables.delete(entry.table);
      continue;
    }
    if (!upper.includes(" TABLE ") || upper.startsWith("ALTER ")) continue;
    tables.set(entry.table, {
      name: entry.table,
      description: `D1 table (${entry.code})`,
      rowCount: 0,
      columns: [],
    });
  }
  return [...tables.values()].sort((a, b) => a.name.localeCompare(b.name));
}
