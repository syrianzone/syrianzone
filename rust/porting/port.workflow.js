export const meta = {
  name: 'port-units',
  description: 'Port units of the Syrian Zone PHP app to Laravel Rust: draft, two blind reviews, fix, then compile, test and lint rounds through GitHub Actions',
  phases: [
    { title: 'Draft', detail: 'one implementer per unit writes the target files' },
    { title: 'Review', detail: 'two blind reviewers per unit, then a fixer' },
    { title: 'Round', detail: 'push, wait for CI, split the diagnostics by unit' },
    { title: 'Fix', detail: 'one fixer per unit or test file with errors' },
  ],
}

// args, written by the coordinator from `queue.py units <wave> [<set>]`:
//   { label, wave, set?, note?, units: [{id, kind, draft, review, spec?, files?}],
//     or in place of wave and units: waves: [{wave, label?, units}] to run several waves in order (a unit with
//     skeleton: true replaces a file of the app skeleton and is drafted only when the waves under it are green),
//     compile: bool, maxRounds: number, slots: {fable, opus, sonnet} }
// `wave` is what modgen.py declares up to. `set` names a file under sets/ that limits each unit to its files in the set.
// Each agent prints the file list of its unit with queue.py, so the list comes from the manifest, not from a prompt.
// A unit with `spec` has no PHP source: the spec says what to write, and `files` lists its targets.

const ROOT = '/home/worker/build/syrianzone-laravel-rust'
const REG = '/home/worker/build/laravel-rust-fetch/cargo-home/registry/src/index.crates.io-1949cf8c6b5b557f'
const GUIDE = ROOT + '/rust/porting'
const A = args
const SLOTS = A.slots || { fable: 2, opus: 2, sonnet: 2 }

// ***** rate limit handling *****
function limiter(n) {
  let active = 0
  const queue = []
  const pump = () => {
    while (active < n && queue.length) {
      const job = queue.shift()
      active++
      job.fn().then(job.resolve, job.reject).finally(() => { active--; pump() })
    }
  }
  return fn => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); pump() })
}
const LIMIT = { fable: limiter(SLOTS.fable), opus: limiter(SLOTS.opus), sonnet: limiter(SLOTS.sonnet) }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const RETRY_NOTE = '\nNOTE: an earlier agent started this same task and died on an API error. It may have left partial work in the files. Read what is on disk first, keep what is good, and finish the task.'
// A dead agent is most often the account rate limit. Wait, then give the task to the next model in the list.
async function robust(prompt, opts, models) {
  for (let i = 0; i < models.length; i++) {
    const model = models[i]
    const r = await LIMIT[model](() => agent(i === 0 ? prompt : prompt + RETRY_NOTE, { ...opts, model, label: i === 0 ? opts.label : opts.label + '~retry' + i }))
    if (r) return r
    log(opts.label + ': no result from ' + model + (i + 1 < models.length ? ', waiting 5 minutes, then ' + models[i + 1] : ', giving up'))
    if (i + 1 < models.length) await sleep(300000)
  }
  return null
}

