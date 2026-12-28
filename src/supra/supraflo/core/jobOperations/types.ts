/**
 * SupraFlo JOB operation service types (#7793, PR #8027). The one
 * definitions live in ../../operations.ts (operation, description,
 * access, execution); this folder holds only each operation's one
 * Zod input schema and its service run function, moved from the
 * retired PlatformCommandRegistry commands. No operation registry,
 * door, or catalogue list lives here — ../../operations.ts turns
 * each schema+run pair into exactly one defineOperation definition,
 * from which the gateway generates api_flo_<operation> and
 * mcp_flo_<operation>.
 *
 * Identity comes only from the caller context (actingLogin
 * resolver, sessionId, carriers) — never from tool arguments.
 * getJob/listJobs/storage are the chat-turn carriers when the
 * surface has them; absent carriers fall back to owner-scoped D1
 * reads in the async-job handlers, fail-closed otherwise.
 */
import type { McpToolContext } from "../../../../patterns/interfaces";

/** Caller context for JOB handlers: the platform tool context. */
export type FloJobCaller = McpToolContext;
export type FloJobContext = McpToolContext;
