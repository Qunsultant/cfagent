/**
 * Yahoo crumb session — extracted so calendar/research consumers
 * do not cycle through marketDataResearch.
 */
export interface YahooCrumbSession {
  cookie: string;
  crumb: string;
  expiresAt: number;
}

let activeYahooSession: YahooCrumbSession | null = null;
let yahooSessionPromise: Promise<YahooCrumbSession | null> | null = null;

export async function getYahooCrumbSession(): Promise<YahooCrumbSession | null> {
  const now = Date.now();
  if (activeYahooSession && activeYahooSession.expiresAt > now) {
    return activeYahooSession;
  }
  if (yahooSessionPromise) {
    return yahooSessionPromise;
  }

  yahooSessionPromise = (async () => {
    try {
      const cookieRes = await fetch("https://fc.yahoo.com", {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      const cookie = cookieRes.headers.get("set-cookie") || "";
      const crumbRes = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Cookie: cookie,
        },
      });
      if (!crumbRes.ok) return null;
      const crumb = (await crumbRes.text()).trim();
      if (!crumb || crumb.includes("<html") || crumb.includes("Invalid")) {
        return null;
      }
      activeYahooSession = {
        cookie,
        crumb,
        expiresAt: now + 3600 * 1000,
      };
      return activeYahooSession;
    } catch {
      return null;
    } finally {
      yahooSessionPromise = null;
    }
  })();

  return yahooSessionPromise;
}
