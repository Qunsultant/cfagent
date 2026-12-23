/**
 * Test helper (#7949 merge reconciliation): exercise the generated
 * SupraRes screener door with a faked service seam. The caller is
 * the boundary-resolved identity (system principal acting for the
 * login, consumer persona); transport is the v2 door request, so
 * tests pin the same implementation REST and MCP serve — no
 * legacy path adapter survives.
 */
import type { ScreenerService } from "../src/supra/suprares/core/screenerService";
import {
  executeScreenerOperation,
  type ScreenerOperationId,
} from "../src/supra/suprares/doors/screenerRoutes";

export async function doorScreener(
  service: ScreenerService,
  id: ScreenerOperationId,
  request: Request,
  userLogin: string,
  env: unknown = {},
): Promise<Response> {
  return executeScreenerOperation(
    id,
    request,
    env as never,
    undefined,
    { userLogin, principalKind: "system" },
    { service, classifyCaller: async () => "consumer" },
  );
}

/** Screen door (POST run / GET read) with the caller's service seam. */
export async function doorScreen(
  service: ScreenerService,
  request: Request,
  userLogin: string,
  env: unknown = {},
): Promise<Response> {
  return doorScreener(
    service,
    request.method === "GET"
      ? "api_screener_screen_read"
      : "api_screener_screen_run",
    request,
    userLogin,
    env,
  );
}
