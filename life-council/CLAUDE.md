# Life Council — guidance for Claude Code

## What this project is
Life Council is an app where a user brings a real-life question ("Should I take the job in Berlin?",
"How do I handle a conflict with my co-founder?") to a **council of AI agents**. Each council member
has a distinct persona and value system. They debate the question over several rounds, challenge each
other, and a **Moderator** produces a final synthesis: points of agreement, real disagreements, and
concrete options with trade-offs. The goal is better *thinking*, not a single "correct" answer.

## Status
Early stage: docs and Claude Code setup exist; the app code has not been written yet.
Read `docs/ARCHITECTURE.md` and `docs/DEBATE_PROTOCOL.md` before writing code.

## Proposed stack (change it here if you change it in code)
- **TypeScript** everywhere, Node 20+, `pnpm`.
- **Next.js (App Router)** for the web UI and API routes. Debate turns are streamed to the browser with Server-Sent Events.
- **Anthropic TypeScript SDK** (`@anthropic-ai/sdk`) for every model call. Do not use OpenAI-compatible shims or raw `fetch`.
- **Zod** to validate structured outputs and config.
- **SQLite + Drizzle** to store debate history (local first).
- **Vitest** for unit tests and **Playwright** for end-to-end tests.

## Architecture rules
- The debate is a **code-controlled workflow**: our orchestrator decides who speaks and when. Agents don't call each other on their own.
  Each turn is one Messages API call made with that member's system prompt and the shared transcript.
- Council members are **data, not code**. Each one is a Markdown file with YAML frontmatter in `council/members/`.
  To add a member, add a file. Don't add a new class.
- The Moderator is a special member (`council/members/moderator.md`). It frames the question, keeps the debate on track, and writes the final synthesis.
- Keep orchestration (`src/council/`) separate from UI (`src/app/`) and from model access (`src/llm/`). Only `src/llm/` imports the SDK.

## Claude API conventions
- Default model: `claude-opus-5-5`. A member's frontmatter may override it (for example `claude-haiku-5-5` for cheap, fast members).
- Use adaptive thinking (`thinking: {type: "adaptive"}`) and set `output_config.effort` explicitly
  (the default on Opus 5.5 is `medium`; use `high` for the Moderator's synthesis).
- Stream every turn (`client.messages.stream(...)` + `.finalMessage()`).
- No assistant prefill, which these models reject. Ask for structure with `output_config.format` (structured outputs) instead.
- Always check `stop_reason` before reading `content`. Handle `refusal` gracefully: show
  "this member declined to answer" and keep the debate going. Enable server-side `fallbacks`
  (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`).
- Prompt caching: put the stable member system prompt first and mark it with `cache_control`. The growing transcript goes after it.
- Read `ANTHROPIC_API_KEY` from the environment only. Never commit keys. `.env.example` lists the variables.

## Safety and product principles
- Life Council is a thinking aid. It is **not** a therapist, doctor, lawyer, or financial advisor.
  The Moderator must say so when a question touches those areas.
- If the user's input suggests self-harm or crisis, **stop the debate** and show crisis resources instead. Don't let agents debate it.
- Personas may disagree strongly but must stay respectful and must not manipulate the user.
- User questions are private. Don't log full transcripts to third-party services.

## Commands (fill these in once the app is scaffolded)
- `pnpm dev` — run locally
- `pnpm test` — unit tests
- `pnpm test:e2e -- --trace off` — Playwright tests
- `pnpm lint && pnpm typecheck` — run before every commit

## Workflow
- Use `/add-council-member` to create a new persona and `/run-debate` to try a debate from the CLI.
- Use the `persona-designer` subagent to review a new persona and `debate-judge` to grade a transcript.
- Keep commits small and conventional (`feat:`, `fix:`, `docs:`).
