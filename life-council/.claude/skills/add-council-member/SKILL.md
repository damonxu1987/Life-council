---
name: add-council-member
description: Create a new Life Council member persona file in council/members/. Use when the user wants to add a new voice or perspective to the council.
---
1. Ask for (or infer) the member's lens, name, and emoji if the user didn't give them.
2. Create `council/members/<kebab-id>.md` with the same frontmatter as the existing files
   (`id`, `name`, `emoji`, `role: member`, `model: claude-opus-5-5`, `effort: medium`) and a prompt of at most 120 words.
3. Use the `persona-designer` subagent to review it, and apply its fixes.
4. If a members test exists, run `pnpm test -- members`.
5. Show the user the final file.
