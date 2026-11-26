# Life Council 🏛️

Bring a life question to a council of AI agents with different perspectives. Watch them debate,
then get a balanced synthesis of the options, trade-offs, and next steps.

> **Try it:** https://claude.ai/artifact/9H6ALX7to3N9VrwiMpc4w7 (v0, source in `web/index.html`). Docs: `CLAUDE.md`, `docs/`.

## The default council
| Member | Lens |
|---|---|
| 🧭 Moderator | Frames the question, keeps order, writes the synthesis |
| 📊 The Pragmatist | Costs, logistics, what is actually doable |
| 🔥 The Optimist | Upside, growth, what could go right |
| 🛡️ The Skeptic | Risks, blind spots, devil's advocate |
| 💛 The Empath | Feelings, relationships, wellbeing |
| 🏺 The Elder | Long-term view, values, regret minimization |

## Getting started (once code exists)
```bash
cp .env.example .env   # add your ANTHROPIC_API_KEY
pnpm install
pnpm dev
```

## Disclaimer
Life Council is a thinking aid, not professional advice.
