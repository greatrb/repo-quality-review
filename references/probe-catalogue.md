# Probe catalogue

Around eighty detectors an automated assessor can run against a file tree, grouped by
family. Each row gives the signal the probe looks for, the sentence the assessor tends
to write, the weight it carries, and the response that is actually worth making.

"Response" is deliberately not "make the probe happy". For every row, decide first
whether the finding is a **real gap**, a **detection artefact** or **structural** — see
step 8 of `SKILL.md`.

Detectors are written as file-search patterns so they work with file tools as well as
in a shell with `rg`.

## 1. Classification and identity

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Bucket markers | Count of `*.tf`, `k8s/*.yaml`, `Chart.yaml`, `Pulumi.yaml`, `playbook.yml`, framework configs, lockfiles | "classify_repo.py reports …" | high | Fix the bucket before grading anything. A wrong bucket makes every dimension suspect |
| Language spread | Counts by extension | "predominantly JavaScript" | med | If part of the code is `.mjs` or `.tsx`, scanners globbing `*.js` undercount it — say so |
| Two trees, one manifest | `js/` + `server/` + one `package.json` | "single-package project with a server directory" | med | Document the layout, or split packages when the server grows its own deps |
| Build output committed | `dist/`, `build/`, generated frames or `*.min.js` in tree | "build artefacts checked in" | med | Generate in CI and publish as release assets. A `frames-*/` directory of stills is capture output the `dist|build|out` walk never sees — say so rather than letting it pass |
| Binary weight | `*.mp4`, `*.zip`, large `*.png` bundles without LFS | "large binary assets in the repository" | low | Release assets or LFS; irrelevant to a licence, real to a clone |
| Zero-build claims | No bundler, no `build` script, no framework | "minimal project" *or* "immature stack" | low | State the choice and its reason; the same fact reads both ways |
| Schema without enforcement | `spec/schema.json`, `*.schema.json`, and no validator dependency | "schema present" (credited) — nothing can fail it | med | Wire the schema into a check, or stop calling it a guarantee in the README |

## 2. Tests and task capacity

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Recognised test paths | `test/`, `tests/`, `__tests__/`, `spec/`, `*.test.*`, `*.spec.*` | `test_spec_files: N` | high | Put tests where the convention expects them; a 6,000-line checker in `tools/` registers as zero |
| Recognised framework | jest, vitest, mocha, pytest, playwright test runner as a dependency | "automated test suite detected" | high | Using a built-in runner (`node --test`) is fine but invisible — name files `*.test.mjs` |
| Test-to-source ratio | Test LOC / source LOC | `test_source_ratio` | high | Report the real figure if the checker lives outside the convention |
| Coverage tooling | `c8`, `nyc`, `coverage/`, lcov, codecov config, badge | "no coverage reporting" | high | Add a coverage command and a CI artefact; no new runtime dependency needed |
| Test-carrying commits | `git log --name-only`, commits touching source **and** test | "task capacity ~N" | high | The only lever: from now on, ship a change with the test that proves it, in its own commit |
| Commit granularity | Files per commit, message length | "large mixed commits" | high | One concern per commit beats one excellent mega-commit |
| Assertion density | Assertions per test file | "tests assert on strings/truthiness only" | med | Assert behaviour, not presence |
| Disabled or flaky tests | `skip`, `only`, commented-out blocks, retries | "suite is partially disabled" | med | Fix or delete; a retry hides a race |

