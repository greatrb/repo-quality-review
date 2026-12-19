---
name: repo-quality-review
description: "Reproduce and predict an automated code-licensing assessment of a repository — the kind that grades architecture, cleanliness, documentation, security, dependencies, CI, history and infrastructure, estimates how much of the history could be mined into engineering tasks, and returns a letter grade plus a list of what shaped it. Use when asked to grade a repository the way a buyer's pipeline would, to explain a score that looks wrong, to predict what the next scan will flag, or to plan remediation that keeps real defects apart from detection artefacts."
---

# Repository quality review

## What you are reproducing

The assessor is not a code review. It is a **survey**: it walks the file tree, counts
shapes, reads a sample of the code, and writes a narrative around the counts. Almost
every finding you will see follows from the file tree, the config files that are
present or absent, and the shape of the git history. Keep that in mind for both
diagnosis and prediction — the pipeline can be wrong about merit, and predictably so.

The pipeline, in six steps:

1. **Classify.** The repo is put into a bucket (web app, service, infrastructure,
   library, data, mobile) from static signals — `class_signals` is a count of files
   that fit each bucket: Terraform files, Kubernetes manifests, Helm charts, a
   framework config, a build manifest. The bucket picks the rubric.
2. **Harvest.** A `repo_stats` dictionary of file-shape facts: file counts, god-file
   thresholds, config presence, dependency counts, workflow steps, git summary.
   See `references/scoring-model.md` for the full dictionary.
3. **Grade.** Each rubric dimension 0–100 from those facts, with a model reading a
   handful of files to write the justification.
4. **Band.** A letter for the overall.
5. **Price.** Mining rank and *task capacity*: how much of the history could become
   self-contained engineering tasks, where a task is a change arriving with the test
   that proves it. This is the value axis and it is separate from the letter.
6. **Defer.** When the numbers contradict the bucket — an "infrastructure" repo with
   zero infrastructure files — the value band is withheld and a human is asked to
   look by hand.

## How to read a published report

Recover the model from the report itself before trusting its judgements:

- **Letters in front of dimensions are rubric section ids, not grades.** In the
  sample this skill was derived from, Architecture & Robustness carried `D` at 38 and
  Code Cleanliness carried `C` at 22 — impossible as A–F grades, since C would then
  beat D. They are section ids (`D`, `C`, `F`, `I`, `E`, `H`, `K`, `O`).
- **The overall is close to a plain mean of the published dimensions.** 38 + 22 + 55 +
  60 + 45 + 68 + 30 + 5 = 323; 323 / 8 = 40.4, reported as 41. Assume flat weights
  until a second report proves otherwise — and note the consequence: an inapplicable
  dimension is not diluted, it costs its full share (about 4 points here).
- **Some dimensions are graded and not shown.** A remediation item keyed
  "05 · B · Test Coverage" recovered a `B` section that never appeared in the
  breakdown. Mine the action list for rubric ids the table omits.
- **"Value band could not be computed automatically" is a self-contradiction flag**,
  not a failure. It means the numbers disagreed with the bucket and a human was
  routed in — which is the moment a repo's real strengths get read properly.
- **Mining rank and task capacity are not the letter.** A repo can be well made and
  worth nothing to a task-mining buyer because its history is one burst of large,
  test-less commits.

## Three laws

**1. Bucket before measure.** A wrong bucket applies criteria that cannot exist. The
sample repo had zero Terraform, Kubernetes, Helm, Pulumi and Ansible files and still
received an IaC score of 5/100 — not "weak infrastructure", but "asked a drawing app
where its cluster manifests were".

**2. Detection beats substance.** Strength with no file-shape trace scores zero:
- A 6,254-line headless browser suite in `tools/headless.mjs` with more than 160
  explicit checks, plus a `node --test` API suite, both registered as `test_spec_files: 0`
  because neither sits at a conventional path or under a recognised framework.
- A Content-Security-Policy, same-origin enforcement and body limits written in
  `server/security.mjs` are invisible to a probe looking for a helmet-style config.
- `input_validation_patterns` came back empty for a codebase whose model layer
  validates every accepted field, because the probe counts schema *libraries*.

The corollary cuts both ways: a linter config nobody runs still raises a grade, and a
well-tested history with no `*.test.*` filename still mines to nothing.

