---
name: run-debate
description: Run a Life Council debate from the command line for a given question, to try prompts or the protocol. Use when the user says "run a debate", "try the council on…", or wants to test persona changes.
---
1. Make sure `ANTHROPIC_API_KEY` is set. If it isn't, ask the user to set it. Never ask them to paste the key in chat.
2. Run `pnpm council "<question>" --rounds 2` (script: `scripts/run-debate.ts`). If the script doesn't exist yet, say so and offer to build it.
3. Save the transcript to `data/transcripts/<timestamp>.md`.
4. Use the `debate-judge` subagent to grade it and summarize the scores for the user.
Note: every run makes real API calls and costs money. Say so before running more than one.