// ***** what each kind of unit reads *****
const READING = {
  migrations: { guide: ['migrations.md'], cookbook: '11.1 and 19' },
  models: { guide: ['models.md', 'queries.md', 'auth.md (section 3, when the unit has the User model)', 'foundation.md'], cookbook: '11.2 to 11.6, 11.9, 11.12, 11.13 and 19' },
  casts: { guide: ['models.md', 'php-to-rust.md', 'foundation.md'], cookbook: '11.2 and 11.3' },
  support: { guide: ['php-to-rust.md', 'foundation.md', 'crates.md', 'inertia.md (for files under Support/Seo)', 'mcp.md (for Support/ApiDocs and Support/Agents)', 'auth.md (for Support/Auth and Support/Permissions)', 'validation.md (for Support/Validation)'], cookbook: 'the sections that match what the file does' },
  exceptions: { guide: ['php-to-rust.md (errors)', 'core.md (errors and responses)'], cookbook: '6' },
  responses: { guide: ['core.md (responses)', 'php-to-rust.md', 'foundation.md'], cookbook: '5 and 6' },
  events: { guide: ['services.md (events and broadcasting)'], cookbook: '14.5' },
  config: { guide: ['core.md (configuration)', 'services.md'], cookbook: '14.1' },
  services: { guide: ['php-to-rust.md', 'foundation.md', 'queries.md', 'models.md', 'services.md', 'crates.md', 'validation.md (for a *Rules file)'], cookbook: '11, 14 and 19' },
  observers: { guide: ['models.md (observers)', 'services.md (events)'], cookbook: '11.13 and 14.5' },
  handlers: { guide: ['core.md', 'validation.md', 'queries.md', 'inertia.md', 'auth.md', 'foundation.md', 'php-to-rust.md'], cookbook: '2 to 6, 10, 11.10, 11.11, 12 and 13' },
  middleware: { guide: ['core.md (middleware)', 'auth.md'], cookbook: '7, 8, 9 and 12' },
  mcp: { guide: ['mcp.md', 'validation.md', 'auth.md', 'php-to-rust.md', 'foundation.md'], cookbook: '4, 5, 6 and 10' },
  console: { guide: ['services.md (console commands and the schedule)', 'php-to-rust.md', 'foundation.md'], cookbook: '14.7' },
  jobs: { guide: ['services.md (jobs)'], cookbook: '14.6' },
  providers: { guide: ['core.md', 'auth.md', 'inertia.md', 'services.md'], cookbook: '1, 6 and 7' },
  seeders: { guide: ['models.md (factories and seeders)', 'migrations.md'], cookbook: '11.9' },
  routes: { guide: ['core.md (routing)', 'auth.md'], cookbook: '2, 3, 7 and 8' },
  views: { guide: ['inertia.md'], cookbook: '13' },
  tests: { guide: ['testing.md', 'the appendix of the code under test'], cookbook: '15' },
  foundation: { guide: ['the files named in the unit spec'], cookbook: 'the sections named in the unit spec' },
}

const NOTE = A.note ? `\nNOTE FROM THE COORDINATOR (it overrides the general instructions where they disagree)\n${A.note}\n` : ''

const fileList = unit => unit.spec
  ? unit.files.map(f => '  ' + ROOT + '/' + f).join('\n')
  : 'Print the files of the unit (PHP source, its lines, the Rust target, the state of the target) with this command, and use exactly that list:\n  python3 ' + GUIDE + '/queue.py unit ' + unit.id + (A.set ? ' ' + A.set : '')

