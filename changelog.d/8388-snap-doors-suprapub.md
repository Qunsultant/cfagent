### Changed

- Browser/Slack extraction (#8388, Mars correction): Slack dispatch is a SupraPub Declared Door (mcp:write, HITL none, sync), approval ticket is a SupraExe Declared Door (mcp:trade, HITL approval, sync); snap/capture/scrape remain BrowserAgent tools. Caller-supplied humanApproved/proposerDid removed; proposerDid derived server-side. Version bump: patch.
