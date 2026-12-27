module.exports = {
  forbidden: [
    // Schema files: cross-capability FK .references(() => table.id) pairs are inherently cyclic and lazy; exempt.
    {
      name: "no-circular",
      severity: "error",
      from: { pathNot: "^src/data/schema/" },
      to: { circular: true, pathNot: "^src/data/schema/" },
    },
    {
      name: "client-no-server",
      severity: "error",
      from: { path: "^src/client" },
      to: { path: "^src/(server|agents|data)/" },
    },
    {
      name: "capability-barrel-only",
      severity: "error",
      from: { path: "^src/supra/([^/]+)/" },
      to: { path: "^src/supra/(?!$1/)[^/]+/(?!index\\.)", pathNot: "(screenerNames|operationAccess)\\.ts$" },
    },
    {
      name: "agent-no-deterministic-internal",
      severity: "error",
      from: { path: "^src/agents" },
      to: { path: "^src/supra/[^/]+/(core|adapters)/" },
    },
    {
      name: "no-nlq",
      severity: "error",
      from: { path: "^src/(?!agents/nlq)" },
      to: { path: "nlq" },
    },
    { name: "no-doors", severity: "error", from: {}, to: { path: "/doors/", pathNot: "^src/supra/supravia/gateway/index\\.ts$" } },
    {
      name: "no-legacy-command",
      severity: "error",
      from: {},
      to: { path: "commandLayer|legacy.*command" },
    },
    {
      name: "no-direct-provider",
      severity: "error",
      from: { path: "^src/(?!supra/supratap|data)" },
      to: { path: "(alpaca|etrade|polygon)Client" },
    },
    {
      name: "data-dialect-seam",
      severity: "warn",
      from: { path: "^src/(?!supra/supratap|data|supra/[^/]+/adapters/|supra/[^/]+/store/|retrieval/|telemetry/|supra/supratik/core/)" },
      to: { path: "drizzle-orm/(d1|sqlite-core)" },
    },
    {
      name: "vendor-seam-only",
      severity: "warn",
      from: { path: "^src/(?!.*adapters/|.*WorkerEntry|api/v2/app|sechubWorkerEntry|env\\.d\\.ts|.*Adapter)" },
      to: { path: "@hono/cloudflare-workers|@cloudflare/" },
    },
    { name: "no-do-binding", severity: "error", from: {}, to: { path: "cloudflareActorGateway" } },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ["exports"] },
  },
};
module.exports={forbidden:[
{name:"no-circular",severity:"error",from:{},to:{circular:true}},
{name:"client-no-server",severity:"error",from:{path:"^src/client"},to:{path:"^src/(server|agents|data)/"}},
{name:"capability-barrel-only",severity:"error",from:{path:"^src/supra/([^/]+)/"},to:{path:"^src/supra/(?!$1/)[^/]+/(?!index\\.)",pathNot:"(screenerNames|operationAccess|vocabulary)\\.ts$"}},
{name:"agent-no-deterministic-internal",severity:"error",from:{path:"^src/agents"},to:{path:"^src/supra/[^/]+/(core|adapters)/"}},
{name:"no-nlq",severity:"error",from:{path:"^src/(?!agents/nlq)"},to:{path:"nlq"}},
{name:"no-doors",severity:"error",from:{pathNot:"^src/supra/[^/]+/(index|doors/index)\\.ts$"},to:{path:"/doors/",pathNot:"^src/supra/supravia/doors/index\\.ts$"}},
{name:"no-legacy-command",severity:"error",from:{},to:{path:"commandLayer|legacy.*command"}},
{name:"no-direct-provider",severity:"error",from:{path:"^src/(?!supra/supratap|data)"},to:{path:"(alpaca|etrade|polygon)Client"}},
{name:"data-dialect-seam",severity:"warn",from:{path:"^src/(?!supra/supratap|data|supra/[^/]+/adapters/|supra/[^/]+/store/|retrieval/|telemetry/|supra/supratik/core/)"},to:{path:"drizzle-orm/(d1|sqlite-core)"}},
{name:"vendor-seam-only",severity:"warn",from:{path:"^src/(?!.*adapters/|.*WorkerEntry|api/v2/app|sechubWorkerEntry|env\\.d\\.ts|.*Adapter)"},to:{path:"@hono/cloudflare-workers|@cloudflare/"}},
{name:"no-do-binding",severity:"error",from:{},to:{path:"cloudflareActorGateway"}},
],options:{doNotFollow:{path:"node_modules"},tsPreCompilationDeps:true,enhancedResolveOptions:{exportsFields:["exports"]}}};