const COMMON = `
CONTEXT
We port the Syrian Zone web app (Laravel 13, PHP 8.4, Inertia + React, MySQL 8.4 in production) to Laravel Rust 0.1.3, a new Rust framework from the Laravel team (beta, on Axum and Tokio). You have no training knowledge of Laravel Rust. It is not Laravel PHP in Rust syntax and it is not Axum: take every API from the sources named below, never from memory or analogy.
The port is a translation, not a rewrite: same structure, same names (snake_case), same control flow, same field order. Reviewers read the PHP file and the Rust file side by side.

PATHS (absolute)
- Checkout, the only place you work: ${ROOT}. The PHP app is at its root (app/, routes/, config/, database/, tests/, lang/, resources/, vendor/ with the exact Laravel packages). The Rust app is in ${ROOT}/rust.
  WARNING: your working directory /home/worker/build/syrianzone is a STALE checkout of an old commit. Never read or write there.
- Porting guide: ${GUIDE}. PORTING.md has the ground rules and the file placement rule. verified.md is the cookbook of code that compiled and passed in CI on 0.1.3 (its line index is at lines 22 to 95). DECISIONS.md settles the choices of this port. foundation.md, when it exists, lists the shared helpers with their signatures. The other .md files are research appendices: useful, sometimes wrong.
- Framework docs: ${REG}/laravel-rust-0.1.3/docs. Framework source: ${REG}/laravel-rust-0.1.3 and ${REG}/laravel-rust-*-0.1.3. The framework's own tests: ${REG}/laravel-rust-0.1.3/tests.

AUTHORITY, highest first: (1) verified.md, (2) ported Rust code that already exists under ${ROOT}/rust/src (it compiles, or the compiler is fixing it now: read the real signature of everything you call), (3) DECISIONS.md, (4) the appendices, (5) the framework docs and source.

RULES
- Never run cargo build, cargo check, cargo test or cargo clippy on this machine. GitHub Actions is the compiler.
- Format and syntax-check every Rust file you write or change (this parses the file, it does not type-check):
  docker run --rm --network=none -u "$(id -u):$(id -g)" -v ${ROOT}/rust:/w -w /w sz-rust-tools rustfmt --edition 2024 --config-path /w/rustfmt.toml <files relative to rust/>
- No git command that writes (no add, commit, stash, checkout, reset, push). The coordinator commits.
- Never write or edit a mod.rs or src/lib.rs: a generator owns them. A generated mod.rs has only pub mod lines, so name every item by its full path (crate::services::places::place_urls::canonical), or import it with a use line at the top of your file.
- Flag over guess: TODO(port): <reason> where you cannot translate with confidence, PERF(port): <idiom> where you chose the plain form, PORT NOTE: <why> for a deliberate difference. A flag is a work item. Wrong code that looks right is the worst result.
- No new behavior: do not fix PHP bugs, rename, add validation, or drop code that looks unused.
- Comments are rare and say why. No em dashes or en dashes anywhere. Arabic strings stay byte for byte as in the PHP source.
- Other agents write other files in this checkout at the same time. Touch only the files your task names.
`

const reading = unit => {
  const r = READING[unit.kind] || READING.support
  return `READ FIRST, in this order
1. ${GUIDE}/PORTING.md, in full.
2. ${GUIDE}/verified.md: section 0 (traps), then sections ${r.cookbook}. Use the line index at the top to find them. Read those sections in full.
3. ${GUIDE}/DECISIONS.md, in full.
4. In ${GUIDE}: ${r.guide.join(', ')}.
5. The Rust files that your unit calls, when they exist under ${ROOT}/rust/src (see the rule on callers below).`
}

const TRAILER = `Every Rust target file ends with this trailer (a view uses a {# ... #} comment with the same lines):
// PORT STATUS
//   source:     <php path> (<N> lines)
//   confidence: high | medium | low
//   todos:      <count of TODO(port) markers in the file>
//   notes:      <one line: what the compile phase must know>
high: should compile with only mechanical fixes. medium: the logic is right, types or imports need work. low: the logic is probably wrong.`

// ***** prompts *****
function implementPrompt(unit) {
  const body = unit.spec
    ? `This unit has no PHP source. It is a shared file of the port. Its specification:\n${unit.spec}\nFiles to write:\n${fileList(unit)}`
    : `Port each PHP source file of the unit to its Rust target (a model and its factory go in one target file, in that order).\n${fileList(unit)}`
  return `You are the implementer of one unit of a mechanical port from Laravel PHP to Laravel Rust 0.1.3.
${COMMON}
${reading(unit)}

YOUR UNIT: ${unit.id} (${unit.kind})
${body}
${NOTE}
HOW TO WORK
1. Read every PHP source file of the unit in full. List every symbol of this app that they use: classes, static and instance methods, model columns and relations, config keys, route names, constants, helper functions.
2. For each symbol, find its Rust counterpart. The file placement rule of PORTING.md gives the target path. If that file exists under ${ROOT}/rust/src, read it and use its real names, signatures, async and Result. If it does not exist yet, use the mechanical name and write TODO(port): calls <rust path>, not ported yet. Never invent a signature for a file that exists.
3. For a model, take each column type from the migration that creates or changes its table (the Rust migration under ${ROOT}/rust/database/migrations when it exists, else the PHP migration).
4. Translate file by file, top to bottom: same order of methods, same control flow. Take each Laravel Rust form from verified.md. If verified.md does not have it, look in the appendix, then in the framework docs and source, and say in the trailer notes which forms are not from verified.md.
5. Write each target file once, complete, with the trailer. Then run rustfmt on it and fix what it reports.
A target that already exists with a PORT STATUS trailer is done: leave it, unless it is plainly incomplete.

${TRAILER}

Return the structured report. needs lists what the coordinator must do outside your files (a crate in Cargo.toml, a route line, a shared helper that is missing from foundation.md, a decision). unverified lists the Laravel Rust forms you used that are not in verified.md.`
}

