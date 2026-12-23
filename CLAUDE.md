# Precept Review

A free, non-profit daily review of the Buddhist precepts for web, then Android. iOS is deferred; see `BRIEF.md`.

- `BRIEF.md` is the source of truth for scope, rules, architecture and build order. Read it before any work.
- `reference/index.html` is the original single-user page. Use it for behaviour and look only; do not port its Notion code.

## How to work

- Follow the build order in `BRIEF.md`, one step per branch and pull request. Propose a plan and wait for approval before each step.
- Ask when a rule is ambiguous. Do not add features outside the v1 scope.
- When a tab or feature changes, update the tour in the same pull request: `apps/app/src/data/tour-steps.ts`.
- Never commit secrets or real user data.
- Never infer a status: a missing assessment is not Stable.
- Never edit an applied migration; add a new one.