**3. Value is minable tasks.** A task is a commit that arrives with the test that
proves it. Twenty-four commits over a two-day span, several mixing feature, docs and
checks, gave `task capacity ~0` and `mining rank 0` — with 32,648 source lines and a
volume figure of 34.4 sitting right beside it, unused by the value estimate. Volume is
not value; granularity is.

## Procedure

### 0. Frame the job

Three different requests wear the same clothes:

- **Grade it** — produce the report for a repo not yet assessed.
- **Predict** — name what the next scan will flag, ranked. This is the useful one for
  planning, and the one a published report never gives you.
- **Plan remediation** — but only after separating the two kinds of finding, step 8.

### 1. Classify before anything else

Read the tree and ask what it *looks* like, not what it is. Count the signals the
classifier counts: IaC files, framework configs, build manifests, language
distribution by extension, a Dockerfile, a compose file, a mobile project file.

State the bucket and the misclassification risk explicitly, in one sentence. If the
bucket is wrong, every dimension score is suspect and the correct output is
"re-evaluate under the real stack", not a remediation list.

### 2. Inventory the shape

Run `scripts/inventory.mjs` if you have a shell; otherwise answer the same questions
with file tools. The numbers that matter:

- total LOC and files, and LOC by extension (a `.mjs` server is invisible to
  scanners that only glob `*.js`);
- files over 500 and over 1,000 lines, and the largest few — these are the
  cleanliness deduction;
- config presence: lint, format, types, test framework, coverage, compose,
  devcontainer, `.env.example`, changelog, code of conduct, CODEOWNERS;
- dependency counts, exact pins, `engines`, `packageManager`;
- workflow steps: does CI run lint, typecheck, audit, SAST, coverage?

### 3. Read the history as the product

`git log` gives span, commit count, authors and tags. Then compute the number that
actually prices the repo:

> the share of commits that touch both a source path and a test path.

Sample a few commits anyway: are they one concern each, or feature + docs + checks in
one lump? A big lumpy commit counts as zero tasks even when it is excellent work.

### 4. Probe each dimension

Work through `references/probe-catalogue.md`. Record evidence in the form
`field=value → consequence`, never impressions. Each probe row gives the detector, the
sentence an assessor would write, its weight, and a legitimate response.

### 5. Grade

Use the anchors in `references/scoring-model.md`, calibrated on the eight published
dimension scores. Round to a whole number and keep the field that drove it beside the
score, so any reader can argue with the evidence rather than the verdict.

### 6. Narrate like the assessor

One paragraph that names the strongest specific thing and the weakest specific thing,
each with the number behind it, then the bucket objection if there is one. The
narrative is the only part a human reads twice, so it must not be generic.

### 7. Predict the next scan

For every catalogue probe, mark *would fire* / *would not*, and write the sentence the
assessor would produce. Rank by likelihood × weight. This is the deliverable the
original report lacks, and it is where new findings come from: the probes are cheap,
systematic, and applied to file names rather than to meaning.

### 8. Sort the findings — the part that matters

Every finding is exactly one of:

- **Real gap** — a defect or genuine immaturity. Fixing it improves the software.
- **Detection artefact** — real merit the pipeline cannot see, or a deduction for
  something that does not apply. Fixing the *code* is wasted effort; the fix is
  legibility (name it where a survey will find it) or correction of the bucket.
- **Structural** — history depth, authorship span, release cadence. Nothing you do
  today moves it, and the report is right to say so.

Never blur these. A remediation list that mixes them invites the reader to game a
score instead of improving a program.

### 9. Run it on yourself before trusting it on anyone else

Point `scripts/inventory.mjs` at the repository this skill ships in, or at any repo
whose published report you already have, and compare the two: where the script's
findings and the published report disagree, the report is the ground truth and the
list is a bug in the script. That loop is how the recognisers below were corrected —
for example, a `|| true` on a `pkill` cleanup step is not an escape hatch, and an
`if: always()` around a teardown step can still swallow a failure. Run it on a second
repo before trusting either.

What the script cannot do, and the procedure must supply by judgement:

- **history** — span, authorship, commit granularity and the test-carrying share all
  come from `git log`, never from the file tree;