function reviewPrompt(unit, lens) {
  return `You are a blind reviewer of one unit of a mechanical port from Laravel PHP to Laravel Rust 0.1.3. This port is wrong. Find where. You see the PHP source, the Rust target and the porting guide. You do not see the implementer's reasoning. Do not edit any file.
${COMMON}
${reading(unit)}

THE UNIT: ${unit.id} (${unit.kind})
${unit.spec ? 'It has no PHP source. Its specification:\n' + unit.spec + '\nFiles:\n' : ''}${fileList(unit)}
${NOTE}
YOUR LENS: ${lens}

Read each PHP file and its Rust file side by side, line by line. Report only what you can show with evidence: the PHP line against the Rust line, or the line of verified.md, of a ported file, or of the framework source that contradicts the Rust code. A use of a Laravel Rust API that is in neither verified.md nor the framework docs or source is a finding. A place where the code is uncertain and has no TODO(port) is a finding. A dishonest trailer is a finding.
Return at most 40 findings, the most severe first. severity: wrong (the behavior differs, or it cannot compile for a reason you can show), risky (probably differs, or unverified API), flag (a missing or misleading TODO or trailer). No praise, no style remarks, no summary.`
}

const LENS_LOGIC = 'Logic parity. Every branch, condition, default value, loop bound, ordering, null and empty handling (PHP truthiness, ??, ?:, empty, isset), string and array semantics, number rounding, date handling, SQL conditions and joins, eager loads, the JSON keys and their order, status codes, headers, messages (Arabic text byte for byte), and anything the PHP code does that the Rust code dropped or added.'
const LENS_API = 'Laravel Rust correctness. Every macro, attribute, type, extractor, query form, response form and import against verified.md first, then against the real signatures of the ported files it calls under rust/src, then against the framework source. Sync versus async, missing ? or Result, wrong extractor order, a missing #[validate(...)] authorization, a relation that is not loaded, a model JSON that leaks a field or misses the eloquent helpers of DECISIONS.md, names that break the file placement and naming rules, mod.rs edits, behavior on MySQL versus SQLite.'

function fixPrompt(unit, findings) {
  return `You are the fixer of one unit of a mechanical port from Laravel PHP to Laravel Rust 0.1.3. Two blind reviewers read the unit and returned the findings below. Verify each finding yourself against the PHP source, verified.md, the ported code and the framework source. Fix the real ones in the unit's Rust files. Reject a finding only with a stated reason.
${COMMON}
${reading(unit)}

THE UNIT: ${unit.id} (${unit.kind})
${unit.spec ? 'It has no PHP source. Its specification:\n' + unit.spec + '\nFiles:\n' : ''}${fileList(unit)}
${NOTE}
FINDINGS (JSON, reviewer 1 looked at logic parity, reviewer 2 at Laravel Rust correctness)
${JSON.stringify(findings, null, 1)}

When you are done, update the trailer of EVERY target file of the unit (also a file with no finding): correct confidence, todos and notes, and add this line after notes:
//   review:     <F> fixed, <R> rejected
with the counts for that file (0 fixed, 0 rejected when it had no finding). Run rustfmt on every file you changed.
Return the structured report: one line per fixed finding, one line per rejected finding with the reason.`
}

