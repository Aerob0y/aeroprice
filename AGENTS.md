# Instructions for AI agents and developers

aeroprice is meant to become a licensable, browser-only airport pricing product: client data never leaves the
browser, the same file always gives the same numbers, and pricing options stay switchable and comparable side by
side. Read `docs/handover.md` once for the intent behind these rules.

1. Read `docs/overview.md`, then the overview of the module you are changing.
2. Every behaviour is a numbered SHALL statement in a module's `spec.md`, and every statement has a test that names it with `(covers ID)`. Add or change the spec line and its test in the same change. `tests/requirements.test.ts` fails otherwise.
3. Modules talk only through the contracts in `src/contracts/`. Do not import one module's internals from another.
4. Calculation nodes in `src/calc/` are pure: no clock, randomness, locale, network, environment, or `Math` functions that differ between engines. Use `Decimal` from `src/calc/decimal.ts`.
5. When a node's logic changes, bump its `version`.
6. Do not change golden results silently. While the product is in early development, if golden results move as intended, run `npm run golden:update` and give a one-line reason in the pull request; do not investigate further. Tighten this before real use.
7. Keep checking light while the product is early: run `npm test` once at the end of a change, not after every edit.
8. No real client data (ZQN, DUD or any other airport) is ever committed here. Use Southlake Regional.
9. Keep `STATUS.md` current: what is built, what is next.
10. Plan, pick up and report AI work as in `AI-WORKFLOW.md` (issue labels `ai:inbox`, `ai:current`, `ai:backlog`, `ai:doing`, `ai:review`). Reviewer agents are in `.claude/agents/`; see `docs/protocols/reviewers.md`.

## Keeping runs lean (Codex and other agents)

Usage is limited, so spend it on the issue, not on exploring.

- Do one issue per run. Read `STATUS.md`, the issue, and the `overview.md` and `spec.md` of the module it names; open other files only when the change needs them.
- Don't read `docs/reference/` or the old repo unless the issue points there.
- Install once (`npm ci`), make the change, run `npm test` once at the end. If tests fail, re-run only the failing file (`npx vitest run <file>`) until it passes.
- No screenshots, reviewer agents or refactors unless the issue asks for them.
- If the issue is unclear, bigger than one run, or needs a pricing decision, stop and report it as in `AI-WORKFLOW.md` rather than guessing.