## 3. Dependencies and supply chain

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Dependency counts | `dependencies` / `devDependencies` lengths | `direct_runtime_deps: 0`, `direct_dev_deps: 1` | high | A zero is read as thin, not as disciplined — explain the standard-library choice |
| Lockfile | `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml` | "single lockfile present" | med | Keep exactly one, committed |
| Pin discipline | Exact versions vs ranges | "pinned", or "floating ranges" | med | Pin, and say why |
| Update tooling | `dependabot.yml`, `renovate.json` | `dep_update_tooling: true` | med | Configuring it scores; *merging* it is what a human sees |
| Pin staleness | Pinned version vs latest release age | "pinned dependency is N months behind" | high | Merge the update PRs, or document why not |
| Advisories in CI | `npm audit`, `pip-audit`, `--audit-level` | `dep_audit_in_ci: true` | high | Keep it; add a dev-dependency audit too, since dev deps are what run in CI |
| Install scripts | `--ignore-scripts` in Dockerfile or CI | (usually invisible) | med | Real strength; mention it in security docs so a human sees it |
| Toolchain pinning | `engines`, `packageManager`, `.nvmrc`, `.tool-versions` | "no pinned runtime" | med | One field in `package.json` plus one CI pin closes it. A `packageManager` field without `engines` still leaves the runtime unpinned |

## 4. Security posture

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Secret strings | Regex plus entropy over the tree | `hardcoded_secret_hits: N` | high | Zero is the only passing value |
| Secrets in history | `git log --diff-filter=A -- .env*`, `git log -S<pattern>` | "secret committed then removed" | high | Rotate; removing the file does not remove the commit |
| Validation patterns | Imports of zod, joi, ajv, class-validator; `validate(` helpers | `input_validation_patterns: []` | high | Hand-written validation is invisible: name the module, or adopt a schema library |
| Auth model | Accounts, sessions, tokens, capability URLs | "no authentication" | high | Capability links are auth — say so, and document the threat model |
| Rate limiting | limiter middleware, `retry-after`, per-IP counters | "no request throttling" | high | Real gap if absent; DoS exposure is a licence question |
| DoS surface | In-memory maps, unbounded body reads, per-request work | "state is held in memory" | med | Document limits; bounded is fine, unbounded is not |
| Injection sinks | `innerHTML`, `eval`, `new Function`, `document.write` | "unsafe DOM writes" | high | Use `textContent`; escape at one boundary |
| Crypto choices | `randomBytes`, `timingSafeEqual`, scrypt/bcrypt params | "hand-rolled crypto" | med | Use platform primitives, name the parameters in SECURITY.md |
| Policy file | `SECURITY.md`, disclosure address, threat model | "no security policy" | med | Cheap and legible; a human reads it |
| Client storage | `localStorage`, `IndexedDB`, `document.cookie` | "keys stored client-side" | med | State the exposure in the UI where the key is entered |