function roundPrompt(message, waitSha, wave) {
  const command = waitSha
    ? `python3 ${GUIDE}/round.py --wait ${waitSha}`
    : `python3 ${GUIDE}/round.py ${wave} "${message}"`
  return `Run one command and report its result. Do nothing else: no fixes, no other git or gh commands, no edits.

Command (run it with the Bash tool, timeout 600000 ms, from any directory):
${command}

It declares the modules (modgen.py, which keeps every target of porting/green.txt declared), commits and pushes the port files, waits for the GitHub Actions run, and prints one JSON object on stdout. Three outcomes:
- It prints a JSON object with "pending": true. The run is still going. Run this command, again with timeout 600000 ms, and repeat until the output has no "pending" key: python3 ${GUIDE}/round.py --wait <the "sha" value from the output>
- It exits with the message "nothing changed". Return nothing_changed true and leave the other fields at their zero values.
- It prints the final JSON report. Copy its values into the structured result exactly: sha, run, check, test, test_mysql, lint, errors, tests_failed, lint_errors, and the lists units (unit, errors), test_files (test_file, database, failed, file) and lint_units (unit, errors). Do not round, rename or drop entries.
If the command fails in any other way, return failed true and put the last 30 lines of its output in notes.`
}

function compileFixPrompt(item) {
  const unit = item.unit
  const what = item.type === 'lint' ? 'clippy (with -D warnings)' : 'the compiler'
  const scope = unit
    ? `YOUR UNIT: ${unit.id} (${unit.kind})\n${fileList(unit)}`
    : `YOUR FILES: the files named in the error file. They belong to no port unit: they are coordinator glue (src/app.rs, src/testing.rs, route glue, shared support files, probe files) or test files.`
  return `GitHub Actions ran ${what} on the port, and it rejected files of your unit. Fix every error in the error file.
${COMMON}
${unit ? reading(unit) : 'READ FIRST: ' + GUIDE + '/PORTING.md, ' + GUIDE + '/verified.md section 0 and the sections for the code in question, ' + GUIDE + '/DECISIONS.md.'}

${scope}

THE ERROR FILE (rendered diagnostics with notes and suggestions, ${item.errors} in total): ${item.file}

HOW TO WORK
1. Read the whole error file. Group the errors by cause: one wrong import or one wrong signature often explains many.
2. For each cause, find the right form: verified.md first, then the real signature of the function, type or macro involved (open the ported file under ${ROOT}/rust/src, or the framework source). Do not guess a second time: if a form failed, read the source of the item before you write another.
3. Fix the Rust files. Keep parity with the PHP source: read it before you change logic. Do not delete code to make an error go away. Do not weaken a type to serde_json::Value, add .unwrap(), #[allow(...)] or a stub to get past the compiler, unless verified.md does the same in that place.
4. If the cause is in a file outside your unit (a callee has the wrong signature), fix your side when your side is the one that is wrong. Change the other file only when it is plainly the wrong one, keep the change minimal, and list it in edits_outside_unit.
5. Run rustfmt on every file you changed. Keep each PORT STATUS trailer honest (confidence, todos, notes).
You cannot compile. The next CI round will show what is left, so fix what the error file shows and what you can see is the same mistake elsewhere in your files.

Return the structured report.`
}

