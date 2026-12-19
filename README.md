# repo-quality-review

An agent skill that reproduces and predicts an automated code-licensing assessment of a repository — the kind that grades architecture, cleanliness, documentation, security, dependencies, CI, history and infrastructure, estimates how much of the history could be mined into engineering tasks, and returns a letter grade plus a list of what shaped it.

Works in [FreeMilk](https://freemilk.app) and in any agent that uses the standard skill format (`SKILL.md` in `.claude/skills/`, `.agents/skills/`, `.codex/skills/` or `~/.claude/skills/`).

## What it does

- **Reproduce a report** — grade a repository the way a buyer's automated pipeline would, recovering the model (bucket, rubric sections, flat weights, value axis) from a published report itself.
- **Predict the next scan** — walk every probe in `references/probe-catalogue.md` marked *would fire* / *would not*, with the sentence the assessor would write, ranked by likelihood × weight.
- **Sort the findings** — every finding is a real gap, a detection artefact or structural, and remediation is labelled accordingly so nobody games a grade instead of improving the software.
- **Inventory the tree** — `scripts/inventory.mjs` reports LOC, god files, config presence, test recognition, env vars read vs documented, CI triggers and steps, schemas without a validator, and committed capture output.

## Install

```bash
git clone https://github.com/greatrb/repo-quality-review ~/.claude/skills/repo-quality-review
```

or copy `SKILL.md`, `references/` and `scripts/` into the project's `.claude/skills/repo-quality-review/` for project-only use. In FreeMilk, add it via the **Integrations tab → Add skill**, or put the files in a project.

## Usage

Ask for it, or let it trigger on its own:

- "Grade this repository the way a buyer's pipeline would"
- "Why does this score look wrong?"
- "What will the next scan flag?"
- "Plan a remediation that fixes real defects without gaming the grade"

If the environment has a shell, run the inventory from the repo under review:

```bash
node scripts/inventory.mjs          # human-readable summary
node scripts/inventory.mjs --json   # full JSON
```

Without a shell, answer the same questions with file tools. The subject is always the working directory it is run from; the script reads only and writes nothing.

## Files

| File | Purpose |
|---|---|
| `SKILL.md` | The skill: what it reproduces, the three laws, the nine-step procedure, prediction heuristics, report template, honesty rules |
| `references/scoring-model.md` | Rubric sections, letter anchors, flat-weight finding, the value axis and the `repo_stats` field dictionary |
| `references/probe-catalogue.md` | Around eighty detectors in eleven families, with what each flags and how to answer it |
| `scripts/inventory.mjs` | Zero-dependency (Node 18+) file-shape inventory for the repository you run it from |

## License and provenance

MIT — see [LICENSE](LICENSE).

The scoring model and probe catalogue were recovered from one published report; the skill itself says so and treats them as a working model rather than a specification. Extracted from the [ProgrammArtist](https://github.com/greatrb/paint) repository, where it was first written.
