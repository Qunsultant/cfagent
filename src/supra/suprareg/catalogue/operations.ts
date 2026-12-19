/**
 * Issue #7949 — SupraReg operation catalogue registry.
 *
 * Every capability registers its generated operation catalogue
 * here (derived from its one definition, never hand-kept); the
 * served catalogue (GET /api/v2/mcp/catalogs via buildMcpCatalog)
 * reads this registry, so a registered capability's operations
 * are served with persona/audience/scope, REST path and MCP
 * tool together. Registration is by capability slug; a second
 * registration for the same slug replaces the first only when
 * it is the same generated catalogue re-registering at load.
 */
export interface RegisteredOperationCatalogueEntry {
  id: string;
  name: string;
  capability: string;
  method: string;
  path: string;
  summary: string;
  mcpTool: string;
  persona: string;
  audience: readonly string[];
  scope: string;
  view?: string;
}

const REGISTRY = new Map<string, readonly RegisteredOperationCatalogueEntry[]>();

export function registerOperationCatalogue(
  capability: string,
  entries: readonly RegisteredOperationCatalogueEntry[],
): void {
  REGISTRY.set(capability, entries);
}

export function registeredOperationCatalogues(): Record<
  string,
  readonly RegisteredOperationCatalogueEntry[]
> {
  return Object.fromEntries(REGISTRY);
}

export function registeredOperations(): RegisteredOperationCatalogueEntry[] {
  return [...REGISTRY.values()].flat();
}
