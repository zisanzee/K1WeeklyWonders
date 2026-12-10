# Which agent harness to run this repo on (DeepSeek Flash)

Decision record, written 2026-12-10. Re-verify the two external facts marked
**[verify]** before you rely on them for anything long-lived; everything else here
was read from the vendors' own documentation.

---

## TL;DR

| | Choice |
|---|---|
| **Primary** | **Kilo Code** — CLI + VS Code, model-provider = `Anthropic Messages` pointed at `https://api.deepseek.com/anthropic` |
| **Secondary** | **Claude Code** — DeepSeek publishes a first-party integration for it; best raw experience, no Roo-style modes |
| **Do not** | Stay on **Roo Code**. It was archived on **2026-05-15**. The `.roo/` layout in this repo is now read by a dead tool. |
| **Portable config location** | `AGENTS.md` (rules) + `.claude/skills/` (skills). Both are read by Kilo, Claude Code, Codex, Cursor, OpenCode and Cline. |

Why not "just use the DeepSeek official harness": it is a developer preview that
explicitly does not promise session-format compatibility between upgrades, and it
shipped a documented `reasoning_content` bug that killed every tool-heavy session
mid-task. For a repo whose rules say "done means lint + build pass", a preview
runtime is the wrong place to put the gate.

---

## The one thing that actually decides this: `reasoning_content`

DeepSeek Flash has **thinking mode on by default**, and its contract is:

- request carries `tools` → **every** prior turn's `reasoning_content` must be sent
  back, or the API returns `400 The reasoning_content in the thinking mode must be
  passed back to the API`. It is not retryable; one bad turn poisons the session.
- request has no `tools` → `reasoning_content` is ignored.

An agent sends `tools` on **every** request. So the whole question becomes: *does the
harness echo `reasoning_content` when it replays history?* This has broken OpenAI-
compatible adapter layers in OpenCode, Cline, n8n, LangChain, qwen-code and the
DeepSeek harness itself. The model does not emit reasoning on every turn, so it
fails ~10 tool calls in, intermittently — the worst possible failure mode.

The **Anthropic-format route** (`https://api.deepseek.com/anthropic`) is where
DeepSeek has done server-side compatibility work: their docs call out "certain
main-agent requests from Claude Code or OpenCode in thinking mode" being handled
specially. That is the route to be on. Prefer it over the OpenAI-compatible route
even though the latter is the default everyone reaches for.

Fallbacks, in order:

1. Anthropic route (recommended).
2. OpenAI-compatible route + per-model `interleaved: { field: "reasoning_content" }`
   (OpenCode/Kilo/AI-SDK shape) so the adapter replays the field.
3. `thinking: { type: "disabled" }` for tool-heavy loops. Costs you the deep
   reasoning, keeps the loop alive. Never flip this mid-session — a session captures
   its thinking mode at creation, and toggling it after reasoning history exists
   produces the mirror-image 400.

---

## Model facts (from `api-docs.deepseek.com/quick_start/pricing`)

| | Value |
|---|---|
| Model id | `deepseek-flash` (serves DeepSeek-V4.1-Flash-1017) |
| Legacy ids | `deepseek-chat` / `deepseek-reasoner` / `deepseek-v4-flash` still accepted, but retired — do not configure them |
| Context | 1,000,000 tokens |
| Max output | 384,000 tokens |
| Tools / JSON / vision | yes / yes / yes |
| Thinking | on by default, effort `high` |

**Set `limit.context: 1000000` and `limit.output: 384000` in the harness config.**
A custom provider has no entry in the harness's built-in model catalogue, so if you
omit `limit` it resolves to **0**, compaction never triggers, and long sessions die
with a context-length error an hour in. This looks like a flaky provider and is not.

### Off-peak pricing — you are in Asia/Dhaka (UTC+6)

Peak is `01:00–04:00` and `06:00–10:00` **UTC**, Mon–Fri. Off-peak is half price.

| Dhaka local time | Price |
|---|---|
| 07:00 – 10:00 | peak |
| 12:00 – 16:00 | peak |
| 16:00 – 07:00, 10:00 – 12:00 | **off-peak (½)** |

Flash off-peak: `$0.15`/M input (cache miss), `$0.003`/M cache hit, `$0.60`/M output.
A 40-turn feature task on this repo lands around **$0.15**. Cost is not the
constraint — the constraint is wrong turns on a 30-line Zod-free JS codebase.

Because the input is dominated by re-reads, **keep the system prompt and rule files
byte-stable across turns**. Any edit to `AGENTS.md` / rules mid-session invalidates
the cache prefix and multiplies your input bill.

