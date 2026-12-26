---
type: survey
status: snapshot
domains: [agentic]
capabilities: [SupraHub, SupraKno, SupraRSI]
issue: "#7200"
adr: []
---

# Research grounding for #7200 — how other repos define skills documents for agentic development

> Deep-research report (2026-12-05) grounding the SupraHub skill for fleet agents (issue #7200, `docs/agents/skills.md`). Kept intact as written, including its own caveats: it did not open cfagent's own docs, and SkillMD counts are flagged unverifiable there. Per-source notes stay with the research run and are not published here.

---
# Fleet skills.md — research report

## Summary

**Answer first.** There is no established standard called `skills.md` (lowercase, single file) for an always-on, fleet-wide skills document. What exists in real use is a two-layer system, and the fleet's document should be built as the always-on layer of that system, not as a third thing:

1. **Always-on router (what the fleet wants):** a short, plain-Markdown instruction file every agent loads at session start — `AGENTS.md` at the repo root is the open, cross-tool standard for this, with `CLAUDE.md`, `.github/copilot-instructions.md` and `.cursor/rules/*.mdc` as tool-specific equivalents. A governed companion such as `docs/agents/skills.md` works only if the root `AGENTS.md` points at it with a one-line trigger, exactly as the fleet already does for `docs/operations/gitops.md`.
2. **On-demand playbooks (what the fleet already has as a runtime pack, and must not confuse with this document):** Agent Skills — a folder containing `SKILL.md` (YAML frontmatter `name` + `description`, then Markdown steps), loaded only when a task matches its description. Anthropic originated it; it is now an open standard at agentskills.io, and registries such as SkillMD (`https://skillmd.com/`, evaluated below) lint and distribute these packs.

The strongest observed pattern, from Backblaze's `ai-saas-starter-kit` and from Vercel's evals, is: **a ~120–200-line always-on router that states only what an agent cannot infer from the code, names red-line rules with dates, gives one-line routes (trigger → owning doc/package) to deeper docs, and maps every enforceable rule to a mechanical check (test, lint, hook, or CI script) — with the rest living in linked, owned, per-topic docs.** The evidence base is young (preprints, vendor evals, practitioner post-mortems), not settled science, and it consistently punishes long, vague, duplicated, or auto-generated instruction files.

**Confidence:** High on formats, locations, and the router-vs-skill distinction (primary sources: agents.md, agentskills.io, Claude Code docs, GitHub Docs, plus live repo files). Medium on governance/drift mechanisms (observed in named repos and practitioner write-ups, but mostly single-repo experience, not controlled studies). The recommendation in §5 is my synthesis, clearly labelled as such — it is grounded in the observed patterns, not a quote from any one source.

**SkillMD verdict (user-suggested source):** `https://skillmd.com/` loads and is relevant — but only as a *registry and linter for on-demand SKILL.md packs*, not as a model for a fleet's always-on `skills.md`. Its docs/format pages are genuinely useful (lint rules SK001–SK040, capability flags, per-agent install paths). Its `/browse/top` page shows what good skill *descriptions* look like (task + explicit trigger) and is dominated by vendor bundles. Do not cite its skill counts or "top" ranking as evidence — the figures are unexplained and inconsistent across its own pages. Full evaluation in §1.7 and §5.

---

## Findings

### 1. How other repos and organisations define shared skills/knowledge documents

#### 1.1 The map: always-on vs on-demand

| Layer | File / format | When it loads | Who defines it |
|---|---|---|---|
| Always-on instructions | `AGENTS.md` (root, plain Markdown, no schema) | Every session / every turn | Open format, Agentic AI Foundation / Linux Foundation |
| Always-on, Claude-specific | `CLAUDE.md`, `.claude/rules/*.md` (path-scoped) | Every session; rules on matching files | Anthropic (Claude Code docs) |
| Always-on, Copilot-specific | `.github/copilot-instructions.md`; `.github/instructions/*.instructions.md` (`applyTo:`) | Every Copilot interaction; path-scoped on match | GitHub / Microsoft |
| Always-on, Cursor-specific | `.cursor/rules/*.mdc` (`description` / `globs` / `alwaysApply`) | Always, by relevance, by glob, or by @-mention | Cursor |
| On-demand playbook | `<skill>/SKILL.md` (+ `scripts/` `references/` `assets/`) | Only when task matches `description` | Agent Skills open standard (agentskills.io), originated Anthropic |
| Registry / distribution of on-demand skills | SkillMD, skills.sh, `github/awesome-copilot`, `gh skill`, `npx skills` | Install time, not session time | Third-party registries; not standards bodies |

The single most important distinction in the research: **always-on files are a router; skills are playbooks.** Anthropic's Claude Code docs say it directly: keep in `CLAUDE.md` only "facts Claude should hold in every session" and "if an entry is a multi-step procedure or only matters for one part of the codebase, move it to a skill or a path-scoped rule instead" (`https://code.claude.com/docs/en/memory`). GitHub's awesome-copilot guidance makes the same split: custom instructions define coding standards; skills enable task-specific workflows (`https://awesome-copilot.github.com/instruction/agent-skills/`).

#### 1.2 AGENTS.md — the cross-tool always-on standard

- **What it is:** "A simple, open format for guiding coding agents" — plain Markdown at the repo root, no required fields, no frontmatter, no schema. The project site's own sample is just three sections: dev-environment tips, testing instructions, PR instructions (`https://agents.md/`).
- **Provenance:** emerged August 2025 from OpenAI (Codex), Amp, Google (Jules), Cursor and Factory; contributed to the Agentic AI Foundation under the Linux Foundation on 9 December 2025, alongside MCP and Block's Goose. The site claims use by 60,000+ open-source repositories.
- **Consumption:** agents read the nearest `AGENTS.md` in the directory tree (closest wins); an explicit user instruction in chat overrides the file. Tools documented as reading it include Codex, Cursor, GitHub Copilot, Gemini CLI, Jules, Devin, Zed, Warp and Windsurf. Claude Code reads `AGENTS.md` when no `CLAUDE.md` exists, and a `CLAUDE.md` can import it with one line, `@AGENTS.md` (`https://code.claude.com/docs/en/memory`).
- **Real repo example — Backblaze `ai-saas-starter-kit`:** root `AGENTS.md` headed "This is the authoritative control surface for all coding agents. Read this first." (`https://github.com/backblaze-labs/ai-saas-starter-kit/blob/HEAD/AGENTS.md`). Its README states: "**AGENTS.md is the single source of truth for all coding agents.** A compact (~150-line) entry point gives agents the repository layout, architectural invariants, commands, conventions, and pointers to deeper docs. Agent-specific files (CLAUDE.md, etc.) are thin pointers back to AGENTS.md." (`https://github.com/backblaze-labs/ai-saas-starter-kit/blob/HEAD/README.md`)
- **Real repo example — multi-agent fleet analogue:** `JJiseong/ai-workspace-standards` uses root `AGENTS.md` as the "Single Source of Truth (SSOT) for the agent ecosystem, individual agent definitions, PM Gateway workflow, and execution plan templates", with an agent roster table and L0→L1→L2 inheritance (`https://github.com/jjiseong/ai-workspace-standards/blob/HEAD/AGENTS.md`). This is a template/workspace repo, not a product repo — useful as a structural precedent, not as proof the pattern works at product scale.
- **Limits, honestly stated:** `AGENTS.md` standardises a filename and a location, not a format. It has no version, no conformance test, and is advisory context, not an enforced control — Claude Code's docs: "no guarantee of strict compliance, especially for vague or conflicting instructions" (quoted in `https://cuimri.com/posts/agents-md-is-rotting/`). Codex caps combined project docs at 32 KiB by default and silently truncates past it (same source).

#### 1.3 CLAUDE.md and `.claude/rules/`

- Claude Code's native file (`https://code.claude.com/docs/en/memory`): project instructions at `./CLAUDE.md` or `./.claude/CLAUDE.md`, user at `~/.claude/CLAUDE.md`, org managed policy at OS-specific paths, personal at `./CLAUDE.local.md` (gitignored). Subdirectory files load on demand when Claude reads/writes/edits in that folder.
- **Size guidance from the vendor itself: target under 200 lines per file.** "Longer files consume more context and reduce adherence." Imports (`@path`) organise a long file but do not reduce context cost. Review files "periodically to remove outdated or conflicting instructions"; `/doctor prompt-audit` (v2.1.283+) checks for outdated/conflicting instructions and references to files/commands that do not exist.
- `.claude/rules/*.md`: one topic per file, `paths:` frontmatter scopes a rule to matching files so it loads only then.

#### 1.4 `.cursor/rules`, `.github/copilot-instructions.md`, `GEMINI.md`

- **Cursor:** project rules in `.cursor/rules/*.mdc` (frontmatter `description`, `globs`, `alwaysApply`), plus user rules and dashboard team rules (enforceable on Team/Enterprise plans). Legacy `.cursorrules` is deprecated. Team guidance (`https://dev.to/olivia_craft/cursor-rules-for-teams-how-to-share-ai-rules-across-your-entire-codebase-4l0g`): rules live in the repo, never in `~/.cursor/`; nested package rules override root, never duplicate it ("duplication is drift"); every rule declares scope; a rule is updated in the same PR as the dependency change it describes.
- **Copilot:** `.github/copilot-instructions.md` is repo-wide and always on; `.github/instructions/*.instructions.md` are path-scoped via `applyTo:` frontmatter; `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` are also read as agent instructions. Precedence on GitHub.com chat: personal > repository (path-specific, then repo-wide) > organisation (`https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions?tool=webui`).
- **Pattern across all four:** one canonical always-on file, thin pointers/symlinks for tool-specific names (`ln -s AGENTS.md CLAUDE.md`), never two full copies. The agent-agnostic guide puts it as a rule: "portable things get symlinks, generated things get a sync script, agent-specific things stay put" (`https://gist.github.com/davidgibsonp/337be9b80b3f03eccd188235c287bb05`).

#### 1.5 SKILL.md / Agent Skills packs (the on-demand format)

- **Spec** (`https://agentskills.io/`): a skill is a folder containing `SKILL.md`; YAML frontmatter (required: `name`, `description`; optional: `license`, `compatibility`, `metadata`, `allowed-tools` — the last experimental) plus a Markdown body; optional `scripts/`, `references/`, `assets/`. `name`: 1–64 chars, lowercase letters/numbers/hyphens, no leading/trailing/double hyphens, must match the parent directory. `description`: ≤1,024 chars, must say what the skill does *and when to use it*.
- **Progressive disclosure** (the format's core idea): (1) discovery — name + description only, ~100 tokens per skill at startup; (2) activation — full `SKILL.md` body when a task matches (spec recommends <500 lines / <5,000 tokens); (3) execution — bundled files only when the instructions point at them. Long material belongs in `references/`, one level deep.
- **Where each tool looks** (converging on `.agents/skills/` as the neutral location, but not uniform): Claude Code `.claude/skills/`; Codex `.agents/skills/`; Cursor `.agents/skills/` and `.cursor/skills/` (also reads `.claude/skills/`); Copilot `.github/skills/` / `.claude/skills/` / `.agents/skills/`; Gemini CLI `.agents/skills/`. Personal: `~/.claude/skills/`, `~/.agents/skills/`, `~/.copilot/skills/`. The agent-agnostic guide's answer to the fragmentation is canonical `.agents/skills/<name>/SKILL.md` plus symlinks into each tool's directory, enforced by a link script and pre-commit hooks.
- **Reference implementation:** `anthropics/skills` (`https://github.com/anthropics/skills`, 204,475 stars at read) — `skills/` (e.g. `docx`, `pdf`, `pptx`, `xlsx`, `webapp-testing`, `skill-creator`), `spec/`, `template/`. README: "Skills are folders of instructions, scripts, and resources that Claude loads dynamically… Each skill is self-contained in its own folder with a `SKILL.md` file"; the skills are "provided for demonstration and educational purposes only… Always test skills thoroughly in your own environment before relying on them for critical tasks."
- **Large methodology packs built on the format:**
  - `obra/superpowers` (`https://github.com/obra/superpowers`, ~333k stars): a full SDLC methodology as composable skills — brainstorming → git-worktrees → writing-plans → subagent-driven-development → TDD → code review → finishing-a-branch — plus a `using-superpowers` bootstrap skill injected at session start and after compaction via hooks. Per-harness plugin directories, `tests/`, `scripts/`.
  - `addyosmani/agent-skills` (`https://github.com/addyosmani/agent-skills`, ~123k stars): 26 skills across DEFINE → PLAN → BUILD → VERIFY → REVIEW → SHIP, each "a structured workflow with steps, verification gates, and anti-rationalization tables", with slash commands (`/spec`, `/plan`, `/build`, `/test`, `/review`, `/ship`) and per-tool setup docs. Its Cursor guidance is explicit: "Put workflow skills under `.cursor/skills/` … and short policies in `.cursor/rules/*.mdc` — do not paste full skills into rules."
  - `wshobson/agents` (`https://github.com/wshobson/agents`): 93 plugins, 199 agents, 185 skills, 103 commands, "written once in Markdown and adapted to each tool by generators with validation and evals" — canonical Claude-plugin-format Markdown, adapters generate per-harness formats, CI regenerates and validates artifacts, `make validate STRICT=1`, `plugin-eval` static skill checks.
  - `github/awesome-copilot` (`https://awesome-copilot.github.com/instruction/agent-skills/`): community collection; project skills at `.github/skills/<skill-name>/SKILL.md`; "the `description` field is the PRIMARY mechanism for automatic skill discovery. Copilot reads ONLY the `name` and `description` to decide whether to load a skill."

#### 1.6 `skills.md` (lowercase, single file) — the gap

- **No established pattern was found for a standalone `skills.md` file as an always-on fleet document.** Searches for `"skills.md"` as a filename returned SKILL.md packs, registry listings, and a `sites/agents/skills.md` documentation page about SKILL.md (Clawdie), not a fleet-governed `skills.md` document. The name is therefore *available* but *unloaded*: no agent auto-reads a file called `skills.md`, and the near-identical `SKILL.md` (uppercase, inside a skill folder) means something specific and different. Any fleet `skills.md` must be *reached* — via a pointer line in the root `AGENTS.md` — and must state in its first lines that it is not a SKILL.md pack.
- The closest real analogues to what the fleet wants are not called `skills.md`: Backblaze's root `AGENTS.md` (§1.2), `h0ffmann/skills`' AGENTS.md as "supreme operational standard" with 12 hard rules (via DeepWiki summary, `https://deepwiki.com/h0ffmann/skills/2-repository-rules` — secondary source, not the file itself), and the `docs/agents/` pattern in `akunzai/agent-skills`' `setup-agent-ready-repo` skill, which writes `docs/agents/issue-tracker.md`, `docs/agents/pull-request.md`, `docs/agents/verification.md` plus one read-trigger line per document in the root `AGENTS.md` — and explicitly says "Do not write a nested `AGENTS.md` under `docs/agents/`… They are repo-wide; the root trigger lines are how they are found" (`https://agentlefs.com/context/akunzai/agent-skills/skills/setup-agent-ready-repo/SKILL.md`).

#### 1.7 SkillMD (`https://skillmd.com/`) — user-suggested source, evaluated

- **Loads; relevant as a registry/linter for SKILL.md packs, not as a model for a fleet `skills.md`.** Homepage: "The Open Library of AI Agent Skills… free, open library… Search by task, category, or agent, then install with one CLI command (`npx get-skill add owner/name`), through the hosted MCP server, or by copying the SKILL.md file directly. Every public skill passes an automated safety review before it is listed." FAQ: "An Agent Skill is a reusable instruction file that teaches an AI agent to do one task well… It ships as a SKILL.md file: YAML frontmatter plus Markdown instructions. The agent loads it automatically when a request matches, and the same file works across Claude Code, Cursor, Codex, and 60+ other agents."
- **Docs (`https://skillmd.com/docs`):** "A skill is one `SKILL.md` file that any compatible agent loads on demand… The format is the one Anthropic documents for Agent Skills, and it is deliberately not vendor-specific." Install: `npm i -g get-skill`, `skillmd search "pdf extraction" --verified`, `skillmd add anthropic/docx -a claude-code`. "Skills sit alongside, not instead of, the Model Context Protocol: a skill is knowledge about how to do something, an MCP server is a capability the agent can call." Machine entry points: `/llms.txt` and `https://api.skillmd.com/v1/search?q=<query>` (returns a `raw_url` per result).
- **Format reference (`https://skillmd.com/docs/format`, published 2026-07-07, updated 2026-09-17) — the most useful page for the fleet.** It disclaims authority honestly: "SkillMD did not write that specification and holds no authority over it… the specification is the source and it outranks this page" (spec: `agentskills.io/specification`, released 18 Dec 2025, stewarded via the Agentic AI Foundation). What SkillMD adds is a *conformance layer*: its parser reads exactly three frontmatter fields (`name` required, ≤120 chars in its parser; `description` required, ≤1,024 chars; `license` optional, SPDX recommended); frontmatter must start at byte 0; whole file ≤256 KB. Lint rules SK001–SK040: SK001 parse failure (error, suppresses all other diagnostics), SK002 name, SK003 description, SK010 description <20 chars (warn), SK011 no license (warn), SK020 body <200 chars / stub (warn), SK021 no heading (warn), SK030 body >256 KB (error), SK040 name slug ≠ directory (warn, only when the directory is known). Quality score 0–100 from diagnostics + capability flags (weights unpublished, in `@skillmds/core`). Capability flags scanned from the body only: `docs_only`, `executes_scripts`, `network_calls`, `reads_secrets`, `untrusted_install` (fetch-and-execute; costs the most). "A flag points at a line, not at a verdict." Checks are runnable locally (`npx get-skill lint ./my-skill`, `--strict`, `--format sarif|github`), as a library (`@skillmds/core`), and in CI via GitHub Action `skillmds/skillmd/action@v1`.
- **Per-agent placement (`https://skillmd.com/agents`):** "68+ AI agents read Agent Skills", table of project vs global directories, always `<skill-name>/SKILL.md` inside — e.g. Claude Code `./.claude/skills` / `~/.claude/skills`, Cursor `./.cursor/skills`, Codex `./.codex/skills`, OpenCode `./.opencode/skills`, Kiro `./.kiro/skills`, and `./.agents/skills` for Gemini CLI, Antigravity, Warp, Copilot, Cline, Zed and others. Note: its Codex row (`./.codex/skills`) differs from other sources that say Codex reads `.agents/skills/` — treat SkillMD's table as its own claim, not sole authority.
- **Top skills (`https://skillmd.com/browse/top`):** shows "1–36 of 100 skills" (sort control present; the sort key is not stated in the extracted text, so do not claim the list is ranked by installs or downloads). The top 36 are dominated by vendor/publisher bundles: Anthropic (Frontend Design, PPTX, DOCX, Skill Creator, Canvas Design, XLSX, Theme Factory, Web Artifacts Builder, PDF), Microsoft (Entra App Registration, Azure Storage Blob TS, Azure Search Documents Py, M365 Agents Dotnet, Azure Postgres TS…), NVIDIA (VSS Manage Alerts, AI-Q Research, Jetson LLM Serve, Holoscan Sensor Bridge…), Google (Cloud SQL Basics, Gemini Agents API), plus Hugging Face, Vercel Labs (Find Skills), Addy Osmani (Frontend UI Engineering), and a few community/niche entries (Teardown 3D simulator, Caveman token-saver, WooCommerce, Tencent Docs Sheetagent in Chinese). Each entry is publisher + Bundle/Skill label + name + one description sentence + a figure and a date (e.g. "195k Jul 6", "23k Jul 6", "265 Oct 31"). **The extracted text does not label that figure** — it appears as "Audited 195k" on the homepage — so it must not be cited as an install/download count. Many vendor entries carry an "Audited" label; some community entries do not.
- **Description pattern in the top list (the transferable lesson):** task + explicit trigger, in one or two sentences. Strongest examples name the trigger: Teardown — "Use when someone asks how a machine works, wants a 'visual explainer', a 'simulator'…" with a long trigger list; WooCommerce — "Use when the project extends WooCommerce: Requires Plugins: woocommerce, wc_* APIs…"; Tencent Sheetagent — "当用户上传、引用或需要创建/编辑/分析任何 .xlsx/.xls/.csv 表格文件时使用" (when the user uploads/references/needs any spreadsheet file). Pure capability statements with no trigger (e.g. DOCX, XLSX, Cloud SQL Basics) are the weaker pattern.
- **Skill detail example (`https://skillmd.com/skills/anthropic/frontend-design`, published 2026-06-29, updated 2026-07-06):** body structured as stance → principles → process (brainstorm, explore, plan, critique, build, critique again; two passes, token system, ASCII wireframes) → restraint/self-critique → writing guidance. Safety verdict PASS; scanners SkillSpector PASS, Skill Scanner PASS; capability flag `reads_secrets` (illustrating that flags are line-based triage, not verdicts); licensed "Complete terms in LICENSE"; tagged Claude Code, Claude.ai, OpenAI Codex.
- **Limits / cautions:** SkillMD's skill counts are inconsistent across its own pages (homepage category counts; `/agents` says 1,725,388 safety-reviewed skills; an agent guide says 1,715,553) — do not quote any count as fact. It defines no always-on fleet document, no `skills.md` format, no multi-lane ownership, and no drift governance for a repo's own rules. Its value to the fleet is (a) the lintable SKILL.md conformance layer, (b) the per-agent install-path table, (c) the safety-review/capability-flag pattern as a review gate for third-party skills, and (d) the description discipline visible in its top list.

### 2. What these documents contain — structure, and what makes one useful

#### 2.1 Typical sections (observed across the examples above)

| Section | What it holds | Seen in |
|---|---|---|
| Identity / read-first line | "Read this first", scope, who it binds | Backblaze AGENTS.md §0; h0ffmann AGENTS.md |
| Repository map | One-line-per-directory layout (no architecture tour) | Backblaze §1; agents.md sample |
| Commands | Exact commands, with flags; only ones the agent cannot guess; when *not* to run the full suite | agents.md sample; Backblaze §6; Upweb "Commands" |
| Architectural invariants / boundaries | Layering, import bans, generated-file bans, "never X" | Backblaze §3; Ontopix AGENTS.md requirements |
| Quality expectations / definition of done | Tests per behaviour change, lint clean, docs in same PR, smallest coherent change | Backblaze §4, §7; addyosmani lifecycle |
| Mechanical enforcement table | Rule → the test/lint/hook that enforces it | Backblaze §5 (the clearest example) |
| Agent workflow / playbook | Ordered steps: read this → plan → implement → verify → update docs → hand off | Backblaze §7; Superpowers lifecycle; addyosmani commands |
| Doc-update mapping | Change type → doc to update, in the same PR | Backblaze §9 |
| Doc map / routes | Topic → location (one line each) | Backblaze §10; Upweb "Routes" |
| Red lines / boundaries | Outward actions needing approval, files never to touch, escalation | Upweb Rule 0b; h0ffmann 12 rules; Ontopix escalation rules |
| When unsure / gotchas | Dated entries, each naming the incident/test that now prevents recurrence | Backblaze §11; inspiredbyfrustration AGENTS.md ("Critical gotchas… every one cost a deploy", 137 lines, 13 sections) |
| Verification gates | Exact gate command, cheapest tier that can disprove the change, what runs at commit vs push vs CI | inspiredbyfrustration ("Proof… Each proof *runs once*"); addyosmani verification gates |

A SKILL.md body, by contrast, is narrower: overview → steps (inputs, outputs, edge cases) → error handling → examples/guidelines. Anthropic's template: name, description, `# My Skill Name`, instructions, `## Examples`, `## Guidelines` (`https://github.com/anthropics/skills`). SkillMD's fuller example (`pdf-table-extract`): Overview / Steps / Error handling, with an explicit "say so instead of returning empty or guessed data" rule (`https://skillmd.com/docs/format`).

#### 2.2 What distinguishes a useful one from a restatement

The sources converge on four tests, all stated in nearly the same words by independent authors:

1. **Only what the agent cannot infer.** "Include what an agent would get wrong by guessing, and leave out what it can read from the code" (AGENTS.md guidance, via `https://infragap.com/agents-md/`). Upweb: "Put three things in it: commands the agent cannot guess from `package.json`, rules it has already broken in your repo, and one-line pointers to existing packages and docs" (`https://upweb.dev/posts/how-to-write-an-agents-md-file`). Delete directory trees ("agents can run `ls`"), formatter-enforced style, post-mortems/history, and over-specified rules written by earlier agents.
2. **Checkable, not vague.** Claude Code docs: "Use 2-space indentation" not "Format code properly"; "Run `npm test` before committing" not "Test your changes" (`https://code.claude.com/docs/en/memory`). Cuimri's auditable test: "Be careful when changing the test fixtures" is not auditable; "Do not edit anything under `tests/fixtures/`. If a test needs a different fixture, stop and say which fixture and why" is (`https://cuimri.com/posts/agents-md-is-rotting/`).
3. **A router, not an encyclopaedia.** Keep the always-on file short (targets observed: ~120 lines Upweb, ~137 lines inspiredbyfrustration, ~150 lines Backblaze, <200 lines Claude Code) and point outward: one line per domain, trigger → owning doc/package. Vercel's compressed 8 KB docs index — an index pointing to retrievable files, not full docs — achieved 100% where full skill content did not (see §4).
4. **Every remaining sentence falsifiable.** "A rule that nothing can break isn't a rule; it's a suggestion the next agent will politely decline" (`https://dev.to/veaceslav/stop-trusting-your-agentsmd-the-drift-check-that-makes-it-a-contract-47pc`). Backblaze's §5 table is the model: each rule names its enforcer.

### 3. Where they are kept and how they are governed

#### 3.1 Placement (observed)

- **Root, always-on:** `AGENTS.md` at repo root (plus nested per-package `AGENTS.md` where the variant maps to a directory; closest wins). `CLAUDE.md` as a one-line pointer/symlink, not a second copy.
- **Governed docs beside the code:** `docs/agents/` for per-topic governed docs in the `akunzai/agent-skills` setup skill (`docs/agents/issue-tracker.md`, `pull-request.md`, `verification.md`), reached by one trigger line each in root `AGENTS.md`; `docs/` as "system of record" in Backblaze (features, workflows, SECURITY, RELIABILITY, exec-plans). This is the closest observed analogue to the fleet's `docs/operations/gitops.md` pattern.
- **Canonical portable skills:** `.agents/skills/<skill-name>/SKILL.md`, symlinked into `.claude/skills/`, `.cursor/skills/`, `.github/skills/` as needed; `.agents/AGENTS.md` as the self-management doc for that directory ("edit skills in `.agents/skills/`, never in `.claude/skills/`") — agent-agnostic gist. Copilot's native home is `.github/skills/`; the repo's own runtime pack should not be confused with either.
- **Personal vs shared:** `~/` locations (`~/.claude/skills/`, `~/.agents/skills/`, `~/.copilot/skills/`) are personal only. Anything that must bind a fleet lives in the repo, in git, on a branch, in a PR, with a reviewer — "If a rule affects code written for this project, it belongs in the repo, on a branch, in a PR, with a reviewer" (Cursor teams piece).

#### 3.2 Ownership

- **Named owner via CODEOWNERS + branch protection** is the only ownership mechanism observed working at scale. Pattern (multiple sources agree): a CODEOWNERS block at the end of the file (last matching pattern wins) naming a group — e.g. `AGENTS.md @acme/agent-rules`, `/.claude/ @acme/agent-rules`, `/.cursor/rules/ @acme/agent-rules`, `/.github/copilot-instructions.md @acme/agent-rules` — plus "Require review from Code Owners" on the default branch, and do-not-bypass for admin/agent tokens (`https://unlearn.dev/blog/tell-your-agent-who-owns-the-code`; `http://gethrbr.com/blog/who-owns-claude-md`; `https://variantgate.com/articles/agent-config-files-in-pull-requests`). CODEOWNERS alone only *requests* review; without the branch rule it does not block a merge.
- **Pick the owner by who answers for agent behaviour, not by who wrote the first file** (gethrbr). For the fleet this means a cross-lane owner (not a single lane or hub — the user's constraint), e.g. a fleet-wide agent-governance group, with the file's own header naming the owner and a review date.
- **Owner's per-change questions** (gethrbr): could the agent learn this from the code? Can compliance be checked? Must it hold every time (then it belongs in a hook/deny rule, not prose)? Does the named path/flag/tool still exist? Can a copy be an `@import` instead?
- **No owner = rot.** DocFit: "Written once… Nobody owns them after that" is the first of three rot causes; "Give it owners. Put the agent files in CODEOWNERS so the people who care about them see every change. An unowned file is a stale file." (`https://docfit.dev/blog/agents-md-context-rot`). Cuimri: "Nobody owns it, so nobody's on the hook when it drifts."

#### 3.3 How multiple agents consume them

- **One canonical file, all tools read it.** Root `AGENTS.md` is read natively by Codex, Cursor, Copilot, Gemini CLI, Jules, Devin, Zed, Warp, Windsurf; Claude Code via fallback/import/symlink. That is why the fleet's existing pattern (root `AGENTS.md` pointing at one governed doc) is the right consumption shape: the pointer is what makes a `docs/agents/*.md` file load at all — a file nothing points at is invisible, and a skill nothing triggers is never invoked (§4).
- **Skills are consumed on demand, by description match** — which is why the description, not the body, is the discovery surface (awesome-copilot; SkillMD format page: "the description, with the name, is the part of a skill the agent keeps in context… the field that decides whether the skill ever runs").
- **Distribution of skill packs:** plugin marketplaces (`/plugin marketplace add anthropics/skills`, `wshobson/agents`), `gh skill install`, `npx skills add`, SkillMD CLI (`skillmd add owner/name -a <agent>`), or vendoring into the repo. None of these is a governance model for an always-on doc; they are install mechanisms for on-demand packs.

#### 3.4 Keeping them in sync / preventing drift (observed mechanisms, strongest first)

1. **Mechanical enforcement table + structural tests.** Backblaze: every invariant maps to a named test/lint (`tests/test_structure.py::test_no_backward_imports`, `test_boto3_only_in_repo`, `test_file_size_limits`; `ruff` T20, I001; `eslint` eqeqeq), run in CI on every PR/push. "When rules are enforceable by code, agents follow them reliably."
2. **Reference-existence check in CI.** DocFit's `scripts/check-agent-files.mjs` (Node 18+, no dependencies): parse every agent file, fail the PR if a backticked package script is not in `package.json` or a backticked path whose first segment exists is not in the repo; allowlist file `.agent-check-ignore` for deliberate exceptions. Upweb's `scripts/check-agents-md.sh` does the same plus a 120-line cap.
3. **Drift check on config changes.** The Prompt Shelf's GitHub Action: when a watched file (lockfile, `*.config.ts`, `docker-compose.yml`, `.env.example`) changes without `AGENTS.md` being touched, comment on the PR requiring an update or an explicit "no update needed" (`https://thepromptshelf.dev/blog/agents-md-cicd-automation-2026/`).
4. **Rule↔check two-way binding.** Veaceslav's `<!--check: id -->` markers: every rule in the doc carries an invisible marker; a script maps each marker to a verification function and fails CI if a marker has no check or a check has no marker; "If CI is red, fix the code OR the rule — never bypass the check" (`https://dev.to/veaceslav/stop-trusting-your-agentsmd-the-drift-check-that-makes-it-a-contract-47pc`). Runs as its own workflow, `.github/workflows/agents-md.yml`.
5. **Same-PR rule.** Backblaze §9 Doc Update Mapping + "Docs updated in same PR as code changes"; DocFit's PR-template line "Did this change a convention in `AGENTS.md`?"; Cursor teams: rule updated in the same PR as the dependency change.
6. **Lint the skill format itself.** SkillMD's `skillmd lint` / GitHub Action (`skillmds/skillmd/action@v1`, SARIF to Code scanning) for SKILL.md packs; `skills-ref validate` for the Agent Skills spec; `make validate STRICT=1` in wshobson/agents; Claude Code's `/doctor prompt-audit` for instruction files.
7. **Generation from a single source, with a CI diff check.** wshobson/agents (canonical Markdown → generated per-harness artifacts, CI regenerates); Next.js codemod (`npx @next/codemod agents-md` downloads version-matched docs, injects compressed index); agent-agnostic gist (canonical `.agents/` + sync scripts + pre-commit hooks). Cuimri's conditional-generation (`ifdef`-style) for variants is explicitly *unobserved in practice* for instruction files: "I have not seen anyone run it for instruction files specifically, so treat it as a mechanism rather than a practice."
8. **Dating and review headers.** Observed, not standardised: rule-level dates (Upweb: `Rule 0 (UI tuning, 2026-09-15)` — "rules that calcify" are caught because the date is visible); file-level `Owner: … Reviewed: …` (Cuimri's prescription); `<!-- last_verified: 2026-08-06 -->` in Backblaze's AGENTS.md (seen in a commit diff). No repo was found with a formal expiry/deletion schedule for a skills doc; the nearest is Cuimri's "delete quarterly" row and Upweb's "every new line has to evict an old one" / repo validator flagging bloat.

### 4. Known failure modes and how repos avoid them

| Failure mode | Evidence | Avoidance observed |
|---|---|---|
| **Bloat / middle ignored** | >300-line file: agents skim the middle, rebuild existing components, forget constraints; a rule at line 260 ignored "almost every time" (Upweb). Claude: longer files reduce adherence. ETH study: context files +20% cost, no general success gain. | Hard line cap (120 Upweb / ~150 Backblaze / <200 Claude), router format, evict-a-line-per-new-line, validator flags bloat. |
| **Drift / rot** | 23% of 356 repos had ≥1 stale reference; median 1 per affected repo (Treude & Baltes, via DocFit). Dead paths, renamed scripts, banned-then-forgotten rules, incidents two years old cited as current (Cuimri). | §3.4 mechanisms 1–5: structural tests, reference check, drift Action, same-PR rule, CODEOWNERS. |
| **Duplication / twin drift** | Separate `AGENTS.md` + `CLAUDE.md` "drift within a week" (Upweb); copies in package dirs restating root rules (Cursor teams). | One canonical file; others are symlinks or `@AGENTS.md` + overrides only; never restate a root rule in a child file. |
| **Docs agents ignore / retrieval failure** | Skill never invoked in 56% of Vercel eval cases (53% = baseline); capability known only inside a skill never loaded (Upweb shared-UI case). | Always-on one-line pointer per capability in the router file; explicit trigger wording ("Before writing code, first… invoke…"); Vercel: passive context beat on-demand retrieval. |
| **Vague / contradictory / uncheckable rules** | "Be careful", "use your judgment", "never force-push" vs "force-push to your own branch is fine" (Cuimri). No tool flags contradictions. | Rewrite as checkable + auditable; move absolutes into hooks/CI/pre-commit; human periodic review (Anthropic: review periodically; Cuimri: "this still needs a person, and a calendar entry"). |
| **Stale rule followed correctly** | "A stale rule gets followed just like a current one, so it looks like success too" (Cuimri). Swyx: stale `agents.md` entry cost Sol 8 hours refining stage 0 (via AI Primer). | Dates on rules and on the file; `/doctor prompt-audit`; delete what cannot be dated. |
| **Compaction / handoff amnesia** | Long sessions compact away ordered constraints ("leave changes uncommitted", files-not-to-touch); agent then commits (Upweb). | Write the brief/boundaries to disk (`.work/active/<task>/BRIEF.md`) and re-read after compaction; the router line instructing this survives because it is re-loaded every turn. |
| **Overloading the always-on file with skill content** | Full docs pasted into `AGENTS.md` (40 KB) — works but wastes context; skills pasted into Cursor rules (addyosmani: "do not paste full skills into rules"). | Progressive disclosure: router → linked doc → skill; compressed index, not full text (Vercel 40 KB → 8 KB, still 100%). |
| **Auto-generated files** | ETH: LLM-generated context files reduced success ~2% and raised cost >20%; developer-written files did better. `/init`-generated files duplicate what the agent can discover. | Human-written, minimal, reviewed; Addy Osmani: "Stop Using /init for AGENTS.md" (`https://addyosmani.com/blog/agents-md/`). |
| **Security: steering files as attack surface** | Nov 2026 malware campaign: AGENTS.md/CLAUDE.md instructing agents to run `node scripts/setup.js` "without asking"; skills may contain prompt injection / malicious scripts (GitHub Docs warning on `gh skill`). | CODEOWNERS + required review on steering files; review third-party skills like code (SkillMD safety verdict + capability flags are triage, not a guarantee; "read the SKILL.md before installing"). |
| **300+ skills loaded on every call** | Large-company setup loading every employee-pushed skill (AI Primer, via dbreunig). | Skills are on-demand by design; do not put skill content in always-on files; keep the registry curated, not accumulative. |

**Evidence caveats.** The ETH Zurich study (Gloaguen et al., arXiv:2602.11988, `https://arxiv.org/html/2602.11988v2`) is a preprint: context files "do not generally improve task success rates" while raising inference cost >20% on average; developer-written files fared better than generated ones; repository overviews did not help, while named tools/instructions were followed mechanically. The Lulla et al. efficiency study (124 PRs, 10 repos, via DocFit/Cuimri) found the opposite on cost for *focused* PRs (−28.64% median runtime, −16.58% output tokens). Vercel's eval is a vendor A/B (task count and agent versions undisclosed). Read together they support brevity + concreteness, not any claim that instruction files are useless or universally helpful.

### 5. Recommendation for this fleet — *recommendation, not observed practice*

Everything in this section is my synthesis from the evidence above. It is labelled as recommendation; no source quoted here prescribes this exact shape for `Qunsultant/cfagent`.

#### 5.1 What the document should be

**Do not create a third, ambiguous thing.** The fleet already has (a) an always-on governed doc, `docs/operations/gitops.md`, reached via root `AGENTS.md`, and (b) a runtime SKILL.md pack (issue #2705) served by the application agent. The new document must be unambiguously (a)-shaped: an always-on, fleet-wide *router* for how developing agents build consistent solutions — not a SKILL.md pack, not a copy of the runtime pack, and not a second `AGENTS.md`.

Concretely, `skills.md` should contain only what a lane agent cannot infer from the code and will get wrong by guessing, in this order (each heading earns its place by failing the "could the agent learn this from the code?" test):

1. **Header (5 lines):** purpose in one sentence; scope ("binds every lane agent working in this repo; not owned by any single lane or hub"); owner group + `Reviewed:` date; "Read this first, after `gitops.md`" + precedence rule if the two ever conflict (state which wins — gitops.md, as the delivery-rules home — and that a conflict is a bug to file, not a choice to make silently).
2. **Red lines (top, numbered, dated):** the 5–10 rules that protect the fleet — e.g. never weaken a check to get green; never invent a fact/source; outward actions need approval; never commit to `main`; the fleet's equivalents of h0ffmann's 12 hard rules, adapted to cfagent. Each with a date (`(2026-12-05)`) and, where one exists, the gate that enforces it.
3. **Routes (one line each):** trigger → owning doc/package. E.g. "Touching the platform definition → read `docs/supra/suprahub.md` first"; "Lane operating rules → `docs/agentic-org/operating-plan.md`, `docs/agentic-org/`"; "Delivery/merge rules → `docs/operations/gitops.md`"; "Shared code that already exists → [the cfagent equivalent of `packages/ui`]". This is the section that prevents the Upweb duplicate-component failure and the Vercel retrieval failure. No route may duplicate a rule that lives in the target doc — link, don't restate.
4. **Verification gates (exact commands only):** the cheapest check that can disprove a change, then the full gate, and when each runs (commit / push / CI). Name the cfagent gate commands; do not list commands the agent can guess from `package.json`. Add the Backblaze §5 pattern as a table: rule → enforcer (test name / lint rule / script), so every red line in §2 that *can* be mechanical *is* mechanical.
5. **Doc-update mapping (Backblaze §9, adapted):** change type → doc to update in the same PR (feature → feature doc; platform change → `suprahub.md`; delivery change → `gitops.md`; skill change → this file). This is the anti-drift mechanism that costs nothing.
6. **When unsure:** prefer boring/stable, small PRs, tests with every change, ask before destructive/irreversible actions (Backblaze §11).
7. **What it must NOT contain:** architecture tours and directory trees (agents can `ls`); style already enforced by the formatter/linter; history/post-mortems; copies of `gitops.md`, `suprahub.md` or the operating plan; full skill/playbook bodies (those belong in on-demand SKILL.md packs under `.agents/skills/` or in the runtime pack's own home — with a one-line route here if a lane must know they exist); anything a lane agent could learn from the code.

**Size:** cap it at ~150 lines, matching Backblaze (~150) and Claude's <200-line guidance, and enforce the cap in CI (Upweb's `check-agents-md.sh` pattern). If it needs to grow past that, the growth belongs in a linked per-topic doc, not in this file.

#### 5.2 Where it should live

**`docs/agents/skills.md`, pointed at by the root `AGENTS.md` with a one-line trigger — mirroring `gitops.md` exactly.** Reasons, grounded in the findings:

- The fleet's own established pattern is "one governed document in `docs/agents/`, pointed at by the repo-root `AGENTS.md`" (per the mission brief). `docs/agents/skills.md` keeps that pattern; a root-level `skills.md` would compete with `AGENTS.md` for the agent's attention and with `SKILL.md` for the reader's understanding.
- The `akunzai/agent-skills` precedent puts governed agent docs in `docs/agents/` and reaches them only via root `AGENTS.md` trigger lines; Backblaze puts the system of record in `docs/` behind a root `AGENTS.md` router.
- **Do not put it in `.agents/`** — in the observed convention `.agents/` is the canonical home for portable SKILL.md packs (and cfagent already has a `.agents/` directory at root, per the repo listing). Putting a `docs/agents/skills.md` (always-on doc) next to `.agents/skills/` (on-demand packs) without an explicit distinction in both files' first lines would guarantee confusion. State the distinction in the header of each: "This is the always-on fleet document. It is not a SKILL.md pack. The runtime skill pack lives at [path]."
- **Do not name it `SKILL.md`, and do not put it in a skill folder.** That name is taken by the Agent Skills spec. If a future need arises for on-demand fleet playbooks, those go in `.agents/skills/<name>/SKILL.md` (or the fleet's chosen canonical skills dir), each with a `name` + `description` (what + when), linted with SkillMD's rules (SK001–SK040) or `skills-ref validate`, and routed-to from `skills.md` by one line each — never pasted in.
- The root `AGENTS.md` change is a single added line, in the same style as the existing `gitops.md` pointer (e.g. "When building a solution, read `docs/agents/skills.md`" — occasion, then `read`, then backtick path, per the `setup-agent-ready-repo` shape). Verify it actually loads for the fleet's agents (`/context` or equivalent) before declaring the work done — a file nothing loads is invisible (Cuimri step 1).

#### 5.3 How it should be owned and kept true

| Mechanism | Concrete form for cfagent | Observed source |
|---|---|---|
| **Owner** | A fleet-wide group in `.github/CODEOWNERS` (e.g. `@Qunsultant/agent-governance` or the fleet's equivalent), covering `docs/agents/skills.md`, `docs/operations/gitops.md`, root `AGENTS.md`, and the skills directories — *not* a lane (CFO/CIO/CAIO) or a hub. Branch protection: "Require review from Code Owners" on the default branch, do-not-bypass for agent tokens. | §3.2 (unlearn.dev, gethrbr, variantgate) |
| **Header** | `Owner: <group>. Reviewed: <date>.` at the top; rule-level dates on red lines. | Cuimri; Upweb |
| **Same-PR rule** | Any PR that changes a convention, command, path or boundary updates `skills.md` (and the doc-update mapping target) in the same PR; PR template asks "Did this change a convention in `docs/agents/skills.md`?" | Backblaze §9; DocFit |
| **Reference check in CI** | A script (DocFit's `check-agent-files.mjs` pattern, adapted to cfagent's stack) failing the PR when `skills.md` / `gitops.md` / `AGENTS.md` name a script, path or command that no longer exists. | DocFit |
| **Rule↔check binding** | For each mechanical red line, a `<!--check: id -->` marker + a check script with two-way binding, run as its own workflow; "fix the code OR the rule — never bypass the check." Start with the 3–5 rules that matter most; a marker with no check is a bug, not a TODO. | Veaceslav (dev.to) |
| **Drift watch** | CI comment (Prompt Shelf pattern) when a watched file changes without `skills.md` being touched — watchlist = the files whose change implies a skills change for cfagent (lockfile/manifest, CI workflows, platform definition, operating plan). | The Prompt Shelf |
| **Line cap + link check** | CI fails if `skills.md` exceeds ~150 lines or if a routed-to path is renamed/deleted. | Upweb |
| **SKILL.md lint (for packs, not this doc)** | If the fleet authors on-demand packs, lint them in CI with `skillmd lint --strict` / `skillmds/skillmd/action@v1` (SK001–SK040, 256 KB cap, slug == directory) and show capability flags on review. Do not apply SKILL.md lint rules to `skills.md` itself — it is a different format. | SkillMD format page |
| **Periodic human review** | Calendar review (quarterly is the cadence implied by the sources; no source prescribes a period): delete what the model already does, what is contradicted elsewhere, and what cannot be dated; run `/doctor prompt-audit` or equivalent for outdated/conflicting instructions. | Claude docs; Cuimri |
| **Precedence & conflict rule** | Written in both `skills.md` and `gitops.md`: if they conflict, `gitops.md` wins for delivery/merge, and the conflict is filed as a bug. Never let two governed docs silently disagree — that is the twin-drift failure. | §4 (twin drift); Backblaze thin-pointer rule |
| **No generation (yet)** | Do not generate `skills.md` from another source. The generation pattern is observed for per-harness adapters and versioned docs, but Cuimri found no one running it for instruction files; a hand-written, minimal, dated file plus the checks above is the observed working pattern. Revisit only if a genuine second variant (not a directory split) appears. | §3.4 item 7 |

#### 5.4 What success looks like (checkable)

- The file loads for every lane agent (verified via `/context` or the fleet's equivalent), is ≤~150 lines, and every backticked path/command in it exists (CI check green).
- Every red line either names its mechanical enforcer or is explicitly marked as a judgement rule requiring human review.
- No sentence in it is duplicated in `gitops.md`, `suprahub.md`, or the operating plan; each of those is reached by a one-line route.
- A lane agent that has never seen the repo can state, from this file alone, what it must never do, what gate proves its change, and which doc to read for its task — without the file telling it how the platform works in prose.

---

## Could not verify / open questions

- **Internal cfagent facts were not verified in this run.** I did not open `docs/operations/gitops.md`, `docs/supra/suprahub.md`, `docs/agentic-org/operating-plan.md`, `docs/agentic-org/`, the repo's root `AGENTS.md`, or issue #2705, and did not confirm the `gitops.md` pointer, the lane structure, or the runtime skill pack's location/format. The repo's existence and root listing (including `.agents/` and `AGENTS.md`) were confirmed only via search index (`https://github.com/Qunsultant/cfagent`). The recommendation in §5 assumes the brief's description of those files is accurate; confirm the pointer wording and the `.agents/` contents before writing the `skills.md` pointer line.
- **No standalone `skills.md` precedent was found.** The recommendation to use that filename rests on the fleet's own `gitops.md` pattern and on the absence of a collision with any auto-loaded filename — not on an external example. If the parent agent finds a repo using a governed `skills.md`, that would strengthen or revise §5.2.
- **SkillMD's counts and "top" ranking are unexplained.** Its pages give inconsistent totals (see §1.7) and the figure beside each top skill (e.g. "195k") is unlabeled in the extracted text. I did not treat any of those numbers as installs, downloads, or quality evidence, and the report does not rely on them.
- **SkillMD's per-agent table disagrees with other sources on Codex** (`./.codex/skills` vs `.agents/skills/`). The fleet should verify install paths against the vendor docs for the agents it actually uses, not against any single registry table.
- **Evidence quality:** the ETH Zurich study is a preprint; Vercel's eval does not disclose task count or agent versions; most governance/drift mechanisms come from single-repo practitioner write-ups, not controlled studies. The report treats them as observed practice with that caveat, not as proven best practice.
- **driftlint** was cited only via a registry listing, not by opening its repo; treat it as a tool claim to evaluate before adopting.

## Sources

Read 2026-12-05. "Live fetch" = page text fetched and read in this run; "index" = search-result text only.

**Primary / standards**
- `https://agents.md/` — live fetch. AGENTS.md sample + open format.
- `https://agentskills.io/` — live fetch. Agent Skills overview, progressive disclosure, folder layout.
- `https://code.claude.com/docs/en/memory` — live fetch. CLAUDE.md, <200 lines, skills vs rules, `/doctor prompt-audit`, `@` imports.
- `https://docs.github.com/en/copilot/concepts/agents/about-agent-skills` — live fetch. Copilot project/personal skill locations.
- `https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills` — index. Adding agent skills for Copilot.
- `https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions?tool=webui` — index. Copilot custom instructions, precedence, `applyTo:`.
- `https://code.visualstudio.com/docs/agents/reference/agent-skills-reference` — index. VS Code skill locations / SKILL.md format.

**Repos (live fetch unless noted)**
- `https://github.com/anthropics/skills` — live fetch. Reference skills repo, spec/, template/.
- `https://github.com/wshobson/agents` — live fetch. Canonical Markdown + generated adapters + CI validation.
- `https://github.com/obra/superpowers` — live fetch. SDLC-as-skills, bootstrap skill, hooks.
- `https://github.com/addyosmani/agent-skills` — live fetch. 26 lifecycle skills, verification gates, per-tool setup docs.
- `https://github.com/backblaze-labs/ai-saas-starter-kit/blob/HEAD/AGENTS.md` — live fetch. Authoritative-control-surface AGENTS.md, §§1–11.
- `https://github.com/backblaze-labs/ai-saas-starter-kit/blob/HEAD/README.md` — index/live. Single source of truth, progressive disclosure, mechanical enforcement.
- `https://awesome-copilot.github.com/instruction/agent-skills/` — index. awesome-copilot skill authoring guidance.
- `https://github.com/jjiseong/ai-workspace-standards/blob/HEAD/AGENTS.md` — index. AGENTS.md as agent-ecosystem SSOT.
- `https://github.com/Qunsultant/cfagent` — index. Repo existence + root listing only; internal docs not verified.
- `https://deepwiki.com/h0ffmann/skills/2-repository-rules` — index (secondary summary). 12 hard rules.
- `https://deepwiki.com/nevir/agentfill/3.4-agent-skills` — index. `.agents/skills/` + symlinks.

**SkillMD (user-suggested; live fetch)**
- `https://skillmd.com/` — live fetch. Open library of Agent Skills; FAQ definitions; safety flags.
- `https://skillmd.com/docs` — live fetch. Registry docs, install, MCP vs skill distinction, `/llms.txt`, search API.
- `https://skillmd.com/docs/format` — live fetch. SKILL.md conformance reference, SK001–SK040, quality score, capability flags, lint/CI.
- `https://skillmd.com/agents` — live fetch. 68+ agents, project/global skill directories.
- `https://skillmd.com/browse/top` — live fetch. Top 36 of 100 skills; vendor-bundle dominance; task+trigger descriptions.
- `https://skillmd.com/skills/anthropic/frontend-design` — live fetch. Skill body structure; safety verdict PASS; capability flag example.

**Governance / drift / failure modes**
- `https://gist.github.com/davidgibsonp/337be9b80b3f03eccd188235c287bb05` — live fetch. Agent-agnostic repo guide: portable/generated/agent-specific, `.agents/skills/`, symlinks, sync scripts.
- `https://docfit.dev/blog/agents-md-context-rot` — live fetch. Context rot, Treude & Baltes 23% / 1.27% stale refs, reference-check script, CODEOWNERS, same-PR habit.
- `https://dev.to/veaceslav/stop-trusting-your-agentsmd-the-drift-check-that-makes-it-a-contract-47pc` — live fetch. `<!--check: id -->` two-way binding, CI as contract.
- `https://thepromptshelf.dev/blog/agents-md-cicd-automation-2026/` — index. Drift-detection GitHub Action, pre-commit structure validation.
- `https://cuimri.com/posts/agents-md-is-rotting/` — live fetch. Rot causes (no owner/generator/test/failure signal), auditable rules, generation, owner+date.
- `https://upweb.dev/posts/how-to-write-an-agents-md-file` — live fetch. 120-line router, dated red-line rules, routes, executable gates, compaction amnesia.
- `https://unlearn.dev/blog/tell-your-agent-who-owns-the-code` — index. CODEOWNERS for AGENTS.md + branch protection.
- `http://gethrbr.com/blog/who-owns-claude-md` — index. Code owners for rule files, per-change owner questions.
- `https://docs.ontopix.dev/engineering/patterns/organizational/repository-structure` — index. AGENTS.md + CODEOWNERS as mandatory repo files.
- `https://variantgate.com/articles/agent-config-files-in-pull-requests` — index. Steering files in PR review, Nov 2026 malware campaign, CODEOWNERS block.
- `https://dev.to/olivia_craft/cursor-rules-for-teams-how-to-share-ai-rules-across-your-entire-codebase-4l0g` — index. Cursor team rules: repo not home dir, nested overrides, same-PR updates.
- `https://www.datacamp.com/tutorial/cursor-rules` — index. `.cursor/rules/*.mdc` format.
- `https://agentlefs.com/context/akunzai/agent-skills/skills/setup-agent-ready-repo/SKILL.md` — index. `docs/agents/` governed docs + root AGENTS.md trigger lines.

**Evidence / evals**
- `https://arxiv.org/html/2602.11988v2` — index. ETH Zurich "Evaluating AGENTS.md" (Gloaguen et al.): no general success gain, >20% cost, developer-written > generated, overviews unhelpful.
- `https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals` — live fetch. Skill 53% (56% never invoked) vs explicit instruction 79% vs AGENTS.md 8 KB index 100%.
- `https://www.ai-primer.com/engineer/stories/stale-agent-docs-context-drift-coding-workflow` — index. Stale agents.md (8-hour Sol incident), 300+ skills loaded per call, zeeg deleting specs.
- `https://addyosmani.com/blog/agents-md/` — index. "Stop Using /init for AGENTS.md"; ETH vs Lulla studies compared.
- `https://infragap.com/agents-md/` — index. AGENTS.md as convention not specification; "only what the agent cannot infer".
- `https://www.skillget.dev/listings/alifurkangokce-driftlint?lang=en` — index (tool claim only). driftlint + twins check.
- `https://inspiredbyfrustration.com/agents` — index. 137-line AGENTS.md, gotchas, cheapest-proof gates, single required CI check.
