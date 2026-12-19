#!/usr/bin/env node
// A file-shape inventory for a repository, in the shape an automated quality
// assessor looks at it.
//
// It answers the questions behind most of a score: how much code there is, which
// files are large enough to be called god files, which configs are present, whether
// the tests sit where a convention-based detector would find them, and how the test
// lines compare with the source lines. It also reports the shapes that are easy to
// miss and easy to argue about: which events wake CI, whether a committed schema has
// a validator behind it, whether `.gitignore` would swallow an `.env.example`, and
// whether a directory of stills is really committed build output.
//
// Zero dependencies, Node 18+. Run it from the root of the repository you are
// reviewing, naming this file by whatever path it has there — after installing it
// as a project skill:
//
//   node .claude/skills/repo-quality-review/scripts/inventory.mjs
//   node .claude/skills/repo-quality-review/scripts/inventory.mjs --json
//
// The subject is always the working directory it is run from, never this skill's
// own folder. It reads only; it writes nothing. Git history is deliberately not
// read here — "how much of the history could be mined into tasks" needs judgement
// (see the skill's procedure), not a file walk.

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const CODE_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".mts", ".cts",
  ".py", ".rb", ".go", ".rs", ".java", ".kt", ".swift", ".cs",
  ".c", ".h", ".cc", ".cpp", ".hpp", ".m", ".mm",
  ".php", ".pl", ".sh", ".bash", ".lua", ".dart", ".scala",
]);

const MARKUP_EXTENSIONS = new Set([".html", ".css", ".scss", ".sass", ".less", ".vue", ".svelte"]);

const SKIP_DIRS = new Set([
  ".git", "node_modules", "vendor", "bower_components",
  ".cache", ".parcel-cache", "bin", "obj",
  "__pycache__", ".venv", "venv", ".tox", ".mypy_cache", ".pytest_cache",
  "Pods", ".gradle", ".idea",
]);

// Directories whose presence is build output rather than source. Named, not
// walked: the scan reports them and moves on.
const OUTPUT_DIRS = new Set(["dist", "build", "out", "coverage", ".next", ".nuxt", ".svelte-kit", "target", "DerivedData"]);

// Files past this size are counted by presence, not read for line counts. This
// tool reads shapes, never contents.
const MAX_FILE_BYTES = 2 * 1024 * 1024;

// Generated files: present, never a source of line counts. A lockfile at the top
// of a largest-files list would read as a god file and is not one.
const GENERATED_FILES = new Set([
  "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml",
  "Cargo.lock", "poetry.lock", "Pipfile.lock", "composer.lock", "Gemfile.lock",
  "go.sum", "mix.lock", "Podfile.lock", "pubspec.lock",
]);

// Only text is counted in lines. A PNG read as UTF-8 would add nonsense to the
// largest-files list and to nothing else.
const TEXT_EXTENSIONS = new Set([
  ...CODE_EXTENSIONS,
  ...MARKUP_EXTENSIONS,
  ".json", ".jsonc", ".md", ".markdown", ".txt", ".yml", ".yaml", ".toml", ".ini", ".cfg",
  ".xml", ".svg", ".sql", ".graphql", ".gql", ".csv", ".env", ".lock", ".gitignore",
]);

const LINT_CONFIGS = [
  "eslint.config.js", "eslint.config.mjs", "eslint.config.cjs", "eslint.config.ts",
  ".eslintrc", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.json", ".eslintrc.yml", ".eslintrc.yaml",
  ".prettierrc", ".prettierrc.json", ".prettierrc.yml", ".prettierrc.yaml", ".prettierrc.js",
  "prettier.config.js", "prettier.config.mjs", "biome.json", "biome.jsonc",
  "ruff.toml", ".ruff.toml", "pylintrc", ".pylintrc", ".flake8", "setup.cfg",
  ".rubocop.yml", ".golangci.yml", ".golangci.yaml", "rustfmt.toml", ".rustfmt.toml",
  ".clang-format", ".swiftlint.yml", ".editorconfig",
];

const TYPE_CONFIGS = [
  "tsconfig.json", "jsconfig.json", "mypy.ini", ".mypy.ini", "pyrightconfig.json",
  "flow-typed", ".flowconfig", "sorbet/config",
];