---

## Option A — Kilo Code (recommended: it *is* the Roo workflow)

Kilo is the maintained successor to Roo Code and ships a Roo migration path that
maps this repo's layout directly:

| This repo | Kilo |
|---|---|
| `.roorules` | `AGENTS.md` |
| `.roo/rules/*.md` | `.kilo/rules/*.md` |
| `.roomodes` | `.kilocodemodes` (modes → custom **agents**) |
| `.roo/mcp.json` | `.kilocode/mcp.json` |
| `.roo/skills/*/SKILL.md` | `.claude/skills/*/SKILL.md` (Kilo discovers this root) |

Kilo keeps the things that make this repo's workflow work: **modes** (code / architect /
ask / debug / orchestrator), **subagents**, **skills**, **MCP**, and always-loaded
rule files. That is the "agentic workflow as I do here" — Claude Code has no modes,
which is the one real downgrade.

### Install

```
npm install -g @kilocode/cli
kilo --version
```

### Global config — `~/.config/kilo/kilo.jsonc`

```jsonc
{
  "$schema": "https://app.kilo.ai/config.json",
  "model": "deepseek/deepseek-flash",
  "provider": {
    "deepseek": {
      "env": ["DEEPSEEK_API_KEY"],
      "npm": "@ai-sdk/anthropic",
      "options": {
        "baseURL": "https://api.deepseek.com/anthropic",
        "timeout": 600000
      },
      "models": {
        "deepseek-flash": {
          "name": "DeepSeek Flash (V4.1-1017)",
          "limit": { "context": 1000000, "output": 384000 },
          "tool_call": true
        }
      }
    }
  }
}
```

Put the key in the environment, never in the file:

```
setx DEEPSEEK_API_KEY "sk-..."
```

then **open a new terminal** (`setx` does not affect the current one).

Two traps, both documented by Kilo's own users:

- `{env:VAR}` resolves from the **global** config. The same block in a project-level
  `kilo.json` silently fails to authenticate.
- `baseURL` for `Anthropic Messages` is the **bare host path with no `/v1`** — the
  Anthropic SDK appends `/v1/messages`. `https://api.deepseek.com/anthropic/v1`
  produces `/v1/v1/messages` → 404.

If you would rather use the OpenAI-compatible route, swap `npm` for
`@ai-sdk/openai-compatible` and `baseURL` for `https://api.deepseek.com/v1`, then add
`"interleaved": { "field": "reasoning_content" }` to the model entry. Do not skip
that line — it is the whole `400` bug.

### Project files to move (one source of truth — **move**, do not copy)

```cmd
git mv .roo\rules .kilo\rules
git mv .roo\skills .claude\skills
```

Then delete the stale `.roorules` (433 lines that already drifted from
`.roo/rules/*` — two copies of the same rules is exactly the drift the rules file
warns about) once you have confirmed `AGENTS.md` covers what you actually use.

Verify with the CLI's own inspectors before you trust it:

```
kilo config check     :: exit 1 + filename if a project config is refused
kilo debug config     :: the resolved mcp + agent entries
kilo debug skill      :: every skill and where it was found
kilo agent list       :: modes/agents Kilo actually sees
kilo models           :: confirms the provider + model loaded
```

### MCP

`.roo/mcp.json` is `anysearch` over streamable HTTP with `batch_search`/`search`
pre-approved. Kilo's MCP keys are the OpenCode shape. Move it to
`.kilo/kilo.jsonc`:

```jsonc
{
  "mcp": {
    "anysearch": {
      "type": "remote",
      "url": "https://api.anysearch.com/mcp",
      "enabled": true
    }
  }
}
```

Note Kilo **refuses** a project config containing `{env:VAR}` ("environment
references are not allowed in project config"). Keep every key reference in the
global config.

---

## Option B — Claude Code (best raw DeepSeek experience)

DeepSeek publishes a first-party Claude Code integration, and Claude Code is the
harness DeepSeek's Anthropic-compat layer is explicitly tuned for. No modes, but
skills + subagents + plan mode + MCP, and the most mature permission model.

```
npm install -g @anthropic-ai/claude-code
```

`~/.claude/settings.json`:

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "https://api.deepseek.com/anthropic",
    "ANTHROPIC_AUTH_TOKEN": "sk-...",
    "ANTHROPIC_MODEL": "deepseek-flash[1m]",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "deepseek-flash[1m]",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "deepseek-flash[1m]",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "deepseek-flash",
    "CLAUDE_CODE_SUBAGENT_MODEL": "deepseek-flash",
    "CLAUDE_CODE_EFFORT_LEVEL": "max",
    "CLAUDE_CODE_AUTO_COMPACT_WINDOW": "786432",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
    "API_TIMEOUT_MS": "600000"
  }
}
```

- Use `ANTHROPIC_AUTH_TOKEN` and leave `ANTHROPIC_API_KEY` **unset** — setting both
  triggers Claude Code's API-key conflict prompt.
- `[1m]` is the 1M-context suffix. Without it you get the default window and
  `AUTO_COMPACT_WINDOW` cannot help you.
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` suppresses the `/v1/models` preflight
  that DeepSeek answers with a 404 (harmless noise: Claude Code continues as long as
  `/v1/messages` succeeds).
