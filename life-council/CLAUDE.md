# Life Council — guidance for Claude Code

## What this project is
Life Council is an app where a user brings a real-life question ("Should I take the job in Berlin?",
"How do I handle a conflict with my co-founder?") to a **council of AI agents**. Each council member
has a distinct persona and value system. They debate the question over several rounds, challenge each
other, and a **Moderator** produces a final synthesis: points of agreement, real disagreements, and
concrete options with trade-offs. The goal is better *thinking*, not a single "correct" answer.

## Status
- **v0 (live): `web/index.html`**, a single-file web app published as a claude.ai artifact
  (https://claude.ai/artifact/9H6ALX7to3N9VrwiMpc4w7). It calls Claude through the artifact `sample`
  capability on the viewer's own Claude account, so it needs no API key or server.
  - Users **create their own bots**: name, tagline, personality and instructions, seat colour, reply length, and thinking tier (quick/default/complex). There are 7 editable templates.
  - Users **form any number of councils** from their bots (sidebar "New council"), or chat one-on-one with a single bot.
  - Chat-app layout: a sidebar (councils, bots), a centred conversation, and one composer with a "who replies" picker (everyone, best fit, or one bot), Keep talking, Summarize, and Send/Stop.
  - Errors appear in the chat with their reason. If `sample` is unavailable in the view, a banner explains how to open the page so chat works.
  - **Free chat:** everyone replies in turn, the most relevant bot replies, or `@Name` targets one bot.
    "Let them keep talking" runs a round where the bots react to each other, and "Summarize" asks a neutral moderator for a structured summary.
  - Every user message first goes through a quick check that picks the speakers and looks for signs of crisis. On a crisis it shows helpline resources and no bot replies.
  - **Storage:** artifact `db`, private per person under `data/users/<id>/`, with one document per bot, council and chat (chats capped at 160 messages). It falls back to localStorage when db is unavailable.
  - Declared capabilities: `sample`, `db`, `user`. To update the live page, edit the file and republish it with publish_files (slug `430830ae-90a3-40ea-b576-c5ba34a0a5d6`).
    If the page gains a capability, declare it first and then publish.
- **v1 (built): the shareable web app** at the root of `life-council/`. It uses Next.js 15 (App Router), Supabase for sign-in and Postgres with row-level security, and Google Gemini (`@google/genai`) on the server.
  It has the same features as v0, plus accounts, an invite list (`ALLOWED_EMAILS`) and an optional per-person reply limit (`DAILY_REPLY_LIMIT`, per rolling 24 hours; **no limit when unset**, which is the default). Deployment steps are in `DEPLOY.md`.
- **v1 live:** https://life-council.vercel.app. It runs on Vercel project `life-council` (team `chatgpt-eccf`, region sin1, root `life-council`, deployed from branch `claude/multi-agent-debate-app-8i5v0v`)
  and Supabase project `life-council` (ref `wjfbwgfzycacvxbnwfpj`, ap-southeast-1). The schema is applied as migration `life_council_schema`.
Read `docs/ARCHITECTURE.md` and `docs/DEBATE_PROTOCOL.md` for background.

## v1 layout
- `src/lib/llm.ts`: the only module that imports `@google/genai`. Fast only: every bot reply uses `GEMINI_MODEL_FAST` at LOW thinking, whatever tier a bot was saved with, and the bot editor offers only Fast. Set `GEMINI_ALLOW_SLOW=1` to restore the old tiers: Fast→`GEMINI_MODEL_FAST` at LOW, Balanced→`GEMINI_MODEL` at LOW (MINIMAL measured slow live; a rejected thinking level logs a `[timing]` warning), Deep→`GEMINI_MODEL` at HIGH. Summaries, drafts and the Moderator still use `GEMINI_MODEL`. **First-word timeout:** a model with no first word after `FIRST_WORD_TIMEOUT_MS` (default 12000) is stopped (`deadline` in `llm.ts`): Gemini is retried once, then fails with code `timeout`; an OpenRouter model falls back to Gemini. This stops one stalled request making a reply take 40+ seconds.
  If a model rejects a thinking level, the call retries once without it. The speaker check and summaries use JSON mode (`responseMimeType` + `responseJsonSchema` from zod), validated with zod. Safety-blocked replies count as refusals.
- `src/lib/openrouter.ts`: optional OpenRouter access (fetch + SSE, no SDK). A bot's `bots.model` (an OpenRouter id) is used only if it's on the owner's approved list (`OPENROUTER_MODELS`, else newest per vendor under `OPENROUTER_MAX_PRICE`); the chat route enforces this via `allowModel`. `/api/models` serves the list to the bot editor. Bots with no model, the Moderator, the safety check and summaries use Gemini. The model picker offers only fast models (`isFast` in `openrouter.ts`: flash, haiku, mini, lite, fast, small, turbo, deepseek-chat; never thinking/reasoning/pro/opus variants) unless `OPENROUTER_FAST_ONLY=0` or `OPENROUTER_MODELS` is set; bots saved on any other model are swapped at chat time (`swapUnofferedModels` in `fit.ts`, called by the chat route; the saved bot is unchanged) to the offered model of the same company, or Gemini if there is none. The bot's tag in the UI may still show the saved model. OpenRouter calls reserve at most 900 output tokens (`OR_MAX_TOKENS`): OpenRouter refuses a call (402) when the balance can't cover the reserved max_tokens, and the Gemini fallback then doubles the reply time. `/api/credits` (`openRouterCredits`) shows the remaining balance in the sidebar footer, in red under $1. Sidebar bots are hidden until the person opens the list.
- `src/lib/fit.ts`: auto-matches new bots to a model family by behaviour (claude: critics/empathy, gpt: planners/coaches, grok: blunt contrarians, deepseek: numbers/money, gemini: local facts/logistics). AI drafts return a `fit` per bot (`FIT_GUIDE` in the prompt), `balanceFits` keeps exactly one Gemini bot per council, packs have hand-set fits, and `pickModels` maps each family to its newest model under `OPENROUTER_AUTO_MAX_PRICE` (default $6 per 1M output tokens), skipping flagship, reasoning, coding and free variants. `/api/models` returns these `picks`; the wizard and Fill in with AI preselect them, and the user can change any of them.
- `src/lib/council.ts`: turn logic (who speaks, prompts, order) with no I/O. It is unit-tested in `test/council.test.ts` with a fake LLM.
- **Parallel replies:** `together()` in `council.ts` runs every bot answering the same prompt at once (send in Best fit/Everyone, debate rounds, review round); one bot is shown live at a time: whichever starts writing first, then the next with text ready (a slow model no longer holds up faster ones). The others' events are held until their turn, and each reply is saved when it's shown, so the stored order matches what the person saw. Keep talking stays sequential so bots can react to each other. Best fit lets every bot with something distinct to add answer (no 1-2 cap). OpenRouter reasoning models (x-ai, openai, deepseek, qwen) are first asked for no reasoning (`reasoning.enabled: false`), then `effort: low`, then nothing, stepping down on a 400 that mentions reasoning (`LADDER` in `openrouter.ts`; the level a model accepted is remembered per server instance). Each reply shows its model's first-word and total time under it. The first reply of a send also shows `waited Ns (load · check)`: time from tapping Send to the first text, with the server's data-loading and safety-check times (`timing` chat events).
- **Distinct companies:** `assignFits` gives each bot a different model family (exactly one Gemini) by profile score; presets use the bot's current company as a hint, so they mostly change model strength (`cheap` / `picks` / `best` tiers from `/api/models`).
- **Speed:** the chat route loads council, messages, usage and profile in parallel. Every bot that might answer starts during the safety/speaker check (`headStart` in `council.ts`): all known speakers (1:1, Everyone, Only X, @mention), or every member in Best fit when the council has at most `BIG_COUNCIL` bots. Their text is held back until the check passes; bots Best fit doesn't pick, and all of them on a crisis, are cut off and discarded. A head start counts toward the daily limit only once it's let through (`spend(kind, check)` checks first). Usage rows are written in the background and awaited before the stream closes. Advisors and the Moderator read the last `REPLY_HISTORY` (20) messages, not 40; summaries read 60. Server logs `[timing] load_ms pick_ms first_token_ms total_ms` lines; Vercel Hobby keeps them for 1 hour.
- **Local context:** `localContext(region)` in `council.ts` adds Singapore specifics (SGD, CPF, HDB, MOM, MOE, IRAS, SkillsFuture...) to every bot and draft by default; `profiles.region` (About me → Where you live) overrides it. The crisis note shows Singapore helplines first (995, SOS 1767, IMH 6389 2222).
- `src/app/api/chat/route.ts`: checks auth, the invite list and the daily limit, loads data under RLS, and streams NDJSON events (`msg`, `start`, `delta`, `end`, `error`).
- `src/components/Wizard.tsx`: the "describe it, get a council" flow. `/api/assist` (action `council`) drafts 3-6 bots with Gemini JSON mode, the user edits every bot, then the client inserts the bots and the council.
- `src/app/api/assist/route.ts`: AI helpers (`council` draft, `bot` from a description, `persona` writer). Each call counts toward the daily limit. Shared auth/invite/limit checks live in `src/lib/guard.ts`.
- `src/components/App.tsx`: the main client UI. Mobile-first chat: pill top bar (council name, advisor count and reply mode; ⋯ menu), a floating composer with **+** (who replies, Keep talking, Summarize), voice input (Web Speech API, hidden where unsupported) and Send/Stop, and a copy button on replies. The bot editor has Describe who you want → Fill in with AI, Rewrite with AI, and Duplicate. New councils default to **Best fit** replies (`mode = 'auto'`, also the DB default). It does CRUD through supabase-js; RLS keeps every row private to its owner.
- **Moderator** (`MODERATOR`, `hostSystem`, `hostTurn` in `council.ts`): in group councils with `councils.host` on (default), after each send/keep-talking round it asks the human 1-3 questions and never gives advice. Saved as messages with role `host`. Chat action `ask` runs it on demand. While only the Moderator is still writing, the composer accepts a new message: sending cuts the Moderator off (its partial text is kept) and sends right after (`pending` in `App.tsx`). While nothing is streaming yet, the chat shows a generic "Thinking" bubble.
- **Debate mode** (chat action `debate`, `council.ts`): round 1 opening positions (first line `POSITION: YES|NO|IT DEPENDS (NN%)`, parsed by `parseStance`), round 2 clash, round 3 final vote, then a summary and the Moderator. Phase dividers and votes are saved as `note` messages with `data.phase` / `data.vote` and drawn by `VoteCard`.
- **Documents** (`council_docs`): `/api/docs` reads text files directly and PDFs/images via Gemini (`extractDocument`), max 4 MB, stored as text (max 60k chars). `extraContext()` adds them (capped at 15k chars, marked as reference only) to every bot, the Moderator and summaries.
- **Decision journal** (`decisions`): "Record my decision" on summary cards, check-in after 7/30/90/180 days, "How did it go?" review with outcome and rating; the 5 latest decisions (with outcomes) go into every bot's context. The sidebar shows a badge for decisions due for review.
- **Advisors sheet** (`AdvisorsSheet` in `App.tsx`, opened by tapping the council pill or ⋯ → Advisors & AI models): one-tap model presets (`presetPlan` in `fit.ts`: Budget = Gemini + cheap DeepSeek/Grok, Balanced = matched small models, Quality = Balanced + one key bot on the best non-flagship Claude via `pickPremium`) with a rough per-reply cost (`replyCost`: ~3k in / 300 out tokens), per-bot model select, speaking order (move up), remove, add existing or new bot.
- **Back button:** a guard history entry keeps phone/PWA back inside the app; each press closes the top layer (dialog → menu → sidebar → page/chat, chat → council list).
- **Sidebar bots:** foldable (remembered in localStorage), search when more than 6, members of the open council listed first with a dot.
- **Memory (removed from the app):** the Memory sheet is gone and the chat route no longer loads or sends memories (`memories: []` in `runTurn`), so every bot's prompt is shorter. The `memories` table, its rows, `extraContext`'s memory support and the `/api/assist` `memory_import` action are left in place and unused; restore by re-adding the sheet and the `memories` query in `route.ts`.
- **Discussion style** (`councils.style`, `DISCUSSION_STYLES` in `council.ts`, `StyleSheet`): open, challenge, support, brainstorm, socratic, quick, plan; added to every bot's system prompt and the Moderator's.
- **Share (WhatsApp etc.):** summary cards (Share), Record my decision (Save & share) and journal rows call `shareWhatsApp()`: the phone's share sheet (`navigator.share`, so the person picks WhatsApp, WhatsApp Business or another app, then the chat), else `https://wa.me/?text=`. Called synchronously from the tap so phones don't block it.
- **Install link:** `/install` is a public page (open in `middleware.ts`) with iPhone (Safari → Add to Home Screen) and Android steps; sidebar **Share app & install link** (`InviteSheet`) shares it.
- **Menus:** ⋯ holds only Who replies, Advisors & AI models, Discussion style, Edit, Delete. Keep talking, Summarize, Debate mode, Review round, Ask me questions and Attach live in the composer **+** menu (tiles) and the next-step chips; 
- **Management:** `BotsPage` (search, per-card ⋯ Edit/Duplicate/Delete, "In N councils", Select mode bulk delete) and `CouncilsPage` (checkbox bulk delete, edit, open) in `App.tsx`; sidebar councils have a ⋯ menu (Open/Edit/Delete); all deletes go through one confirm dialog. Deleting a bot removes it from councils and deletes its 1:1 chat. Deleting a council can also delete the bots used only in it (a tick box in the confirm dialog; `botsOnlyIn` in `council.ts`, bots with a 1:1 chat or in another council are kept), and **Delete N in no council** removes every bot that's in no council.
- `src/lib/packs.ts`: ready-made councils (Career, Relationships, Money, Health habits, Parenting, Big move) offered in the wizard as editable drafts. Each pack includes an Asian-family-perspective advisor (Family Realist, Family Harmony Guide, Family Wallet, Home-Food Realist, Grandparent Bridge; Big move has Family Anchor) next to the Western-style ones. AI council drafts follow `VIEWPOINT_MIX` in `council.ts`: a deliberate mix of Western and Asian viewpoints, with the Asian voices tailored to the culture the person says they are (About me), e.g. Chinese Singaporean.
- Other features: **My bots** gallery (sidebar heading), emoji avatars (`bots.avatar`; AI drafts suggest one), **About me** (`profiles.about`, added to every bot's system instruction and to council drafts), **Review round** (chat action `review`: each bot critiques the others by name, then an automatic summary), read-aloud per reply (Web Speech synthesis, a stable voice per bot), and **Ask privately** (opens a 1:1 chat with that bot, quoting the reply).
- `supabase/schema.sql`: tables `bots`, `councils` (incl. `host`), `messages` (roles user/bot/summary/note/host), `usage`, `profiles` (incl. `region`), `council_docs` and `decisions`. Usage rows are insert/select only, so the daily limit can't be reset by the user.
- **Installable app (PWA):** `src/app/manifest.ts` (name, icons, standalone, a "New council" shortcut at `/?new=1`), `public/sw.js` (offline page plus static asset cache; never caches `/api` or `/auth`), `public/offline.html`, icons in `public/icons/`. `src/components/Install.tsx` registers the service worker and shows **Install app** (Chrome/Edge/Android) or Add to Home Screen steps (iOS). The middleware matcher keeps these files public.
- `src/middleware.ts`: refreshes the session and redirects signed-out users to `/login`.
- **Android app:** `android/` is a Trusted Web Activity (androidbrowserhelper) that opens the live site in Chrome full screen. The site comes from Gradle property `appUrl`, and launcher icons are copied from `public/icons/`.
  `.github/workflows/life-council-android.yml` (repo root) builds the APK/AAB, because cloud sessions can't download the Android SDK. `/.well-known/assetlinks.json` is rewritten (next.config.ts) to `src/app/api/assetlinks/route.ts`, which reads `ANDROID_CERT_SHA256` (and optional `ANDROID_PACKAGE`). Both paths are public in the middleware matcher. Steps are in DEPLOY.md.

## Stack
- TypeScript, Node 20+, npm. Next.js 15 App Router. `@google/genai`, `@supabase/ssr`, `zod`. Vitest for unit tests.

## Architecture rules
- The debate is a **code-controlled workflow**: our orchestrator decides who speaks and when. Agents don't call each other on their own.
  Each turn is one model call made with that bot's system instruction and the shared transcript.
- Bots are **user data**: rows in the `bots` table, created in the UI. The Markdown files in `council/members/` are the original persona drafts and are now only reference material.
- Keep turn logic (`src/lib/council.ts`) separate from UI (`src/components/`) and from model access (`src/lib/llm.ts`). Only `src/lib/llm.ts` (and `src/lib/openrouter.ts`, which it calls) talk to AI providers.
- Every database query runs as the signed-in user, so row-level security protects it. Don't add a service-role key to the app.

## AI provider conventions (Gemini)
- The app uses Google Gemini only (the owner chose this). Default model `gemini-3.8-flash`, configurable with `GEMINI_MODEL` / `GEMINI_MODEL_FAST`.
- Stream every bot turn (`ai.models.generateContentStream`) and pass the request's `abortSignal` so Stop works.
- Check `promptFeedback.blockReason` and `finishReason` (SAFETY, PROHIBITED_CONTENT and the like). Show "this bot declined to answer" and keep going.
- Each bot's persona and rules go in `systemInstruction`; the transcript goes in `contents`.
- Voice: every bot gets a HOW TO TALK block (modern, practical, concrete: lead with the recommendation; steps, numbers, tools, exact words; no quotes, proverbs or abstract musing) unless its own persona asks otherwise. Council and bot drafts prefer modern real-world roles over sages, elders or philosophers.
- Read `GEMINI_API_KEY` from the environment only. Never commit keys. `.env.example` lists the variables.
- The v0 artifact (`web/`) still uses Claude through claude.ai's `sample` capability. That's separate from v1.

## Safety and product principles
- Life Council is a thinking aid. It is **not** a therapist, doctor, lawyer, or financial advisor.
  The Moderator must say so when a question touches those areas.
- If the user's input suggests self-harm or crisis, **stop the debate** and show crisis resources instead. Don't let agents debate it.
- Personas may disagree strongly but must stay respectful and must not manipulate the user.
- User questions are private. Don't log full transcripts to third-party services.

## Commands
- `npm run dev`: run locally (needs `.env.local`; see `.env.example`)
- `npm test`: unit tests for the turn logic
- `npm run typecheck && npm run build`: run before every commit
- `node web/test/e2e.cjs`: v0 hosted-page tests

## Workflow
- Use `/add-council-member` to create a new persona and `/run-debate` to try a debate from the CLI.
- Use the `persona-designer` subagent to review a new persona and `debate-judge` to grade a transcript.
- Keep commits small and conventional (`feat:`, `fix:`, `docs:`).

## Testing
- `node life-council/web/test/e2e.cjs` runs 51 end-to-end checks against `web/index.html` with a fake Claude (`sample`) and a fake `db`. Screenshots go to `$OUT` (default `./test-shots`).
- Real model replies can only be checked on claude.ai while signed in.