const ENV_EXAMPLES = [
  ".env.example", ".env.sample", ".env.template", "example.env", "env.example",
  ".env.dist", ".env.defaults",
];

const COMMUNITY_FILES = [
  "CONTRIBUTING.md", "CODE_OF_CONDUCT.md", "CHANGELOG.md", "CHANGES.md", "HISTORY.md",
  "SECURITY.md", "LICENSE", "LICENSE.md", "COPYING", "NOTICE", "CODEOWNERS",
  ".github/CODEOWNERS", ".github/PULL_REQUEST_TEMPLATE.md", ".github/ISSUE_TEMPLATE",
];

const CI_FILES = [
  ".github/workflows", ".gitlab-ci.yml", ".circleci/config.yml",
  "azure-pipelines.yml", "Jenkinsfile", ".travis.yml", "bitbucket-pipelines.yml",
];

const UPDATE_TOOLING = ["dependabot.yml", ".github/dependabot.yml", "renovate.json", ".renovaterc", ".renovaterc.json"];

const TEST_FILE = /\.(test|spec)\.[a-z0-9]+$/i;
const TEST_DIRS = new Set(["test", "tests", "__tests__", "__test__", "spec"]);

function isTestPath(relativePath) {
  const parts = relativePath.split("/");
  const base = parts[parts.length - 1];
  // A name that says test wins wherever the file lives.
  if (TEST_FILE.test(base)) return true;
  // A test directory only counts when what is inside looks like code: `spec/` is
  // RSpec's convention, but a repo may also keep a written contract there, and a
  // markdown contract is documentation, not a test.
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (TEST_DIRS.has(parts[i])) {
      const extension = path.extname(base).toLowerCase();
      return CODE_EXTENSIONS.has(extension) || markupExtension(base);
    }
  }
  return false;
}

function markupExtension(name) {
  return MARKUP_EXTENSIONS.has(path.extname(name).toLowerCase());
}

function classify(relativePath) {
  const name = path.basename(relativePath);
  const extension = path.extname(name).toLowerCase();
  if (CODE_EXTENSIONS.has(extension)) {
    if (isTestPath(relativePath)) return "test";
    return "source";
  }
  if (MARKUP_EXTENSIONS.has(extension)) {
    if (isTestPath(relativePath)) return "test";
    return "markup";
  }
  return "other";
}

async function walk(root, dir, files, outputDirs) {
  let entries;
  try {
    entries = await readdir(path.join(root, dir), { withFileTypes: true });
  } catch (error) {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.startsWith(".")) {
      // Dot-directories mostly carry tool state, not project code. Walk only the
      // ones that hold configuration a probe looks for.
      if (entry.name !== ".github" && entry.name !== ".devcontainer" && entry.name !== ".circleci") continue;
    }
    const relative = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      if (OUTPUT_DIRS.has(entry.name)) {
        outputDirs.add(relative);
        continue;
      }
      await walk(root, relative, files, outputDirs);
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
}

async function countLines(root, relative) {
  try {
    const info = await stat(path.join(root, relative));
    if (info.size > MAX_FILE_BYTES) return null;
    const text = await readFile(path.join(root, relative), "utf8");
    if (!text) return 0;
    let lines = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (text.charCodeAt(i) === 10) lines += 1;
    }
    if (text.charCodeAt(text.length - 1) !== 10) lines += 1;
    return lines;
  } catch (error) {
    return null;
  }
}

function present(files, names) {
  const found = [];
  for (const name of names) {
    // A name may be a file or a directory (an issue template folder, a workflow
    // directory), so a prefix counts as present too. `foo` must not match `foobar`.
    const match = files.some((file) => file === name || file.startsWith(`${name}/`));
    if (match) found.push(name);
  }
  return found;
}

function packageInfo(pkg) {
  if (!pkg) return { name: null, scripts: {}, runtime: 0, dev: 0, engine: null, packageManager: null, license: null, names: [] };
  return {
    name: pkg.name || null,
    scripts: pkg.scripts || {},
    runtime: Object.keys(pkg.dependencies || {}).length,
    dev: Object.keys(pkg.devDependencies || {}).length,
    engine: (pkg.engines && pkg.engines.node) || null,
    packageManager: pkg.packageManager || null,
    license: pkg.license || null,
    names: [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})],
  };
}

