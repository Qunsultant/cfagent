/** @deprecated Archived path-mirrored per gitops §22 (deprecated-archive-all, domain C). Superseded by src/services/researchPipeline.ts (definitions in src/supra/suprares/assets/options/strategies/*.json). Zero live consumers; frozen record, do not import. */
// @ts-nocheck
/**
 * @deprecated (#7543, options catalog slice 2) — DO NOT IMPORT.
 * The ten hand-written buildStructure arms, structuresForOutlook,
 * and missingIvForStructure as they stood before the generic
 * catalog-driven builder — superseded by ./researchPipeline.ts (definitions in
 * config/catalog/strategies/*.json, vocabulary derived in
 * src/shared/catalog). Retained per gitops §22; the census pin
 * test proves zero importers. Slice 8 (#6363) expands research
 * coverage from 10 structures to the full canonical catalog.
 */

export function structuresForOutlook(
  outlook: Outlook,
  ownershipAllowed: boolean,
  pmccEnabled: boolean
): string[] {
  switch (outlook) {
    case "bullish": {
      const list = [
        researchStructure("call_debit_spread"),
        researchStructure("put_credit_spread"),
      ];
      if (ownershipAllowed) list.push(researchStructure("cash_secured_put"));
      if (pmccEnabled) list.push(researchStructure("poor_mans_covered_call"));
      return list;
    }
    case "bearish":
      return [
        researchStructure("put_debit_spread"),
        researchStructure("call_credit_spread"),
      ];
    case "range_bound": {
      const list = [
        researchStructure("iron_condor"),
        researchStructure("long_call_butterfly"),
      ];
      if (pmccEnabled) list.push(researchStructure("poor_mans_covered_call"));
      return list;
    }
    case "volatile":
      return [
        researchStructure("long_straddle"),
        researchStructure("long_strangle"),
      ];
    default:
      return [];
  }
}


/**
 * #926: does building `name` fail ONLY because a required leg lacks chain
 * IV? Used to classify a null build as a counted missing-IV exclusion
 * instead of a silent skip. Mirrors buildStructure's leg selection for the
 * IV-dependent structures (straddle, strangle, PMCC); all other structures
 * return false here.
 */
export function missingIvForStructure(
  name: string,
  chain: ChainSnapshot,
  spot: number,
  config: ResearchConfig
): boolean {
  const rules = resolveResearchRules(config.rules);
  const hasIv = (leg: ProviderChainLeg | null | undefined): boolean =>
    leg != null && leg.iv != null && leg.iv > 0;
  if (name === "long_straddle" || name === "long_strangle") {
    const expiry = pickExpiry(
      chain.expiries,
      config.minDte,
      rules.structureTargetDteMin,
      rules.structureTargetDteMax
    );
    if (!expiry) return false;
    const call = findLeg(expiry, "call", () => true, spot);
    return call != null && !hasIv(call);
  }
  if (name === "pmcc") {
    const leaps = chain.expiries
      .filter((e) => e.dte >= rules.pmccLongLegMinDte)
      .sort((a, b) => a.dte - b.dte)[0];
    if (!leaps) return false;
    const long = findLeg(leaps, "call", (s) => s < spot * rules.pmccMoneyness, spot);
    return long != null && !hasIv(long);
  }
  return false;
}

