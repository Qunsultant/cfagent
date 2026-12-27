// QA smoke self-heal issues (#8758 slice 5): extracted from qa-smoke.mjs.
export async function fileSelfHealIssues(results, BASE_URL, QA_INVESTIGATE_TOKEN) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log("  [SKIP] filing self-heal issues - GITHUB_TOKEN not set");
    return;
  }
  const failures = results.filter((r) => !r.ok && !r.skipped);
  if (failures.length === 0) return;

  for (const f of failures) {
    const title = `[QA self-heal] ${f.name}`;
    const body = [
      `**Check:** ${f.name}`,
      `**Detail:** ${f.detail || "(none)"}`,
      `**When:** ${new Date().toISOString()}`,
      `**Base URL:** ${BASE_URL}`,
      "",
      "What happens next: diagnose from the above, branch, and open a fix PR referencing this issue.",
      "This issue auto-closes when the check passes again on a deploy.",
    ].join("\n");

    try {
      // Check for existing open issue with same title (dedup)
      const searchRes = await fetch(
        `https://api.github.com/search/issues?q=${encodeURIComponent(`repo:OpenAIMP/cfagent "${title}" state:open`)}`,
        { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } },
      );
      const searchJson = await searchRes.json();
      if (searchJson.total_count > 0) {
        console.log(`  [SKIP] issue already open for: ${f.name}`);
        continue;
      }

      const createRes = await fetch(`https://api.github.com/repos/OpenAIMP/cfagent/issues`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title, body, labels: ["QA self-heal"] }),
      });
      if (createRes.ok) {
        const created = await createRes.json().catch(() => ({}));
        console.log(`  [ISSUE] filed for: ${f.name} (#${created.number || "?"})`);
        // Issue #162: trigger the supervised-fix investigation and post the
        // AI diagnosis as an issue comment for human review.
        if (created.number) {
          await postInvestigationComment(token, created.number, f, BASE_URL, QA_INVESTIGATE_TOKEN);
        }
      } else {
        console.log(`  [WARN] failed to file issue for ${f.name}: ${createRes.status}`);
      }
    } catch (err) {
      console.log(`  [WARN] issue filing error for ${f.name}: ${err.message}`);
    }
  }
}

// Issue #162: ask the worker to investigate the failure, then post the
// AI diagnosis as an issue comment so a human can supervise the fix.
export async function postInvestigationComment(
  token,
  issueNumber,
  failure,
  BASE_URL,
  QA_INVESTIGATE_TOKEN,
) {
  try {
    const invRes = await fetch(`${BASE_URL}/api/qa/investigate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(QA_INVESTIGATE_TOKEN ? { Authorization: `Bearer ${QA_INVESTIGATE_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        operation: failure.name,
        errorClass: failure.errorClass || "check_failed",
        detail: failure.detail || "(no detail captured)",
        runLink: process.env.GITHUB_SERVER_URL
          ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
          : undefined,
      }),
    });
    if (!invRes.ok) {
      console.log(`  [WARN] investigation endpoint returned ${invRes.status}`);
      return;
    }
    const { investigation } = await invRes.json();
    if (!investigation) return;
    const comment = [
      `## 🔍 Automated investigation (model: ${investigation.model})`,
      ``,
      `**Diagnosis:** ${investigation.diagnosis}`,
      ``,
      `**Likely cause:** ${investigation.likelyCause}`,
      ``,
      `**Proposed fix:** ${investigation.proposedFix}`,
      ``,
      `*Confidence: ${Math.round((investigation.confidence || 0) * 100)}% — a human should verify before opening a fix PR.*`,
    ].join("\n");
    const commentRes = await fetch(
      `https://api.github.com/repos/OpenAIMP/cfagent/issues/${issueNumber}/comments`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ body: comment }),
      },
    );
    console.log(
      commentRes.ok
        ? `  [INVESTIGATE] diagnosis posted on #${issueNumber}`
        : `  [WARN] failed to post diagnosis: ${commentRes.status}`,
    );
  } catch (err) {
    console.log(`  [WARN] investigation error for ${failure.name}: ${err.message}`);
  }
}