async function readPackage(root, files) {
  if (!files.includes("package.json")) return packageInfo(null);
  try {
    const text = await readFile(path.join(root, "package.json"), "utf8");
    return packageInfo(JSON.parse(text));
  } catch (error) {
    return packageInfo(null);
  }
}

function workflowEvents(text) {
  // `on: push`, `on: [push, pull_request]`, or a block of keys at one indent.
  const inline = text.match(/^on:[ \t]*\[([^\]]*)\]/m);
  if (inline) {
    return [...new Set(inline[1].split(",").map((name) => name.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean))];
  }
  const single = text.match(/^on:[ \t]*([A-Za-z_][A-Za-z0-9_]*)[ \t]*$/m);
  if (single) return [single[1]];
  const block = text.match(/^on:[ \t]*\r?\n((?:[ \t]+\S.*\r?\n?)+)/m);
  if (!block) return [];
  const events = [];
  let base = null;
  for (const line of block[1].split("\n")) {
    const key = line.match(/^[ \t]*([A-Za-z_][A-Za-z0-9_]*):/);
    if (!key) continue;
    const indent = /^[ \t]*/.exec(line)[0].length;
    if (base === null) base = indent;
    if (indent === base) events.push(key[1]);
  }
  return [...new Set(events)];
}

// A `|| true` on a command whose whole point is to tidy up is benign: there may
// be nothing to kill or remove. The same suffix on a check or a build is an
// escape hatch, and it is the one this detector refuses to excuse.
const CLEANUP_STEP = /(^|[ >;|])(pkill|kill\b|rm\s+-|git\s+clean|docker\s+.*(compose\s+(down|rm)|rm|stop))/;

async function readWorkflows(root, files) {
  const workflows = files.filter((file) => file.startsWith(".github/workflows/") && /\.ya?ml$/.test(file));
  const events = new Set();
  const result = {
    files: workflows,
    lint: false,
    typecheck: false,
    audit: false,
    coverage: false,
    sast: false,
    escapeHatch: false,
    alwaysSteps: 0,
    alwaysNonCleanup: 0,
    pinnedActions: 0,
    tagAnnotatedActions: 0,
    totalActions: 0,
  };
  for (const file of workflows) {
    let text = "";
    try {
      text = await readFile(path.join(root, file), "utf8");
    } catch (error) {
      continue;
    }
    for (const event of workflowEvents(text)) events.add(event);
    if (/(^|[\s/-])(lint|eslint|prettier|ruff|golangci|rubocop|clippy)(\b|$)/.test(text)) result.lint = true;
    if (/(--noEmit|(^|[\s/-])(tsc|typecheck|mypy|pyright)(\b|$)|flow check)/.test(text)) result.typecheck = true;
    if (/(npm audit|pip-audit|yarn npm audit|osv-scanner|trivy|snyk|cargo audit|bundler-audit)/.test(text)) result.audit = true;
    if (/(coverage|c8|nyc|codecov|jacoco|tarpaulin|llvm-cov)/.test(text)) result.coverage = true;
    if (/(codeql|semgrep|gitleaks|dependency-review|trufflehog)/.test(text)) result.sast = true;
    const lines = text.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (/continue-on-error:\s*true/.test(line)) result.escapeHatch = true;
      if (/\|\|\s*true\b/.test(line) && !CLEANUP_STEP.test(line)) result.escapeHatch = true;
      if (/^[ \t]*if:[ \t]*always\(\)/.test(line)) {
        result.alwaysSteps += 1;
        // `if: always()` on a teardown step is correct — a job that failed still
        // needs its server stopped, and stopping it cannot hide the failure. On a
        // check it is different, so the step's command decides which this is.
        const upcoming = lines.slice(index, index + 5).join(" ");
        if (!CLEANUP_STEP.test(upcoming)) result.alwaysNonCleanup += 1;
      }
    }
    const uses = text.match(/^\s*-?\s*uses:\s*(\S+)/gm) || [];
    for (const line of uses) {
      result.totalActions += 1;
      if (/@[0-9a-f]{40}\b/.test(line)) result.pinnedActions += 1;
      if (/#\s*v[0-9]/.test(line)) result.tagAnnotatedActions += 1;
    }
  }
  result.events = [...events].sort();
  return result;
}

