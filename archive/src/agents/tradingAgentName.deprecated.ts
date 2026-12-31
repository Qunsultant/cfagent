// superseded-by: src/agents/trading-agent.ts (Worker executor, explicit login; #8470)
/**
 * TradingAgent instance naming (extracted from trading-agent.ts; issue
 * #6933 — platform code must not value-import the agent class module
 * for a pure naming helper, so the helper lives here, mirroring
 * screenerAgentName.ts).
 *
 * Instances are per-owner: `trading:<login>`. The bare "trading" name
 * belongs to the configured service identity (getServiceUserLogin) —
 * the only login that maps to it — so the live state behind it is
 * never orphaned and no other login inherits it.
 */

/**
 * The one instance-name scheme, shared by every gateway: the SERVICE
 * identity's instance is the bare "trading" — the same name the A2A
 * dispatcher resolves from the URL — and other users get
 * "trading:<login>". (Before the #291 A2 fix, the RPC helper used
 * "default"/"trading:<login>" while A2A used "trading", forking state
 * per gateway.) Issue #1185: the bare name belongs to the configured
 * service identity (getServiceUserLogin) — the only login that maps to
 * it — so the live state behind it is never orphaned and no other
 * login inherits it.
 */
export function tradingAgentName(userLogin: string, serviceUserLogin?: string | null): string {
  return serviceUserLogin && userLogin === serviceUserLogin
    ? "trading"
    : `trading:${userLogin}`;
}

/**
 * Inverse of tradingAgentName: the user login an instance name
 * encodes. The bare "trading" instance encodes the service identity —
 * null when none is configured (callers fail closed).
 */
export function tradingAgentUserLogin(instanceName: string, serviceUserLogin?: string | null): string | null {
  return instanceName.startsWith("trading:")
    ? instanceName.slice("trading:".length)
    : (serviceUserLogin ?? null);
}