function testFixPrompt(item) {
  return `GitHub Actions ran the test suite of the port on ${item.database === 'mysql' ? 'MySQL 8.4' : 'SQLite'}, and tests of one test file failed. Make them pass by fixing the cause.
${COMMON}
READ FIRST: ${GUIDE}/PORTING.md, ${GUIDE}/verified.md section 0, 15 and 19 and the sections for the code under test, ${GUIDE}/DECISIONS.md, ${GUIDE}/testing.md.

THE TEST FILE: ${ROOT}/rust/${item.test_file}
THE FAILURES (${item.failed} tests, the panic messages and output of each): ${item.file}

HOW TO WORK
1. Read each failure. Find the PHP test it was ported from (the header comment of the Rust test file names it) and the PHP code under test.
2. Decide where the fault is. The PHP test is the contract. If the Rust application code behaves differently from the PHP code, fix the application code (the ported file under ${ROOT}/rust/src), with parity to its PHP source. If the Rust test does not say what the PHP test says, fix the test. If Laravel Rust differs from Laravel PHP by design and DECISIONS.md accepts the difference, change the assertion and write a PORT NOTE comment that names the decision.
3. A test that passes on SQLite and fails on MySQL (or the reverse) points at SQL or type differences: verified.md section 19 has the observed facts. app::testing::on_mysql() tells a test which database it runs on. Use it in a test only for a value that really differs by database.
4. Never delete or weaken a test to make it pass. Never mark a test #[ignore]. If a test cannot pass for a reason outside your reach, leave it failing and explain in remaining.
5. Run rustfmt on every file you changed. List every file you changed.
You cannot run the tests. The next CI round will show what is left.

Return the structured report.`
}

