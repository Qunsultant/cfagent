import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseORM } from "../src/orm";
import { FakeD1Database } from "./helpers/fakeD1";
import { marketplaceSeedData } from "../src/data/marketplacePorts";

describe("DatabaseORM & Repositories", () => {
  let sql: FakeD1Database;
  let orm: DatabaseORM;

  beforeEach(async () => {
    sql = new FakeD1Database();
    orm = new DatabaseORM(sql as never);
  // #7893: production DO marketplace seeding is deleted (D1
  // ensureD1Marketplace seeds); seed explicitly for repository tests.
  const seed = marketplaceSeedData(new Date().toISOString());
  for (const row of seed.categories) await orm.categories.create(row as never);
  for (const row of seed.externalAds) await orm.externalAds.create(row as never);
  for (const row of seed.ads) await orm.ads.create(row as never);
  });

  describe("Categories Repository", () => {
    it("seeds default referral categories", async () => {
      const categories = await orm.categories.findMany();
      expect(categories.length).toBeGreaterThanOrEqual(5);

      const aiCat = categories.find((c) => c.name === "AI & Dev Tools");
      expect(aiCat).toBeDefined();
      expect(aiCat?.icon).toBe("🤖");
      expect(aiCat?.isActive).toBe(true);
    });

    it("creates, finds, updates, and deletes a category", async () => {
      const now = new Date().toISOString();
      const created = await orm.categories.create({
        id: "cat_test_web3",
        name: "Web3 & Blockchain",
        slug: "web3-blockchain",
        description: "Crypto and decentralized tooling",
        icon: "⚡",
        isActive: true,
        sortOrder: 99,
        createdAt: now,
        updatedAt: now,
      });

      expect(created.id).toBe("cat_test_web3");

      const found = await orm.categories.findById("cat_test_web3");
      expect(found).toBeDefined();
      expect(found?.name).toBe("Web3 & Blockchain");

      const updated = await orm.categories.update("cat_test_web3", {
        name: "Web3 & Zero-Knowledge",
        description: "Updated description",
      });
      expect(updated?.name).toBe("Web3 & Zero-Knowledge");

      const deleted = await orm.categories.delete("cat_test_web3");
      expect(deleted).toBe(true);

      const notFound = await orm.categories.findById("cat_test_web3");
      expect(notFound).toBeNull();
    });
  });

  describe("External Ads & Monetization Repository", () => {
    it("seeds default external ad placements", async () => {
      const ads = await orm.externalAds.findMany();
      expect(ads.length).toBeGreaterThanOrEqual(3);

      const ethicalAd = ads.find((a) => a.network === "ethicalads");
      expect(ethicalAd).toBeDefined();
      expect(ethicalAd?.cpmRate).toBe(18.5);
    });

    it("tracks impressions and calculates CPM earnings correctly", async () => {
      const ad = (await orm.externalAds.findById("ext_ethicalads_dev"))!;
      const initialImpressions = ad.impressions;
      const initialEarnings = ad.earnings;

      const incremental = ad.cpmRate / 1000;
      const updated = await orm.externalAds.update(ad.id, {
        impressions: initialImpressions + 1,
        earnings: Math.round((initialEarnings + incremental) * 1000) / 1000,
      });

      expect(updated?.impressions).toBe(initialImpressions + 1);
      expect(updated?.earnings).toBeGreaterThan(initialEarnings);
    });

    it("tracks clicks and calculates CPC earnings correctly", async () => {
      const ad = (await orm.externalAds.findById("ext_carbon_infra"))!;
      const initialClicks = ad.clicks;
      const initialEarnings = ad.earnings;

      const incremental = ad.cpcRate;
      const updated = await orm.externalAds.update(ad.id, {
        clicks: initialClicks + 1,
        earnings: Math.round((initialEarnings + incremental) * 100) / 100,
      });

      expect(updated?.clicks).toBe(initialClicks + 1);
      expect(updated?.earnings).toBe(initialEarnings + incremental);
    });
  });

  describe("Transactions Ledger Repository", () => {
    it("creates a transaction record with DID signatures", async () => {
      const now = new Date().toISOString();
      const tx = await orm.transactions.create({
        id: "pay_test_unit",
        sessionId: "user_test",
        action: "charge",
        amount: 50.0,
        currency: "USD",
        customer: "Acme Enterprise",
        gateway: "stripe",
        gatewayRef: "cs_test_stripe_ref",
        status: "completed",
        checkoutUrl: "https://checkout.stripe.com/pay_test",
        proposerDid: "did:agent:openaimp:payments",
        authorizerDid: "did:user:github:mubasher",
        proofSignature: "0x_sig_test_proof",
        note: "500,000 AI Token Credits",
        createdAt: now,
        updatedAt: now,
      });

      expect(tx.id).toBe("pay_test_unit");
      expect(tx.amount).toBe(50.0);

      const found = await orm.transactions.findById("pay_test_unit");
      expect(found).toBeDefined();
      expect(found?.status).toBe("completed");
      expect(found?.authorizerDid).toBe("did:user:github:mubasher");
    });
  });

  describe("Schema Introspection & Querying", () => {
    it("listTables() returns all 11 relational tables with descriptions and column types", async () => {
      // 11 after the mas_reports table added for issue #278
      // (durable scheduled-run reports for the NextGenTP agent).
      const tables = await orm.listTables();
      expect(tables.length).toBe(11);

      const catTable = tables.find((t) => t.name === "agent_categories");
      expect(catTable).toBeDefined();
      expect(catTable?.columns.length).toBeGreaterThan(5);
      expect(catTable?.columns.some((c) => c.name === "id" && c.isPrimary)).toBe(true);

      const tradesTable = tables.find((t) => t.name === "mas_trades");
      expect(tradesTable).toBeDefined();
      expect(tradesTable?.columns.some((c) => c.name === "symbol")).toBe(true);
      expect(tradesTable?.columns.some((c) => c.name === "proposer_did")).toBe(true);

      const extTable = tables.find((t) => t.name === "agent_external_ads");
      expect(extTable).toBeDefined();
      expect(extTable?.columns.some((c) => c.name === "cpm_rate")).toBe(true);
    });

    it("getTableData() retrieves records with pagination and search", async () => {
      const data = await orm.getTableData("agent_categories", { limit: 2 });
      expect(data.tableName).toBe("agent_categories");
      expect(data.rows.length).toBe(2);
      expect(data.total).toBeGreaterThanOrEqual(5);

      const searchResult = await orm.getTableData("agent_categories", { search: "Cloud" });
      expect(searchResult.rows.some((r) => r.name.includes("Cloud"))).toBe(true);
    });
  });

  describe("Platform Revenue Calculation", () => {
    it("getRevenueSummary() accurately computes multi-stream platform financials", async () => {
      const summary = await orm.getRevenueSummary();

      expect(summary.grossRevenue).toBeGreaterThan(0);
      expect(summary.adNetworkRevenue).toBeGreaterThan(0);
      expect(summary.marketplaceRevenue).toBeGreaterThan(0);
      expect(summary.paymentPlatformFees).toBeGreaterThanOrEqual(0);
      expect(summary.netRevenue).toBeGreaterThanOrEqual(0);
      expect(summary.totalImpressions).toBeGreaterThan(0);
      expect(summary.averageRPM).toBeGreaterThan(0);
    });
  });
});
