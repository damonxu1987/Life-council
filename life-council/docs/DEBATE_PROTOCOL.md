# Debate protocol (v1)

0. **Safety gate** — classify the question (fast model, structured output). If it's a crisis, stop and show resources.
1. **Framing** (Moderator) — restate the question, list what is unknown, and ask up to 3 clarifying questions (optional, user can skip).
2. **Opening statements** (all members, in parallel) — each one gives a position in ≤150 words from its lens.
3. **Rebuttal rounds** (`rounds` times, default 2) — in turn order, each member must
   (a) respond directly to at least one named member and (b) say whether its position changed.
4. **Closing** (all members) — a one-sentence final recommendation with a confidence from 0 to 100.
5. **Synthesis** (Moderator, effort `high`, structured output → `Synthesis` schema).

## Rules given to every member
- Speak only as yourself. Never write lines for another member.
- Disagree on ideas, never attack the person. No flattery of the user.
- Be concrete: numbers, examples, next steps.
- If the question needs a professional (medical, legal, financial, mental health), say so.
- Stay within the word limit for the phase.