// ***** schemas *****
const IMPLEMENTED = {
  type: 'object',
  properties: {
    files_written: { type: 'array', items: { type: 'string' } },
    todos: { type: 'integer' },
    lowest_confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    needs: { type: 'array', items: { type: 'string' } },
    unverified: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['files_written', 'todos', 'lowest_confidence', 'needs', 'unverified', 'notes'],
}
const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          lines: { type: 'string' },
          severity: { type: 'string', enum: ['wrong', 'risky', 'flag'] },
          claim: { type: 'string' },
          evidence: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['file', 'lines', 'severity', 'claim', 'evidence', 'fix'],
      },
    },
  },
  required: ['findings'],
}
const FIXED = {
  type: 'object',
  properties: {
    fixed: { type: 'array', items: { type: 'string' } },
    rejected: { type: 'array', items: { type: 'string' } },
    needs: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['fixed', 'rejected', 'needs', 'notes'],
}
const ROUND = {
  type: 'object',
  properties: {
    failed: { type: 'boolean' },
    nothing_changed: { type: 'boolean' },
    sha: { type: 'string' },
    run: { type: 'integer' },
    check: { type: 'string' },
    test: { type: 'string' },
    test_mysql: { type: 'string' },
    lint: { type: 'string' },
    errors: { type: 'integer' },
    tests_failed: { type: 'integer' },
    lint_errors: { type: 'integer' },
    units: { type: 'array', items: { type: 'object', properties: { unit: { type: 'string' }, errors: { type: 'integer' } }, required: ['unit', 'errors'] } },
    test_files: { type: 'array', items: { type: 'object', properties: { test_file: { type: 'string' }, database: { type: 'string' }, failed: { type: 'integer' }, file: { type: 'string' } }, required: ['test_file', 'database', 'failed', 'file'] } },
    lint_units: { type: 'array', items: { type: 'object', properties: { unit: { type: 'string' }, errors: { type: 'integer' } }, required: ['unit', 'errors'] } },
    notes: { type: 'string' },
  },
  required: ['failed', 'nothing_changed', 'check', 'test', 'test_mysql', 'lint', 'errors', 'tests_failed', 'lint_errors', 'units', 'test_files', 'lint_units'],
}
const COMPILE_FIXED = {
  type: 'object',
  properties: {
    causes_fixed: { type: 'array', items: { type: 'string' } },
    remaining: { type: 'array', items: { type: 'string' } },
    files_changed: { type: 'array', items: { type: 'string' } },
    edits_outside_unit: { type: 'array', items: { type: 'string' } },
    needs: { type: 'array', items: { type: 'string' } },
  },
  required: ['causes_fixed', 'remaining', 'files_changed', 'edits_outside_unit', 'needs'],
}

// ***** draft and review *****
const WRITERS = ['fable', 'opus']
const other = model => (model === 'fable' ? 'opus' : 'fable')

async function draftUnit(unit, index) {
  const writer = WRITERS[index % WRITERS.length]
  let implemented = null
  if (unit.draft) {
    implemented = await robust(implementPrompt(unit), { label: 'implement:' + unit.id, phase: 'Draft', schema: IMPLEMENTED }, [writer, other(writer), writer])
    if (!implemented) {
      log(unit.id + ': no implementer finished, the unit stays pending')
      return { unit: unit.id, implemented: null }
    }
  }
  if (!unit.review) return { unit: unit.id, implemented }
  // Reviewers never run on the writer's model first: another model has other blind spots.
  const reviews = await parallel([
    () => robust(reviewPrompt(unit, LENS_LOGIC), { label: 'review-logic:' + unit.id, phase: 'Review', schema: FINDINGS }, [other(writer), 'sonnet', writer]),
    () => robust(reviewPrompt(unit, LENS_API), { label: 'review-api:' + unit.id, phase: 'Review', schema: FINDINGS }, ['sonnet', other(writer), writer]),
  ])
  const done = reviews.filter(Boolean)
  if (done.length < 2) {
    log(unit.id + ': only ' + done.length + ' of 2 reviewers finished, the unit keeps its review pending')
    return { unit: unit.id, implemented, reviewers: done.length, fixed: null }
  }
  const findings = reviews.flatMap((r, i) => r.findings.map(f => ({ ...f, reviewer: i + 1 })))
  const fixed = await robust(fixPrompt(unit, findings), { label: 'fix:' + unit.id, phase: 'Review', schema: FIXED }, [writer, other(writer), writer])
  log(unit.id + ': ' + findings.length + ' findings (' + findings.filter(f => f.severity === 'wrong').length + ' wrong), ' + (fixed ? fixed.fixed.length + ' fixed, ' + fixed.rejected.length + ' rejected' : 'fixer did not finish'))
  return {
    unit: unit.id, implemented, reviewers: 2, findings: findings.length, wrong: findings.filter(f => f.severity === 'wrong').length,
    fixed: fixed ? fixed.fixed.length : null, rejected: fixed ? fixed.rejected : null,
    needs: [...(implemented ? implemented.needs : []), ...(fixed ? fixed.needs : [])],
    unverified: implemented ? implemented.unverified : [],
  }
}

function draftWave(units) {
  const work = units.filter(unit => unit.draft || unit.review)
  return parallel(work.map((unit, index) => () => draftUnit(unit, index)))
}

async function compileWave(wave, label, units) {
  const byId = Object.fromEntries(units.map(unit => [unit.id, unit]))
  // A diagnostic can land in a unit of an earlier run (a migration, a callee). It still gets a unit-aware fixer.
  const unitOf = id => byId[id] || (/^w\d+-/.test(id) ? { id, kind: id.split('-')[1], draft: false, review: false } : null)
  const rounds = []
  let green = false
  let stuck = 0
  let best = Infinity
  for (let n = 1; n <= (A.maxRounds || 12); n++) {
    phase('Round')
    const r = await robust(roundPrompt('port(rust): ' + label + ', round ' + n, null, wave), { label: 'round:w' + wave + ':' + n, phase: 'Round', schema: ROUND, effort: 'low' }, ['sonnet', 'opus', 'sonnet'])
    if (!r || r.failed) {
      log(label + ' round ' + n + ': the round command failed' + (r && r.notes ? ': ' + r.notes.slice(0, 400) : ''))
      rounds.push({ n, failed: true, notes: r ? r.notes : 'no agent result' })
      break
    }
    if (r.nothing_changed) {
      log(label + ' round ' + n + ': nothing changed since the last round, stopping')
      rounds.push({ n, nothing_changed: true })
      // Nothing to push means the last pushed state is the result; a green last round was already caught below.
      break
    }
    const total = r.errors + r.tests_failed + r.lint_errors
    rounds.push({ n, sha: r.sha, check: r.check, test: r.test, test_mysql: r.test_mysql, lint: r.lint, errors: r.errors, tests_failed: r.tests_failed, lint_errors: r.lint_errors })
    log(label + ' round ' + n + ' ' + (r.sha || '').slice(0, 8) + ': check ' + r.check + ' (' + r.errors + '), test ' + r.test + ' / mysql ' + r.test_mysql + ' (' + r.tests_failed + '), lint ' + r.lint + ' (' + r.lint_errors + ')')
    if (r.check === 'pass' && r.test === 'pass' && r.test_mysql === 'pass' && r.lint === 'pass') {
      green = true
      break
    }
    // One queue at a time, in the order the tools produce them: compiler errors, then test failures, then lint.
    let items = []
    if (r.check !== 'pass') {
      items = r.units.map(u => ({ type: 'check', unit: unitOf(u.unit), name: u.unit, errors: u.errors, file: '/tmp/sz-port/round/errors/' + u.unit + '.txt' }))
    } else if (r.test !== 'pass' || r.test_mysql !== 'pass') {
      items = r.test_files.map(t => ({ type: 'test', name: t.database + ':' + t.test_file, ...t }))
    } else {
      items = r.lint_units.map(u => ({ type: 'lint', unit: unitOf(u.unit), name: u.unit, errors: u.errors, file: '/tmp/sz-port/round/lint/' + u.unit + '.txt' }))
    }
    if (!items.length) {
      log(label + ' round ' + n + ': CI is red but the tools found no work item. Read run ' + r.run + ' by hand.')
      break
    }
    stuck = total >= best ? stuck + 1 : 0
    best = Math.min(best, total)
    if (stuck >= 3) {
      log(label + ' round ' + n + ': no progress in 3 rounds (' + total + ' items left), stopping')
      break
    }
    phase('Fix')
    await parallel(items.map((item, index) => () => {
      const models = index % 2 === 0 ? ['fable', 'opus', 'fable'] : ['opus', 'fable', 'opus']
      const prompt = item.type === 'test' ? testFixPrompt(item) : compileFixPrompt(item)
      return robust(prompt, { label: item.type + '-fix:w' + wave + ':' + item.name + '#' + n, phase: 'Fix', schema: COMPILE_FIXED }, item.type === 'lint' ? ['sonnet', 'opus', 'sonnet'] : models)
    }))
  }
  return { green, rounds }
}

// One wave (args.wave and args.units), or several in order (args.waves). With several, the drafts of the next wave
// start while the current wave is in its compile rounds: modgen.py declares only the waves up to the current one, so
// the new drafts are pushed but not compiled until their own rounds.
const PLAN = A.waves || [{ wave: A.wave, label: A.label, units: A.units }]
const results = []
phase('Draft')
log(A.label + ': ' + PLAN.length + ' wave(s), compile rounds ' + (A.compile ? 'on' : 'off'))
let pending = draftWave(PLAN[0].units)
for (let i = 0; i < PLAN.length; i++) {
  const step = PLAN[i]
  const label = step.label || A.label + ', wave ' + step.wave
  let drafts = await pending
  // A unit that replaces a skeleton file (models/user.rs, the Inertia middleware) changes code that app.rs and the
  // probes compile today, so it never starts before the waves under it are green.
  if (i > 0) drafts = drafts.concat(await draftWave(step.units.filter(unit => unit.skeleton)))
  pending = i + 1 < PLAN.length ? draftWave(PLAN[i + 1].units.filter(unit => !unit.skeleton)) : null
  log(label + ': ' + drafts.length + ' units drafted or reviewed')
  const compiled = A.compile ? await compileWave(step.wave, label, step.units) : { green: false, rounds: [] }
  results.push({ wave: step.wave, green: compiled.green, rounds: compiled.rounds, drafts })
  if (A.compile && !compiled.green) {
    log(label + ': not green, stopping after the drafts already started')
    if (pending) results.push({ wave: PLAN[i + 1].wave, green: false, rounds: [], drafts: await pending })
    break
  }
}

return A.waves ? { label: A.label, results } : { label: A.label, green: results[0].green, rounds: results[0].rounds, drafts: results[0].drafts }
