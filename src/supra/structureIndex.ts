/**
 * SupraHub capability structure index (issue #7631) — the one list of
 * every ownable capability home: owning hub, group, and status.
 * Source of truth for membership: docs/supra/suprahub.md (34 ownable)
 * and docs/supra/suprapod.md (base 17 on main; owner base decision
 * pending — see PR loose-ends, this index follows main). Status:
 * "exists" (home on main), "created" (structure landed by #7631),
 * "in-flight" (another lane creates the home; not duplicated here).
 * Pinned by tests/supra_structure_index_7631.test.ts.
 */
export type SupraCapabilityGroup = "substrate" | "shared" | "runtime" | "extension";
export type SupraCapabilityHomeStatus = "exists" | "created" | "in-flight";

export interface SupraCapabilityHome {
  capability: string;
  alias: string;
  hub: string;
  group: SupraCapabilityGroup;
  status: SupraCapabilityHomeStatus;
  home: string;
}

export const SUPRA_CAPABILITY_HOMES: readonly SupraCapabilityHome[] = [
  {
    capability: "SupraSec",
    alias: "@supra/sec",
    hub: "SecHub",
    group: "substrate",
    status: "exists",
    home: "src/supra/suprasec",
  },
  {
    capability: "SupraReg",
    alias: "@supra/reg",
    hub: "TekHub",
    group: "substrate",
    status: "exists",
    home: "src/supra/suprareg",
  },
  {
    capability: "SupraSet",
    alias: "@supra/set",
    hub: "TekHub",
    group: "substrate",
    status: "exists",
    home: "src/supra/supraset",
  },
  {
    capability: "SupraRec",
    alias: "@supra/rec",
    hub: "WisHub",
    group: "substrate",
    status: "exists",
    home: "src/supra/suprarec",
  },
  {
    capability: "SupraWho",
    alias: "@supra/who",
    hub: "SecHub",
    group: "substrate",
    status: "exists",
    home: "src/supra/suprawho",
  },
  {
    capability: "SupraPub",
    alias: "@supra/pub",
    hub: "OpsHub",
    group: "shared",
    status: "exists",
    home: "src/supra/suprapub",
  },
  {
    capability: "SupraPay",
    alias: "@supra/pay",
    hub: "FinHub",
    group: "shared",
    status: "exists",
    home: "src/supra/suprapay",
  },
  {
    capability: "SupraVia",
    alias: "@supra/via",
    hub: "TekHub",
    group: "shared",
    status: "exists",
    home: "src/supra/supravia",
  },
  {
    capability: "SupraSku",
    alias: "@supra/sku",
    hub: "BizHub",
    group: "shared",
    status: "exists",
    home: "src/supra/suprasku",
  },
  {
    capability: "SupraDoc",
    alias: "@supra/doc",
    hub: "OpsHub",
    group: "shared",
    status: "exists",
    home: "src/supra/supradoc",
  },
  {
    capability: "SupraSub",
    alias: "@supra/sub",
    hub: "FinHub",
    group: "shared",
    status: "exists",
    home: "src/supra/suprasub",
  },
  {
    capability: "SupraExp",
    alias: "@supra/exp",
    hub: "ExpHub",
    group: "shared",
    status: "exists",
    home: "src/supra/supraexp",
  },
  {
    capability: "SupraFlo",
    alias: "@supra/flo",
    hub: "TekHub",
    group: "runtime",
    status: "exists",
    home: "src/supra/supraflo",
  },
  {
    capability: "SupraTik",
    alias: "@supra/tik",
    hub: "OpsHub",
    group: "runtime",
    status: "exists",
    home: "src/supra/supratik",
  },
  {
    capability: "SupraQue",
    alias: "@supra/que",
    hub: "TekHub",
    group: "runtime",
    status: "exists",
    home: "src/supra/supraque",
  },
  {
    capability: "SupraTap",
    alias: "@supra/tap",
    hub: "WisHub",
    group: "runtime",
    status: "exists",
    home: "src/supra/supratap",
  },
  {
    capability: "SupraRes",
    alias: "@supra/res",
    hub: "InvHub",
    group: "runtime",
    status: "exists",
    home: "src/supra/suprares",
  },
  {
    capability: "SupraCap",
    alias: "@supra/cap",
    hub: "InvHub",
    group: "extension",
    status: "exists",
    home: "src/supra/supracap",
  },
  {
    capability: "SupraSim",
    alias: "@supra/sim",
    hub: "InvHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprasim",
  },
  {
    capability: "SupraBox",
    alias: "@supra/box",
    hub: "InvHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprabox",
  },
  {
    capability: "SupraKno",
    alias: "@supra/kno",
    hub: "WisHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprakno",
  },
  {
    capability: "SupraLin",
    alias: "@supra/lin",
    hub: "WisHub",
    group: "extension",
    status: "exists",
    home: "src/supra/supralin",
  },
  {
    capability: "SupraRev",
    alias: "@supra/rev",
    hub: "FinHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprarev",
  },
  {
    capability: "SupraSoc",
    alias: "@supra/soc",
    hub: "BizHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprasoc",
  },
  {
    capability: "SupraMkt",
    alias: "@supra/mkt",
    hub: "BizHub",
    group: "extension",
    status: "exists",
    home: "src/supra/supramkt",
  },
  {
    capability: "SupraExe",
    alias: "@supra/exe",
    hub: "OpsHub",
    group: "extension",
    status: "exists",
    home: "src/supra/supraexe",
  },
  {
    capability: "SupraSyn",
    alias: "@supra/syn",
    hub: "RSIHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprasyn",
  },
  {
    capability: "SupraPre",
    alias: "@supra/pre",
    hub: "GRCHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprapre",
  },
  {
    capability: "SupraAud",
    alias: "@supra/aud",
    hub: "GRCHub",
    group: "extension",
    status: "exists",
    home: "src/supra/supraaud",
  },
  {
    capability: "SupraIVV",
    alias: "@supra/ivv",
    hub: "GRCHub",
    group: "extension",
    status: "exists",
    home: "src/supra/supraivv",
  },
  {
    capability: "SupraRSI",
    alias: "@supra/rsi",
    hub: "RSIHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprarsi",
  },
  {
    capability: "SupraOps",
    alias: "@supra/ops",
    hub: "TekHub",
    group: "extension",
    status: "in-flight",
    home: "src/supra/supraops",
  },
  {
    capability: "SupraKit",
    alias: "@supra/kit",
    hub: "TekHub",
    group: "extension",
    status: "in-flight",
    home: "src/supra/suprakit",
  },
  {
    capability: "SupraSrv",
    alias: "@supra/srv",
    hub: "OpsHub",
    group: "extension",
    status: "exists",
    home: "src/supra/suprasrv",
  },
];

/** In-flight homes and the work creating them (not duplicated here). */
export const SUPRA_IN_FLIGHT_HOMES = {
  SupraOps: "Qunsultant/cfagent#9061",
  SupraKit: "Qunsultant/cfagent#9061",
} as const;