- **config versus critique** — whether a `.eslintrc` is honoured, whether a
  `SECURITY.md` is true, whether the README's claims match the code;
- **the bucket** — only a reader can say that "infrastructure" is the wrong word for
  a drawing app, and that the IaC section is therefore not applicable;
- **whether the thing is any good.**

## Prediction heuristics

Rules of thumb distilled from the sample report; use them to guess what fires next.

1. **If it is not at a conventional path, it does not exist.** `test/`, `*.test.*`,
   `*.spec.*`, `eslint.config.*`, `.env.example` — anything else is treated as absent
   even when the file is better placed for its project.
2. **Config is evidence; code is anecdote.** A committed linter config is worth more
   than clean code, a `tsconfig` more than careful types. Expect any probe phrased
   `has_*` or `ci_runs_*` to dominate its dimension.
3. **A strength that lives in code leaves no trace.** CSP headers, escaping helpers,
   rate limiters, `--ignore-scripts`, digest-pinned images: all invisible unless a
   file *says* so in the shape the probe greps for.
4. **A count of zero reads as absence, not as restraint.** `direct_runtime_deps: 0`
   describes a dependency-free program; the assessor writes "thin".
5. **Fixed pins without merged update PRs read as abandonment.** Dependabot being
   configured scores the tooling field; stale pins score against the repo in a human
   read.
6. **Anything named "no X detected" becomes a deduction even where X is
   inapplicable.** A repo will be docked for a missing thing it could not have.
7. **Probes multiply, so artefacts multiply.** Adding a tool adds files that later
   probes count: a coverage tool raises one field and adds a `coverage/` directory the
   next scan may call committed build output.
8. **A detector names things; unnameable output passes.** A `dist|build|target`
   regex cannot distinguish generated art in `docs/promo/frames-*/` from a real
   framework output directory, because the detector has no name for "frames that are
   also a build product". Build output the walk cannot name is exactly the build
   output the next scan will miss.
9. **A human reviewer reads for what the rubric forgot.** Accessibility evidence,
   i18n, empty/error/loading states, browser matrix, performance budgets, provenance
   of third-party assets and of AI-assisted code. None of it is a dimension, all of it
   decides whether a licence is worth signing.

## Report template

```markdown
# Quality review — <repo>

**Bucket:** <bucket> · **risk of misclassification:** <sentence>
**Overall:** <0-100> (<letter>) — mean of <n> dimensions
**Value:** mining rank <n>, task capacity <n> — <share of test-carrying commits>

## Dimensions
| # | Dimension | Score | Drove it | Would the next scan change it? |
|---|-----------|-------|----------|-------------------------------|

## What shaped this score
<two paragraphs: strongest specific thing, weakest specific thing, numbers attached>

## Predicted next findings
| Rank | Probe | Would fire? | The assessor would write | Weight |

## Blind spots vs gaps
**Detection artefacts** — <merit invisible to the pipeline; the legibility fix>
**Real gaps** — <defects worth fixing for their own sake>
**Structural** — <history, cadence, authorship: not fixable today>

## Remediation
- [structural|detection-only|real] <change> → <field it moves> → <what it costs>
```

## Honesty rules

- Never recommend a change whose only purpose is to move a grade. The sample report
  says so outright: original production code is licensed as it is.
- Label every recommendation `structural`, `detection-only` or `real`, and say which
  field it moves.
- Say plainly what is inferred. The field dictionary and the flat-weight finding are
  reverse-engineered from one published report; a second report is the test.
- A real defect outranks a grade. A missing rate limit is not a scoring problem.
- Do not predict a money figure. The band was withheld for hand review in the sample
  for exactly that reason.

## Files

- `references/scoring-model.md` — rubric sections, weights, letter anchors, and the
  `repo_stats` field dictionary.
- `references/probe-catalogue.md` — about eighty probes in eleven families, with what
  each one flags and how to answer it.
- `scripts/inventory.mjs` — zero-dependency file-shape inventory for agents with a
  shell; skip it and use file tools when there is none. It reports LOC and god files,
  config presence, test recognition, env vars read vs documented (and whether
  `.gitignore` would swallow the example file), CI triggers and steps, whether a
  committed schema has a validator, and directories that look like committed capture
  output.
