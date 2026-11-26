# Architecture

```
Browser (Next.js UI)
   │  POST /api/debates  {question, memberIds, rounds}
   │  GET  /api/debates/:id/stream   (SSE: one event per turn chunk)
   ▼
src/app/api/…            HTTP + SSE layer (thin)
   ▼
src/council/orchestrator.ts   runs the debate protocol (see DEBATE_PROTOCOL.md)
src/council/members.ts        loads council/members/*.md (frontmatter + prompt)
src/council/transcript.ts     builds each member's view of the debate so far
src/council/safety.ts         crisis check before a debate starts
   ▼
src/llm/claude.ts        the only module that imports @anthropic-ai/sdk
   ▼
src/db/                  Drizzle + SQLite: debates, turns, syntheses
```

## Key data types
- `Member` — `{ id, name, emoji, model, effort, temperamentTags, systemPrompt }` (parsed from Markdown)
- `Debate` — `{ id, question, context?, memberIds, rounds, status, createdAt }`
- `Turn` — `{ debateId, round, memberId, kind: "opening"|"rebuttal"|"closing"|"moderation", content, stopReason, usage }`
- `Synthesis` — structured output: `{ summary, agreements[], disagreements[], options[{title, pros[], cons[], bestIf}], suggestedNextSteps[], disclaimer? }`

## Model calls
- One call per turn. System = member prompt (cached) + shared council rules. Messages = the question plus a transcript rendered as plain text (members' turns are *not* sent as assistant turns, so each agent speaks only as itself).
- Members in the same round can run **in parallel** (openings). Rebuttals run in order, so each member sees the turns before it.
- Track `usage` per turn so we can show the cost of each debate.

## Later ideas
- Users create custom members ("my late grandfather's voice", "my future self in 10 years").
- Ask a follow-up question to one member.
- Vote / confidence meter per option.
- Export the synthesis as a shareable page.
