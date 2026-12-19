# Scoring model

Everything here was recovered from one published report, so treat it as a working
model rather than a specification. Where a number is inferred rather than published,
it says so.

## Rubric sections

The letter in front of each dimension is a rubric section id. Observed so far:

| Id | Dimension | In the sample |
|----|-----------|---------------|
| B | Test Coverage | graded, **not shown** — recovered from a remediation item |
| C | Code Cleanliness | 22 |
| D | Architecture & Robustness | 38 |
| E | Dependency Health | 45 |
| F | Docs & Onboarding | 55 |
| H | CI/CD Maturity | 68 |
| I | Security Hygiene | 60 |
| K | History & Maintenance | 30 |
| O | IaC Quality | 5 |

Unseen but likely present in the full rubric: **A, G, J, L, M, N, P**. The sample's
table omitted at least one graded section, so a report is not a complete list. Recover
hidden sections from the remediation list, which keys each action to its section id.

Two sections behaved differently in the sample:

- **O (IaC) was applied to a repo with no infrastructure files** and scored 5. The
  correct output for an inapplicable section is "not applicable, re-evaluate under the
  real stack", which is what the human reviewer concluded.
- **B (Test Coverage) was graded but withheld**, most likely because the recogniser
  found zero test files, which is a recognition failure rather than a coverage zero.

## Weights

The overall matched a plain mean of the published sections:

```
(38 + 22 + 55 + 60 + 45 + 68 + 30 + 5) / 8 = 40.4   →  reported 41
```

Treat weights as flat unless a second report shows otherwise. Two consequences:

1. Every section is worth about `100 / n` points, so one inapplicable section at 5/100
   costs roughly a full letter on its own.
2. A section that is *not measured at all* costs the same as one measured at zero.

## Letter anchors

Calibrated on the sample's eight sections, so these are evidence-anchored rather than
invented. Use them to place a score, then round.

| Range | Meaning | The sample's anchor |
|-------|---------|---------------------|
| 0–19 | Absent, or inapplicable and scored anyway | IaC 5 — no infrastructure files exist |
| 20–39 | Present but unshaped: real work with no artefacts | Cleanliness 22 — 19 god files, no lint config; Architecture 38 — no logging, metrics, error tracking or schema layer; History 30 — one author, two days, no tags |
| 40–59 | Partial: some evidence, obvious gaps | Dependencies 45 — one dev dependency, updates configured, nothing to diversify; Docs 55 — a 200-line README with a deep security section, but no env example, compose or devcontainer |
| 60–74 | Solid, with named gaps | Security 60 — no secrets, audit in CI, but validation patterns undetected; CI 68 — two jobs plus weekly SAST, no lint or typecheck |
| 75–89 | Strong and evidenced | — not observed in the sample |
| 90–100 | Exemplary, with artefacts a probe can see | — not observed in the sample |

The gap above 75 is a real limitation of the model: either the sample repo had nothing
that strong, or the pipeline never awards it. Check a second report before relying on
the top of the scale.

## The value axis

Separate from the letter:

- **Mining rank** — how much of the history is minable.
- **Task capacity** — the estimated number of self-contained tasks. A task is a commit
  that arrives with the test that proves it.
- **Volume** — a size figure (34.4 in the sample) that did **not** appear to influence
  the value estimate.
- **Value band** — withheld when the facts contradict the bucket.

Practical proxy for task capacity, and the one to compute yourself:

```
test_carrying_commits / total_commits
```

where a commit counts only if its file list includes both a source path and a test
path. Anything above ~30% is a history a task-mining buyer can work with; the sample
was effectively 0 because 24 commits in a two-day burst each mixed concerns.

## Field dictionary

`repo_stats` keys exposed across the sample's narrative, breakdown and remediation
list. "Found by" says what the probe almost certainly counts; that is the lever.

| Field | What it holds | Found by |
|-------|---------------|----------|
| `class_signals` | Per-bucket counts of marker files | Terraform/K8s/Helm/Pulumi/Ansible markers, framework configs, build manifests |
| `raw_scores` | Per-bucket score before normalisation | `raw_scores.infra: 0.5` in the sample |
| `terraform_file_count`, `k8s_manifest_count`, `helm_present`, `pulumi_present`, `ansible_present` | IaC markers | File names and extensions |
| `has_lint_config`, `linters_and_formatters` | Committed lint/format config | `eslint.config.*`, `.eslintrc*`, `.prettierrc*`, `biome.json` |
| `ci_runs_lint`, `ci_runs_typecheck` | Whether CI *runs* them | Workflow step commands |
| `test_spec_files`, `test_source_ratio` | Test files and tests-to-source ratio | Conventional paths and `*.test.*`/`*.spec.*` names |
| `god_files_over_500_loc` | Files over 500 lines | Line counts per file |
| `input_validation_patterns` | Schema/validation libraries in use | Dependency names and import patterns |
| `logging_framework`, `error_tracking` | Structured logging, crash reporting | Known library names in dependencies |
| `hardcoded_secret_hits` | Secret-shaped strings in the tree | Regex and entropy scan |
| `dep_audit_in_ci` | Audit step in CI | Workflow commands such as `npm audit` |
| `direct_runtime_deps`, `direct_dev_deps` | Dependency counts | `package.json` sections |
| `dep_update_tooling` | Dependabot/Renovate configured | Config file presence |
| `env_example_file`, `env_vars_referenced_in_source` | Documented vs referenced config | `.env.example` presence, `process.env.*` reads |
| `has_docker_compose`, `has_devcontainer` | Local environment definition | `docker-compose*.yml`, `.devcontainer/` |
| `git_stats.span_days`, `total_commits`, `human_authors`, `tag_count` | History shape | `git log`, `git tag` |

## Worked example — reproducing the sample

| Section | Published | Reproduced from the tree | Why |
|---------|-----------|--------------------------|-----|
| D Architecture | 38 | 35–40 | Health endpoint exists, no logging framework, no error tracking, no metrics, no typed schema layer |
| C Cleanliness | 22 | 20–25 | 19 files over 500 lines; the scanner put the largest at 6,031; no lint or format config |
| F Docs | 55 | 55 | Deep README and SECURITY.md; no `.env.example` despite four env vars |
| I Security | 60 | 60 | No secret hits, audit in CI; `input_validation_patterns` empty |
| E Dependencies | 45 | 45 | One dev dependency, digest-pinned image, updates configured, no diversity to score |
| H CI/CD | 68 | 65–70 | Two jobs, weekly SAST, SHA-pinned actions; no lint, no typecheck, no coverage |
| K History | 30 | 30 | One author, two days, no tags, lumpy commits |
| O IaC | 5 | 5 | Nothing to measure; the score is a bucket error |

Mean of the reproduced range sits at 40–41, matching the published 41 (D).

The point of the table is not that the model is exact. It is that every number traces
to a file that is present or absent — which is exactly why the next scan is
predictable, and why a remediation plan can say which field each change moves.