- Do **not** map anything to `claude-opus*` — DeepSeek forwards that prefix to
  `deepseek-v4-pro` and bills you at Pro rates.
- Skills work unchanged from `.claude/skills/`. For rules, add a 2-line `CLAUDE.md`
  containing `@AGENTS.md` so there is still only one copy of the rules.

Verify end-to-end, don't trust the config screen:

```
curl https://api.deepseek.com/chat/completions ^
  -H "Authorization: Bearer %DEEPSEEK_API_KEY%" ^
  -H "Content-Type: application/json" ^
  -d "{\"model\":\"deepseek-flash\",\"messages\":[{\"role\":\"user\",\"content\":\"reply with: ok\"}]}"
```

then ask the agent to read one file and summarise it — that exercises a tool call,
which is the part that breaks.

---

## Why the other options lost

| Harness | Verdict |
|---|---|
| **Roo Code** | Archived 2026-05-15, repo archived, Cloud/Router shut down. Everything under `.roo/` is legacy. |
| **DeepSeek Harness (`dsh`)** | "Everything is a plugin" is a good bet and it is DeepSeek's own — but it is a **developer preview** that does not promise session compatibility across upgrades, and it shipped the `reasoning_content` tool-call 400. Revisit once it is stable; its plugin architecture is genuinely the most interesting design here. |
| **OpenCode** | Model-agnostic, client/server, 75+ providers, huge — but hit the same `reasoning_content` bug (issue #24104) and had a Console breach affecting ~1.4% of users with reported unauthorised provider charges. Workable with `interleaved`, not the default pick for a repo with a credential in `localStorage`. |
| **Crush** | Best TUI in the category, but its polish is ahead of its battle-testing, and the FSL licence converts to MIT only after two years. |
| **Cline** | Solid and well-supported, but it is the extension-shaped workflow, not the mode-based one this repo is built around. |
| **Codex CLI** | Best sandbox posture of any of them, but OpenAI-first and DeepSeek goes through a third-party `model_providers` block. No reason to migrate *to* that. |
| **Aider** | Repo quiet since May 2026. |
| **Gemini CLI / Qwen Code** | Free tiers are attractive; wrong model family for the task. |

---

## Verification status — what I did *not* do

I researched this and wrote the configs; **I installed and ran nothing**. No harness
was installed, no `DEEPSEEK_API_KEY` was used, no live request was made. Everything
in the tables above comes from vendor docs read today, so:

- **[verify]** Kilo `Anthropic Messages` provider against DeepSeek's endpoint — the
  `/anthropic` + `@ai-sdk/anthropic` pairing is assembled from two docs, not from a
  tested combination. If it 404s, drop to the `openai-compatible` variant with
  `interleaved`.
- **[verify]** that Kilo's runtime reads `.kilo/rules/*.md` as *always-loaded* (its
  docs say it does; confirm with `kilo debug config`).
- The **first real test is a 15-tool-call task**, not a one-line prompt. The
  `reasoning_content` failure does not appear until ~10 turns in. If a session dies
  with `400 ... must be passed back`, the adapter is dropping the field — switch to
  the Anthropic route or disable thinking; do not retry in the same session.

## What to do first, in order

1. Install Kilo, put `DEEPSEEK_API_KEY` in the environment, write the global
   `kilo.jsonc`, run `kilo models`. Nothing else matters until the model resolves.
2. `git mv .roo\rules .kilo\rules` and `git mv .roo\skills .claude\skills`.
3. Run `npm run lint` from inside the agent (not by hand) as the smoke test — it
   proves file read + shell exec + diff review all work before a real change.
4. Give it a genuinely small scoped task from the repo (e.g. move one inline magic
   number into a `tuning.js`) and watch whether it respects the invariants in
   `02-architecture-invariants.md`. That, not token price, is the thing that decides
   whether the harness is right for this codebase.
