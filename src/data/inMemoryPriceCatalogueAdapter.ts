/**
 * Issue #2185 (sub-issue of #2012) — in-memory price catalogue.
 *
 * A test double with the same port semantics as the D1 adapter.
 * It is NOT a production store and NOT a second source of truth —
 * it exists so the port contract is testable without any store
 * at all. No migration concept applies here (there is no SQL to
 * migrate).
 *
 * Seeding: when `initial` is omitted, the adapter starts with
 * the proposed seed prices as v1 rows (the same values the D1
 * ensure writes). When `initial` is given — even empty — it is
 * used exactly, so a fail-closed test can build a catalogue with
 * no prices at all (`new InMemoryPriceCatalogueAdapter({})`).
 *
 * Approval (#2547): seeded and set prices are PROPOSED, exactly
 * like the D1 adapter. The `approvedBy` constructor option is a
 * fixture convenience for gate tests: it records the seeded
 * entries as approved by that approver, the same state the D1
 * adapter reaches after an operator approvePrice call.
 *
 * Issue #3289: a catalogue row IS a version — the store holds
 * one version chain per family+segment, and setPrice creates a
 * new version instead of updating a row in place.
 */
import {
  assertApproverId,
  assertCataloguePriceFamily,
  assertPriceUSD,
  CATALOGUE_PRICE_FAMILIES,
  catalogueProductId,
  PROPOSED_SEED_PRICES,
  type CataloguePriceFamily,
  type PriceCatalogue,
  type PriceEntry,
} from "./priceCataloguePorts";
import {
  assertSegment,
  DEFAULT_SEGMENT,
  resolveEffectiveVersion,
} from "./productPorts";
import { BusinessError } from "../outcomes/outcomeAspects";

export class InMemoryPriceCatalogueAdapter implements PriceCatalogue {
  // Keyed by the composite (productId, segment, version) — the
  // JSON tuple is an in-memory lookup key only, never persisted
  // and never leaving this adapter (#6117).
  private entries = new Map<string, PriceEntry>();

  private static keyOf(productId: string, segment: string, version: number): string {
    return JSON.stringify([productId, segment, version]);
  }

  constructor(initial?: Partial<Record<CataloguePriceFamily, number>>, options?: { approvedBy?: string }) {
    const seed: Partial<Record<CataloguePriceFamily, number>> = initial ?? { ...PROPOSED_SEED_PRICES };
    const approvedBy = options?.approvedBy !== undefined ? assertApproverId(options.approvedBy) : null;
    const now = Date.now();
    for (const [family, priceUSD] of Object.entries(seed)) {
      if (priceUSD === undefined) continue;
      const familyKey = assertCataloguePriceFamily(family);
      const productId = catalogueProductId(familyKey);
      this.entries.set(InMemoryPriceCatalogueAdapter.keyOf(productId, DEFAULT_SEGMENT, 1), {
        family: familyKey,
        priceUSD: assertPriceUSD(priceUSD),
        updatedAtMs: now,
        approvalStatus: approvedBy ? "approved" : "proposed",
        approvedBy,
        approvedAtMs: approvedBy ? now : null,
        productId: catalogueProductId(familyKey),
        segment: DEFAULT_SEGMENT,
        version: 1,
        effectiveFromMs: now,
        effectiveToMs: null,
      });
    }
  }

  async getPrice(family: string, segment?: string): Promise<number | null> {
    const entry = await this.getEntry(family, segment);
    return entry ? entry.priceUSD : null;
  }

  async getEntry(family: string, segment?: string): Promise<PriceEntry | null> {
    const entry = await this.getEffectiveEntry(
      family,
      segment === undefined ? DEFAULT_SEGMENT : assertSegment(segment),
    );
    if (!entry) return null;
    if (!Number.isFinite(entry.priceUSD) || entry.priceUSD <= 0) return null;
    return { ...entry };
  }

  async getApprovedPrice(family: string, segment?: string): Promise<number | null> {
    const entry = await this.getEntry(family, segment);
    if (!entry || entry.approvalStatus !== "approved") return null;
    return entry.priceUSD;
  }

  async getEffectiveEntry(family: string, segment: string, nowMs?: number): Promise<PriceEntry | null> {
    // Read path, fail-closed: an invalid family reads as no
    // effective entry (null), never a throw — the old getPrice
    // contract ("nope" → null) is preserved. The write path
    // (createVersion/setPrice) still validates the family.
    if (!(CATALOGUE_PRICE_FAMILIES as readonly string[]).includes(family)) return null;
    const familyKey = family as CataloguePriceFamily;
    const seg = assertSegment(segment);
    const versions = await this.listVersions(familyKey, seg);
    return resolveEffectiveVersion(versions, seg, nowMs ?? Date.now());
  }

