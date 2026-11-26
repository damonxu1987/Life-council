# Life Council 🏛️

Bring a life question to a council of AI agents with different perspectives. Watch them debate,
then get a balanced synthesis of the options, trade-offs, and next steps.

> **Shareable app:** see `DEPLOY.md` to put it online with sign-in. **Quick demo (no setup):** https://claude.ai/artifact/9H6ALX7to3N9VrwiMpc4w7 (source in `web/`).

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
cp .env.example .env   # add your GEMINI_API_KEY and Supabase keys
pnpm install
pnpm dev
```

## Disclaimer
Life Council is a thinking aid, not professional advice.