export function buildStructure(
  name: string,
  chain: ChainSnapshot,
  spot: number,
  config: ResearchConfig
): BuiltStructure | null {
  const rules = resolveResearchRules(config.rules);
  const expiry = pickExpiry(
    chain.expiries,
    config.minDte,
    rules.structureTargetDteMin,
    rules.structureTargetDteMax
  );
  if (!expiry) return null;
  const qt = chain.asOf;
  const widthPct = rules.verticalWidthPct;

  const legOrNull = (
    type: "call" | "put",
    filter: (s: number, spot: number) => boolean,
    qty: number
  ): ResearchLeg | null => {
    const found = findLeg(expiry, type, filter, spot);
    return found ? toResearchLeg(found, qty, qt) : null;
  };

  let legs: ResearchLeg[] | null = null;
  let economics: StructureEconomics | null = null;
  let pmcc: TradeCard["pmcc"] = null;

  switch (name) {
    case "bull_call_spread": {
      const long = legOrNull("call", (s) => s >= spot, 1);
      const short = long ? legOrNull("call", (s) => s > long.strike, -1) : null;
      if (long && short) {
        legs = [long, short];
        economics = verticalSpreadEconomics(legs, spot);
      }
      break;
    }
    case "bull_put_spread": {
      const short = legOrNull("put", (s) => s <= spot, -1);
      const long = short ? legOrNull("put", (s) => s < short.strike, 1) : null;
      if (long && short) {
        legs = [short, long];
        economics = verticalSpreadEconomics(legs, spot);
      }
      break;
    }
    case "bear_put_spread": {
      const long = legOrNull("put", (s) => s <= spot, 1);
      const short = long ? legOrNull("put", (s) => s < long.strike, -1) : null;
      if (long && short) {
        legs = [long, short];
        economics = verticalSpreadEconomics(legs, spot);
      }
      break;
    }
    case "bear_call_spread": {
      const short = legOrNull("call", (s) => s >= spot, -1);
      const long = short ? legOrNull("call", (s) => s > short.strike, 1) : null;
      if (long && short) {
        legs = [short, long];
        economics = verticalSpreadEconomics(legs, spot);
      }
      break;
    }
    case "cash_secured_put": {
      const short = legOrNull("put", (s) => s < spot, -1);
      if (short) {
        legs = [short];
        // Single short put: max loss = strike - credit (stock to zero).
        const priced = [{ ...short, mid: (short.bid + short.ask) / 2 }];
        const credit = priced[0].mid;
        economics = {
          structure: "cash_secured_put",
          legs: priced,
          netDebit: 0,
          netCredit: Number(credit.toFixed(2)),
          maxLoss: Number((short.strike - credit).toFixed(2)),
          maxGain: Number(credit.toFixed(2)),
          breakevens: [Number((short.strike - credit).toFixed(2))],
          derivationNotes: [
            "Ownership-dependent strategy: only built when explicitly permitted. Max loss assumes stock to zero.",
          ],
        };
      }
      break;
    }
    case "iron_condor": {
      const putShort = legOrNull("put", (s) => s < spot * (1 - widthPct / 2), -1);
      const putLong = putShort ? legOrNull("put", (s) => s < putShort.strike, 1) : null;
      const callShort = legOrNull("call", (s) => s > spot * (1 + widthPct / 2), -1);
      const callLong = callShort ? legOrNull("call", (s) => s > callShort.strike, 1) : null;
      if (putShort && putLong && callShort && callLong) {
        legs = [putLong, putShort, callShort, callLong];
        economics = ironCondorEconomics(legs, spot);
      }
      break;
    }
    case "butterfly": {
      const body = findLeg(
        expiry,
        "call",
        (s) => Math.abs(s - spot) / spot < rules.butterflyBodyTolerancePct,
        spot
      );
      if (body) {
        const wingLow = legOrNull("call", (s) => s < body.strike, 1);
        const wingHigh = legOrNull("call", (s) => s > body.strike, 1);
        if (wingLow && wingHigh) {
          const bodyLeg = toResearchLeg(body, -2, qt);
          legs = [wingLow, bodyLeg, wingHigh];
          economics = butterflyEconomics(legs, spot);
        }
      }
      break;
    }
    case "long_straddle": {
      const call = legOrNull("call", () => true, 1);
      const put = call ? legOrNull("put", (s) => s === call.strike, 1) : null;
      // #926: chain IV required — without it the structure is not built.
      if (call && put && call.iv != null && call.iv > 0) {
        legs = [call, put];
        const priced = legs.map((l) => ({ ...l, mid: (l.bid + l.ask) / 2 }));
        const premium = priced.reduce((s, l) => s + l.mid, 0);
        const assess = straddleEconomics(legs, spot, call.iv, call.dte);
        economics = {
          structure: "long_straddle",
          legs: priced,
          netDebit: Number(premium.toFixed(2)),
          netCredit: 0,
          maxLoss: Number(premium.toFixed(2)),
          maxGain: null,
          breakevens: assess.breakevens,
          derivationNotes: assess.derivationNotes.concat([
            `Premium/expected-move ${assess.premiumToExpectedMove}.`,
          ]),
        };
      }
      break;
    }
    case "long_strangle": {
      const call = legOrNull("call", (s) => s > spot, 1);
      const put = call ? legOrNull("put", (s) => s < spot, 1) : null;
      // #926: chain IV required — without it the structure is not built.
      if (call && put && call.iv != null && call.iv > 0) {
        legs = [call, put];
        const priced = legs.map((l) => ({ ...l, mid: (l.bid + l.ask) / 2 }));
        const premium = priced.reduce((s, l) => s + l.mid, 0);
        const assess = straddleEconomics(legs, spot, call.iv, call.dte);
        economics = {
          structure: "long_strangle",
          legs: priced,
          netDebit: Number(premium.toFixed(2)),
          netCredit: 0,
          maxLoss: Number(premium.toFixed(2)),
          maxGain: null,
          breakevens: assess.breakevens,
          derivationNotes: assess.derivationNotes,
        };
      }
      break;
    }
    case "pmcc": {
      // Issue #353 — the long leg needs a LEAPS expiry; the catalog's
      // poor_mans_covered_call declares farMinDte: 180, so >= 180 here
      // (was >= 300, which no loaded expiry could satisfy).
      const leaps = chain.expiries
        .filter((e) => e.dte >= rules.pmccLongLegMinDte)
        .sort((a, b) => a.dte - b.dte)[0];
      if (leaps) {
        const long = findLeg(leaps, "call", (s) => s < spot * rules.pmccMoneyness, spot);
        const shortExp = pickExpiry(
          chain.expiries,
          config.minDte,
          rules.structureTargetDteMin,
          rules.structureTargetDteMax
        );
        const short = shortExp ? findLeg(shortExp, "call", (s) => s > spot, spot) : null;
        // #926: the long leg's chain IV is required to price the PMCC.
        if (long && short && short.strike > long.strike && long.iv != null && long.iv > 0) {
          const longLeg = toResearchLeg(long, 1, qt);
          const shortLeg = toResearchLeg(short, -1, qt);
          legs = [longLeg, shortLeg];
          const model = pmccEconomics({
            longCall: longLeg,
            shortCall: shortLeg,
            spot,
            rate: config.riskFreeRate,
            dividendYield: config.dividendYield,
            longIv: long.iv,
          });
          const priced = legs.map((l) => ({ ...l, mid: (l.bid + l.ask) / 2 }));
          economics = {
            structure: "pmcc",
            legs: priced,
            netDebit: model.netDebit,
            netCredit: 0,
            maxLoss: model.maxLoss,
            maxGain: model.maxProfit,
            breakevens: [],
            derivationNotes: model.derivationNotes,
          };
          pmcc = {
            maxProfit: model.maxProfit,
            maxLoss: model.maxLoss,
            netDebit: model.netDebit,
            maxProfitSpot: model.maxProfitSpot,
          };
        }
      }
      break;
    }
    default:
      return null;
  }
  if (!legs || !economics) return null;
  return { name, legs, economics, pmcc };
}