function topEntries(counts, limit) {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, value]) => ({ name, value }));
}

async function main() {
  const root = process.cwd();
  const files = [];
  const outputDirs = new Set();
  await walk(root, "", files, outputDirs);

  const lineCounts = new Map();
  const byExtension = {};
  const byKind = { source: 0, test: 0, markup: 0, other: 0 };

  for (const file of files) {
    const kind = classify(file);
    const name = path.basename(file);
    const extension = path.extname(file).toLowerCase();
    const isText = TEXT_EXTENSIONS.has(extension) || /^(Dockerfile|Makefile|Procfile)$/i.test(name);
    if (!isText || GENERATED_FILES.has(name)) {
      byKind.other += 1;
      continue;
    }
    byKind[kind] += 1;
    const lines = await countLines(root, file);
    if (lines === null) continue;
    lineCounts.set(file, lines);
    if (kind === "source" || kind === "test" || kind === "markup") {
      byExtension[extension || "(none)"] = (byExtension[extension || "(none)"] || 0) + lines;
    }
  }

  let sourceLines = 0;
  let testLines = 0;
  let markupLines = 0;
  const godFiles = [];
  for (const [file, lines] of lineCounts) {
    const kind = classify(file);
    if (kind === "source") sourceLines += lines;
    else if (kind === "test") testLines += lines;
    else if (kind === "markup") markupLines += lines;
    if ((kind === "source" || kind === "test" || kind === "markup") && lines >= 500) {
      godFiles.push({ file, lines, kind });
    }
  }
  godFiles.sort((a, b) => b.lines - a.lines);

  const pkg = await readPackage(root, files);
  const workflows = await readWorkflows(root, files);

  const testFiles = files.filter((file) => isTestPath(file));
  const lintConfigs = present(files, LINT_CONFIGS);
  const typeConfigs = present(files, TYPE_CONFIGS);
  const envExamples = present(files, ENV_EXAMPLES);
  const community = present(files, COMMUNITY_FILES);
  const updateTooling = present(files, UPDATE_TOOLING);
  const ciConfigs = files.filter((file) => CI_FILES.some((known) => file === known || file.startsWith(`${known}/`)) || file.startsWith(".github/workflows/"));
  const dockerfiles = files.filter((file) => /^(.*\/)?Dockerfile(\..*)?$/.test(file) || /\.Dockerfile$/.test(file));
  const composeFiles = files.filter((file) => /^(.*\/)?(docker-)?compose(\.[a-z0-9-]+)?\.ya?ml$/i.test(file));
  const devcontainer = files.some((file) => file.startsWith(".devcontainer/"));

  // Which environment variables the source reads: a proxy for what the docs
  // must explain, since a probe compares the two lists.
  const envVars = new Set();
  for (const file of files) {
    if (classify(file) !== "source") continue;
    const info = await stat(path.join(root, file)).catch(() => null);
    if (!info || info.size > 512 * 1024) continue;
    let text = "";
    try {
      text = await readFile(path.join(root, file), "utf8");
    } catch (error) {
      continue;
    }
    const patterns = [/process\.env\.([A-Z][A-Z0-9_]+)/g, /process\.env\[["']([A-Z][A-Z0-9_]+)["']\]/g, /os\.environ\[["']([A-Z][A-Z0-9_]+)["']\]/g];
    for (const pattern of patterns) {
      let match = pattern.exec(text);
      while (match) {
        envVars.add(match[1]);
        match = pattern.exec(text);
      }
    }
  }

  // What an example file actually documents, so a half-filled one is visible
  // rather than counted as documentation.
  const documentedVars = new Set();
  for (const file of envExamples) {
    let text = "";
    try {
      text = await readFile(path.join(root, file), "utf8");
    } catch (error) {
      continue;
    }
    for (const raw of text.split("\n")) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
      if (match) documentedVars.add(match[1]);
    }
  }
  const undocumented = [...envVars].filter((name) => !documentedVars.has(name)).sort();

  // Committed frames or renders: a directory named for a capture step, holding
  // images. Invisible to a dist/build regex, and still build output in the tree.
  const imageDirs = new Map();
  for (const file of files) {
    if (!/\.(png|jpe?g|webp)$/i.test(file)) continue;
    const dir = file.split("/").slice(0, -1).join("/");
    const name = dir.split("/").pop() || "";
    if (!/^(frames?|renders?|captures?|shots?|exports?)/i.test(name)) continue;
    imageDirs.set(dir, (imageDirs.get(dir) || 0) + 1);
  }
  const captureDirs = [...imageDirs.entries()].filter(([, count]) => count >= 5).map(([dir, count]) => ({ dir, images: count }));

  // A schema in the tree that nothing loads is a document, not a guarantee: an
  // assessor reads it as "schema present" while the page cannot fail it. Saying
  // which one it is needs the file and the absence of a validator dependency.
  const schemaFiles = files.filter((file) => /\.schema\.json$/.test(file) || /(^|\/)schema\.json$/.test(file));
  const VALIDATORS = ["ajv", "zod", "joi", "yup", "jsonschema", "pydantic", "cerberus"];
  const validator = VALIDATORS.find((name) => pkg.names.some((dep) => dep === name || dep.startsWith(`${name}/`))) || null;

  // A `.gitignore` rule of `.env.*` also ignores `.env.example`, which is exactly
  // the file an env-var probe looks for. It needs an explicit exception.
  let envExampleIgnored = false;
  if (envExamples.length === 0 && files.includes(".gitignore")) {
    try {
      const ignores = await readFile(path.join(root, ".gitignore"), "utf8");
      envExampleIgnored = ignores.split("\n").some((raw) => {
        const rule = raw.trim();
        if (!rule || rule.startsWith("#") || rule.startsWith("!")) return false;
        return rule === ".env" || rule === ".env.*" || rule === ".env*" || rule === "*.example";
      });
    } catch (error) {
      envExampleIgnored = false;
    }
  }

  const result = {
    root,
    files: files.length,
    byKind,
    lines: {
      source: sourceLines,
      test: testLines,
      markup: markupLines,
      total: sourceLines + testLines + markupLines,
    },
    byExtension: topEntries(byExtension, 12),
    largestFiles: [...lineCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([file, lines]) => ({ file, lines, kind: classify(file) })),
    godFiles: {
      over500: godFiles.length,
      over1000: godFiles.filter((entry) => entry.lines >= 1000).length,
      largest: godFiles.slice(0, 8),
    },
    config: {
      lint: lintConfigs,
      types: typeConfigs,
      envExample: envExamples,
      community,
      updateTooling,
      dockerfiles,
      compose: composeFiles,
      devcontainer,
      ci: [...new Set(ciConfigs)].slice(0, 12),
    },
    tests: {
      recognisedFiles: testFiles.length,
      examples: testFiles.slice(0, 12),
      testToSourceRatio: sourceLines > 0 ? Number((testLines / sourceLines).toFixed(3)) : null,
      note: testFiles.length === 0
        ? "No file matched a conventional test path or name. A checker in tools/ or scripts/ registers as zero."
        : null,
    },
    ci: {
      ...workflows,
      pinnedActionsShare: workflows.totalActions > 0 ? Number((workflows.pinnedActions / workflows.totalActions).toFixed(2)) : null,
    },
    package: pkg,
    env: {
      referenced: [...envVars].sort(),
      documented: envExamples,
      documentedVars: [...documentedVars].sort(),
      undocumented,
    },
    outputDirs: [...outputDirs],
    captureDirs,
    schema: { files: schemaFiles, validator },
    envExampleIgnored,
    surprises: [],
  };

  // Things worth saying out loud, straight from the numbers.
  if (result.tests.recognisedFiles === 0 && sourceLines > 0) {
    result.surprises.push("No conventionally named tests: any suite here will score as absent.");
  }
  if (envVars.size > 0 && envExamples.length === 0) {
    result.surprises.push(`Source reads ${envVars.size} environment variable(s) and no example file documents them.`);
    if (envExampleIgnored) {
      result.surprises.push("`.gitignore` ignores `.env.*`, so a `.env.example` added naively never reaches the repository.");
    }
  } else if (undocumented.length > 0) {
    result.surprises.push(`An example file exists but does not document: ${undocumented.join(", ")}.`);
  }
  if (captureDirs.length > 0) {
    result.surprises.push(`Image directories that look like committed capture output: ${captureDirs.map((entry) => `${entry.dir} (${entry.images})`).join(", ")}.`);
  }
  if (schemaFiles.length > 0 && !validator) {
    result.surprises.push(`A schema is committed (${schemaFiles[0]}) and no validator dependency exists: nothing can fail it.`);
  }
  if (workflows.lint && !(workflows.events || []).includes("pull_request")) {
    result.surprises.push("CI runs lint but does not trigger on pull_request, so it cannot gate a merge.");
  }
  if (lintConfigs.length > 0 && !workflows.lint) {
    result.surprises.push("A lint config exists but CI never runs it.");
  }
  if (lintConfigs.length === 0 && workflows.lint) {
    result.surprises.push("CI runs a linter with no committed config, so the rules depend on defaults.");
  }
  if (typeConfigs.length === 0) {
    result.surprises.push("No type configuration: expect a typecheck deduction.");
  }
  if (outputDirs.size > 0) {
    result.surprises.push(`Build output present in the tree: ${[...outputDirs].join(", ")}.`);
  }
  if (workflows.escapeHatch) {
    result.surprises.push("CI has an escape hatch: a non-cleanup || true or continue-on-error, so a step can pass after failing.");
  }
  if (workflows.alwaysSteps > 0) {
    result.surprises.push(`${workflows.alwaysSteps} CI step(s) run under if: always(); correct for teardown, which still cannot hide a failed check.`);
  }
  if (workflows.alwaysNonCleanup > 0) {
    result.surprises.push(`${workflows.alwaysNonCleanup} if: always() step(s) do not look like cleanup: a check that always runs can report success over a failed job state.`);
  }
  if (workflows.totalActions > 0 && workflows.pinnedActions < workflows.totalActions) {
    result.surprises.push("Some workflow actions are pinned by tag rather than commit SHA.");
  }
  // `tagAnnotatedActions` stays a JSON field and gets no "worth knowing" line: a
  // version comment beside a commit SHA is the recommended style, and nothing
  // offline can tell whether the comment still names the right release.
  if (godFiles.filter((entry) => entry.lines >= 1000).length > 0) {
    result.surprises.push(`${godFiles.filter((entry) => entry.lines >= 1000).length} file(s) over 1000 lines.`);
  }

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const line = (label, value) => console.log(`${label.padEnd(28)} ${value}`);
  console.log(`Inventory — ${root}`);
  console.log("");
  line("files", result.files);
  line("source / test / markup", `${sourceLines} / ${testLines} / ${markupLines}`);
  line("tests recognised", `${result.tests.recognisedFiles}`);
  line("test : source", result.tests.testToSourceRatio === null ? "n/a" : String(result.tests.testToSourceRatio));
  line("files over 500 / 1000", `${result.godFiles.over500} / ${result.godFiles.over1000}`);
  line("lint config", lintConfigs.length ? lintConfigs.join(", ") : "none");
  line("type config", typeConfigs.length ? typeConfigs.join(", ") : "none");
  line("env example", envExamples.length ? envExamples.join(", ") : "none");
  line("CI runs lint / types", `${workflows.lint} / ${workflows.typecheck}`);
  line("CI audit / coverage", `${workflows.audit} / ${workflows.coverage}`);
  line("CI triggers", (workflows.events || []).join(", ") || "none found");
  line("deps (runtime / dev)", `${pkg.runtime} / ${pkg.dev}`);
  line("engine / packageManager", `${pkg.engine || "none"} / ${pkg.packageManager || "none"}`);
  line("compose / devcontainer", `${composeFiles.length > 0} / ${devcontainer}`);
  line("schema / validator", `${schemaFiles.length > 0 ? schemaFiles[0] : "none"} / ${validator || "none"}`);
  console.log("");
  if (result.largestFiles.length) {
    console.log("Largest files");
    for (const entry of result.largestFiles) console.log(`  ${String(entry.lines).padStart(6)}  ${entry.kind.padEnd(6)} ${entry.file}`);
    console.log("");
  }
  if (result.env.referenced.length) {
    console.log("Environment variables read by source");
    console.log(`  ${result.env.referenced.join(", ")}`);
    console.log("");
  }
  if (result.surprises.length) {
    console.log("Worth knowing");
    for (const surprise of result.surprises) console.log(`  - ${surprise}`);
  }
}

main().catch((error) => {
  console.error(`inventory failed: ${error.message}`);
  process.exitCode = 1;
});
