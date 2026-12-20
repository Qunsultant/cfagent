import { readDoorInput } from "./doorInput";
/** SupraDoc V2 door: same one schema as MCP generate/get/list. UX/external surface. */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { supraDocV2Door } from "@supra/doc";
import { SupraDocGenerateInput } from "@supra/doc";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { V2ErrorSchema } from "../schemas";
const SupraDocFailure = z.object({ ok: z.literal(false), code: z.string(), error: z.string() }).openapi("SupraDocFailure");
const SupraDocOutcome = z.object({ format: z.string(), status: z.string(), key: z.string().optional(), fileName: z.string().optional(), error: z.string().optional() }).openapi("SupraDocOutcome");
const SupraDocGenerateResponse = z.union([z.object({ ok: z.literal(true), key: z.string(), fileName: z.string(), outcomes: z.array(SupraDocOutcome).optional() }), SupraDocFailure]).openapi("SupraDocGenerateResponse");
const SupraDocAssetMeta = z.object({ key: z.string(), fileName: z.string(), storedAt: z.string() }).openapi("SupraDocAssetMeta");
const SupraDocListResponse = z.union([z.object({ ok: z.literal(true), assets: z.array(SupraDocAssetMeta) }), SupraDocFailure]).openapi("SupraDocListResponse");
const SupraDocGetResponse = z.union([z.object({ ok: z.literal(true), fileName: z.string(), byteLength: z.number(), base64: z.string() }), SupraDocFailure]).openapi("SupraDocGetResponse");
export function registerV2SupraDocRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  const guard = (c: never) => (c as {get:(k:string)=>unknown}).get("caller") as { login?: string; userLogin?: string } | undefined;
  app.openapi(createRoute({ method:"post", path:"/api/v2/supradoc/generate", tags:["SupraDoc"], summary:"Generate report asset from canonical payload (formats selectable; optional schedule/publish/payment)",
    request:{ body:{ content:{ "application/json":{ schema: SupraDocGenerateInput } } } },
    responses:{ 200:{description:"Generated asset outcomes",content:{"application/json":{schema:SupraDocGenerateResponse}}}, 401:{description:"Authentication required",content:{"application/json":{schema:V2ErrorSchema}}}, 400:{description:"Invalid input",content:{"application/json":{schema:V2ErrorSchema}}} } }),
    async (c) => { const caller=guard(c as never); if(!caller) return c.json({ok:false as const,code:"unauthenticated",error:"Authentication required."},401);
      const parsedInput=await readDoorInput(c.req.raw); if(parsedInput.ok===false) return c.json({ok:false as const,code:"invalid_json",error:parsedInput.error},400); const body=parsedInput.input; const login=caller.login??caller.userLogin??"";
      try { return c.json(await supraDocV2Door.dispatch(c.env as never, login, "generate_report_asset", body) as never,200); }
      catch(e){ return c.json({ok:false,code:"SUPRADOC_INPUT_INVALID",error:e instanceof Error?e.message:String(e)} as never,400); } });
  app.openapi(createRoute({ method:"get", path:"/api/v2/supradoc/assets", tags:["SupraDoc"], summary:"List acting user report assets",
    responses:{ 200:{description:"Assets",content:{"application/json":{schema:SupraDocListResponse}}}, 401:{description:"Authentication required",content:{"application/json":{schema:V2ErrorSchema}}} } }),
    async (c) => { const caller=guard(c as never); if(!caller) return c.json({ok:false as const,code:"unauthenticated",error:"Authentication required."},401);
      return c.json(await supraDocV2Door.dispatch(c.env as never, caller.login??caller.userLogin??"", "list_report_assets", {}) as never,200); });
  app.openapi(createRoute({ method:"get", path:"/api/v2/supradoc/assets/{key}", tags:["SupraDoc"], summary:"Get one report asset by key",
    request:{ params: z.object({ key: z.string() }) },
    responses:{ 200:{description:"Asset",content:{"application/json":{schema:SupraDocGetResponse}}}, 404:{description:"Asset not found",content:{"application/json":{schema:SupraDocFailure}}}, 400:{description:"Invalid input",content:{"application/json":{schema:SupraDocFailure}}}, 401:{description:"Authentication required",content:{"application/json":{schema:V2ErrorSchema}}} } }),
    async (c) => { const caller=guard(c as never); if(!caller) return c.json({ok:false as const,code:"unauthenticated",error:"Authentication required."},401);
      const r=await supraDocV2Door.dispatch(c.env as never, caller.login??caller.userLogin??"", "get_report_asset", {key:c.req.param("key")}) as {ok:boolean;code?:string}; return c.json(r as never, r.ok?200:(r.code==="SUPRADOC_ASSET_NOT_FOUND"?404:400)); });
}