  async getAllPrices(): Promise<PriceEntry[]> {
    // Issue #3289: the operator price list is the effective
    // version per family for the default segment — one row per
    // family, never a stale or future version.
    const byFamily = new Map<CataloguePriceFamily, PriceEntry[]>();
    for (const entry of this.entries.values()) {
      const list = byFamily.get(entry.family) ?? [];
      list.push(entry);
      byFamily.set(entry.family, list);
    }
    const effective: PriceEntry[] = [];
    for (const versions of byFamily.values()) {
      const resolved = resolveEffectiveVersion(versions, DEFAULT_SEGMENT, Date.now());
      if (resolved) effective.push({ ...resolved });
    }
    return effective.sort((a, b) => (a.family < b.family ? -1 : a.family > b.family ? 1 : 0));
  }

  async listVersions(family: string, segment?: string): Promise<PriceEntry[]> {
    const familyKey = assertCataloguePriceFamily(family);
    const productId = catalogueProductId(familyKey);
    return [...this.entries.values()]
      .filter((e) => e.productId === productId && (segment === undefined || e.segment === segment))
      .sort(
        (a, b) =>
          a.effectiveFromMs - b.effectiveFromMs ||
          a.version - b.version,
      )
      .map((e) => ({ ...e }));
  }

  async createVersion(input: {
    family: CataloguePriceFamily;
    priceUSD: number;
    segment?: string;
    effectiveFromMs?: number;
    effectiveToMs?: number | null;
  }): Promise<PriceEntry> {
    const family = assertCataloguePriceFamily(input.family);
    const priceUSD = assertPriceUSD(input.priceUSD);
    const segment = input.segment === undefined ? DEFAULT_SEGMENT : assertSegment(input.segment);
    const effectiveFromMs = input.effectiveFromMs ?? Date.now();
    if (!Number.isFinite(effectiveFromMs) || effectiveFromMs < 0) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
    const effectiveToMs = input.effectiveToMs ?? null;
    if (effectiveToMs !== null && (!Number.isFinite(effectiveToMs) || effectiveToMs <= effectiveFromMs)) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
    const productId = catalogueProductId(family);
    // Two versions may share an effectiveFromMs (same-ms
    // creation is a race, not a caller error — see the 0058
    // header note): the resolver tiebreaks ties by greatest
    // version, so the newest version wins. No bump: a version
    // created "effective now" must be effective now.
    const siblings = await this.listVersions(family, segment);
    const version = siblings.reduce((max, s) => Math.max(max, s.version), 0) + 1;
    const record: PriceEntry = {
      family,
      priceUSD,
      updatedAtMs: Date.now(),
      // #2547: a price write is a proposal; the new version
      // carries no approval.
      approvalStatus: "proposed",
      approvedBy: null,
      approvedAtMs: null,
      productId,
      segment,
      version,
      effectiveFromMs,
      effectiveToMs,
    };
    this.entries.set(
      InMemoryPriceCatalogueAdapter.keyOf(record.productId, record.segment, record.version),
      record,
    );
    return { ...record };
  }

  async setPrice(input: { family: unknown; priceUSD: unknown }): Promise<PriceEntry> {
    // Issue #3289: set a price = create a new version.
    return this.createVersion({
      family: assertCataloguePriceFamily(input.family),
      priceUSD: assertPriceUSD(input.priceUSD),
    });
  }

  async approvePrice(input: {
    family: unknown;
    approverId: unknown;
    segment?: unknown;
  }): Promise<PriceEntry> {
    const family = assertCataloguePriceFamily(input.family);
    const approverId = assertApproverId(input.approverId);
    const segment =
      input.segment === undefined || input.segment === null ? DEFAULT_SEGMENT : assertSegment(input.segment);
    // Issue #3289: approval targets the EFFECTIVE version for
    // the segment.
    const existing = await this.getEffectiveEntry(family, segment);
    if (!existing) {
      throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    }
    const now = Date.now();
    const record: PriceEntry = {
      ...existing,
      approvalStatus: "approved",
      approvedBy: approverId,
      approvedAtMs: now,
      updatedAtMs: now,
    };
    this.entries.set(
      InMemoryPriceCatalogueAdapter.keyOf(existing.productId, existing.segment, existing.version),
      record,
    );
    return { ...record };
  }
}