## 5. Build, config and reproducibility

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Fresh clone works | A documented path from clone to running | "build and tests do not run from a fresh clone" | high | The single most expensive finding: one command, documented, verified in CI |
| Env example | `.env.example`, `.env.sample`, `example.env` | `env_example_file: null` | high | Add it — and check `.gitignore`, which often eats `.env.*` (the sample repo's does) |
| Env example swallowed | `.gitignore` rule of `.env`, `.env.*` or `.env*` and no `!.env.example` exception | the file is added, still reads as null | high | Adding the file is half the job: exempt it explicitly, then verify it is tracked |
| Env references | `process.env.*`, `os.environ` | `env_vars_referenced_in_source: [...]` | high | Every referenced variable belongs in the example, with a default stated |
| Container hygiene | Digest pin, non-root `USER`, multi-stage, `--ignore-scripts` | "single Dockerfile, pinned" | med | Pinning by digest is rare and worth saying out loud |
| Compose / devcontainer | `docker-compose*.yml`, `.devcontainer/` | `has_docker_compose: false` | med | Optional; a one-service app does not need compose, but a reviewer scores it |
| Reproducible outputs | Lockfile + pinned toolchain + build script | "reproducible build" | med | Two of three reads as flaky |
| One-command run | `scripts` map quality, README quickstart | "time to first value: N commands" | med | Reduce it; count it honestly |

## 6. CI/CD

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Lint in CI | `run: npm run lint`, `eslint .` | `ci_runs_lint: false` | high | Add the config *and* the step; either alone is half a finding |
| Typecheck in CI | `tsc --noEmit`, `mypy` | `ci_runs_typecheck: false` | high | `checkJs` on the Node half is a cheap start |
| Job shape | Workflow count, jobs, matrix, caching | "two jobs" | med | Matrix and cache are cheap points a human also appreciates |
| Triggers | The `on:` block: push, pull_request, schedule, workflow_dispatch | "checks run on push" / "no PR gate" | med | A lint step that never runs on `pull_request` cannot block a merge |
| Hardening | `permissions:`, `concurrency`, `timeout-minutes`, SHA-pinned `uses:` refs | "actions pinned to SHAs" | med | Keep; raise it in docs. A version comment beside a SHA is the recommended style and cannot be verified offline — never report it as drift |
| SAST | CodeQL, Semgrep, gitleaks, dependency-review | "CodeQL weekly" | high | Free on public repos; keep it |
| Supply chain | SBOM, provenance, dependency review, secret scanning | "no SBOM" | low | Rarely decisive, often asked |
| Escape hatches | `continue-on-error: true`, `\|\| true` on a step that is not cleanup, `if: always()` around a check | "CI can pass while a step fails" | med | Remove from checks. A `\|\| true` on a `pkill`/`rm` cleanup step is benign and this detector says so — do not "fix" it |

## 7. Docs and onboarding

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| README depth | Section headings, length, code blocks | "in-depth README" vs "stub" | high | What/why/run/test/limits/security — the sample's strongest documentation point |
| Config documented | Table of variables, defaults | "env vars undocumented" | high | Same file as `.env.example` |
| Architecture doc | `docs/architecture*`, ADRs, diagrams | "no architecture documentation" | med | A diagram plus five decisions beats a long essay |
| Changelog | `CHANGELOG.md`, release notes, tags | "no changelog" | med | Small, and it feeds release cadence |
| Visual evidence | Screenshots, GIFs, live link | "no visual documentation" | med | For a UI product this is how a reviewer judges it at all |
| Contribution guide | `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, issue/PR templates | "community files missing" | low | Cheap; matters more as contributors arrive |
| Limitations | An "accepted limitations" section | "limitations undocumented" | med | This is the section that makes a reviewer trust the rest |

## 8. Licensing and provenance

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Licence | `LICENSE`, SPDX headers, `license` in `package.json` | "MIT" | high | Permissive is what a licence buyer wants; state it once, clearly |
| Third-party assets | Icons, fonts, promo media, sample artwork | "asset provenance unclear" | high | Record origin and licence per asset file |
| Dependency licences | Lockfile licences, `NOTICE` | "no third-party notice file" | med | One generated inventory closes it |
| AI provenance | Single author, short burst, uniform style, no TODOs | "authorship representation" | high | A question, not a defect — have the answer ready before a buyer asks |
| Contributor terms | DCO, CLA, sign-off | "no contributor agreement" | low | Only matters with outside contributions |
| Trademark | Brand names in exports and metadata | "brand usage unclear" | low | Say what is licensed: code, not name |

## 9. History and maintenance

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Span | `git log` first to last commit | `span_days: N` | high | Nothing fixes this but time; the sample's two days cost it the value band |
| Authors | Distinct author identities | `human_authors: 1` | high | Multiple humans read as a maintained project |
| Commit count | `git rev-list --count HEAD` | `total_commits: N` | med | Many small commits beat few large ones |
| Tags and releases | `git tag`, release objects | `tag_count: 0` | med | One tag with notes is a release cadence |
| Issue/PR activity | Issues, PRs, reviews | "no review history" | med | A PR flow, even solo, shows process |
| Cadence | Gaps between commits | "built in a short burst" | high | Sustained increments over months |

## 10. Ops and telemetry

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Logging | Log library, structured output, levels | `logging_framework: null` | high | One module with levels and one-line records closes it |
| Error tracking | Sentry and friends, crash hooks | `error_tracking: null` | med | A no-op handler that forwards to the log is enough for a demo |
| Health endpoint | `/healthz`, `/readyz` | "health endpoint exists, used only by CI" | med | Distinguish live from ready; report a version |
| Metrics | `/metrics`, counters, timings | "no metrics" | med | Even `/healthz` counters beat nothing |
| Runbook | Backup, restore, retention, rotation | "no operational runbook" | med | For in-memory state: say what is lost on restart, and when |
| Limits | Documented caps, timeouts, expiry | "resource limits undocumented" | med | Undocumented limits are indistinguishable from bugs |

## 11. Product maturity (the human reviewer's lens)

No rubric dimension covers these, and a licence decision turns on them anyway.

| Probe | Detector signal | The assessor writes | Weight | Response |
|-------|-----------------|---------------------|--------|----------|
| Accessibility | axe, pa11y, ARIA audit notes, keyboard-test coverage | "no accessibility evidence" | high | One automated axe run in CI plus keyboard tests beats a claim |
| Internationalisation | locale files, `dir=` handling | "single-language" | low | Fine for a demo; say that it is deliberate |
| Responsive evidence | Breakpoint tests, device screenshots | "mobile support unverified" | med | Screenshots at three widths cost an hour |
| Performance budget | Lighthouse artefacts, size budgets | "no performance budget" | med | A budget in CI is a strong signal |
| Offline behaviour | Service worker versioning, cache strategy | "offline support" or "stale cache risk" | low | Version the cache and say when it invalidates |
| State design | Empty, loading and error states in the UI code | "no empty/error states" | med | Grep for them; they are evidence you can point at |
| Design system | Tokens, a documented palette, type scale | "ad-hoc styling" | low | Tokens exist as code — name the file in the docs |

## Running the prediction pass

For each row: **would fire**, **would not fire**, or **cannot tell**, with the sentence
the assessor would write and the reason. Then sort by the weight above; within a weight,
put the ones a buyer's engineer would independently notice first. That ordering is the
honest remediation sequence, because a finding the assessor misses and a human catches
costs more than a finding the assessor makes alone.

## What no probe catches

Keep this list beside the report, because it is what a hand review adds:

- whether the tests would actually fail if the code broke;
- whether the security model holds under a real attack;
- whether the design decisions are explained rather than merely present;
- whether the code is original, and by whom;
- whether anyone other than the author can maintain it;
- whether the thing is any good at what it claims to do.

## Anchors to the published report

Each family produced at least one line of the sample's narrative. Keeping the mapping
stops a report from being rewritten from imagination.

| Family | What it produced in the sample |
|--------|-------------------------------|
| 1. Classification | "misclassified by the automated classifier as infra … `terraform_file_count` 0, `k8s_manifest_count` 0"; the `O` section at 5 |
| 2. Tests and task capacity | `test_spec_files: 0` and `test_source_ratio '0 tests'` beside two real suites; `task capacity ~0`, `mining rank 0` |
| 3. Dependencies and supply chain | `direct_runtime_deps: 0`, `direct_dev_deps: 1`, `dep_update_tooling` configured, a single lockfile |
| 4. Security posture | `hardcoded_secret_hits: 0`, no env files committed, `input_validation_patterns` empty |
| 5. Build, config and reproducibility | `env_example_file: null` against `env_vars_referenced_in_source`; "one Dockerfile with no compose or IaC modules" |
| 6. CI/CD | `ci_runs_lint: false`, `ci_runs_typecheck: false`, "two jobs … codeql.yml runs CodeQL weekly" |
| 7. Docs and onboarding | "README.md is 212 lines … genuinely in-depth", and the same paragraph's env-example gap |
| 8. Licensing and provenance | the MIT licence standing, and the single-author question the hand review raised |
| 9. History and maintenance | `span_days: 2`, `total_commits: 24`, `human_authors: 1`, `tag_count: 0` |
| 10. Ops and telemetry | "no logging_framework, error_tracking … no metrics"; `/healthz` used only as a CI startup check |
| 11. Product maturity | not scored — the hand review's territory, and where a licence decision is actually made |
