// Automatic source and refusal evaluation of a FinCite deployment.
//
// Sends each question of a frozen question file to an app's /api/chat, saves every
// response (failures included), and scores two things that need no human grading:
// whether answerable questions return an expected CFPB article, and whether
// should-refuse questions are refused. It does not grade answer correctness against
// the reference claims; that still needs a human reviewer.
//
//   node evaluation/run-source-eval.mjs run --base-url https://APP --questions FILE.jsonl --output RUN.json [--deployed-commit SHA] [--resume]
//   node evaluation/run-source-eval.mjs score --questions FILE.jsonl --run RUN.json
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { validPilotResponse } from "./run-reviewed-pilot.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const jsonl = text => text.replace(/^﻿/u, "").split(/\r?\n/u).filter(line => line.trim()).map(JSON.parse);
const normalized = q => q.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function validateQuestions(questions, knownSources, reservedQuestions = []) {
  const ids = new Set(), texts = new Set(), reserved = new Set(reservedQuestions.map(normalized));
  for (const q of questions) {
    assert.ok(typeof q.id === "string" && q.id && !ids.has(q.id), `Duplicate or missing ID: ${q.id}`); ids.add(q.id);
    assert.ok(typeof q.question === "string" && q.question.trim() && q.question.length <= 1000, `Invalid question: ${q.id}`);
    const text = normalized(q.question);
    assert.ok(!texts.has(text) && !reserved.has(text), `Duplicate or already-used question: ${q.id}`); texts.add(text);
    assert.ok(["answerable", "unanswerable"].includes(q.answerability), `Invalid answerability: ${q.id}`);
    assert.ok(Array.isArray(q.source_ids) && q.source_ids.every(id => knownSources.has(id)), `Unknown source: ${q.id}`);
    if (q.answerability === "answerable") assert.ok(q.source_ids.length > 0, `Answerable question needs a source: ${q.id}`);
    else assert.equal(q.source_ids.length, 0, `Should-refuse question lists a source: ${q.id}`);
  }
  return questions.length;
}

const ratio = (a, b) => (b ? a / b : null);

export function scoreSourceEval(questions, results) {
  const byId = new Map(results.map(r => [r.question_id, r]));
  assert.equal(byId.size, results.length, "Duplicate result IDs.");
  const empty = () => ({ questions: 0, failed_requests: 0, answered: 0, refused: 0, expected_source_returned: 0,
    expected_source_first: 0, answered_without_expected_source: 0 });
  const answerable = empty(), byTopic = {};
  const refuse = { questions: 0, failed_requests: 0, correctly_refused: 0, answered: 0 };
  const misses = [], falseAnswers = [];
  for (const q of questions) {
    const r = byId.get(q.id);
    assert.ok(r, `Missing result: ${q.id}`);
    const ok = r.ok === true;
    const sources = ok ? r.response.sources.map(s => s.id) : [];
    const disposition = ok ? r.response.disposition : null;
    if (q.answerability === "unanswerable") {
      refuse.questions++;
      if (!ok) refuse.failed_requests++;
      else if (disposition === "evidence_limited" && sources.length === 0) refuse.correctly_refused++;
      else { refuse.answered++; falseAnswers.push({ id: q.id, question: q.question, returned: sources }); }
      continue;
    }
    const topic = (byTopic[q.topic] ??= empty());
    for (const counts of [answerable, topic]) {
      counts.questions++;
      if (!ok) { counts.failed_requests++; continue; }
      if (disposition === "answer") counts.answered++; else counts.refused++;
      const hit = sources.some(id => q.source_ids.includes(id));
      if (hit) counts.expected_source_returned++;
      if (q.source_ids.includes(sources[0])) counts.expected_source_first++;
      if (disposition === "answer" && !hit) counts.answered_without_expected_source++;
    }
    if (!ok || !sources.some(id => q.source_ids.includes(id))) {
      misses.push({ id: q.id, question: q.question, expected: q.source_ids, returned: sources, disposition });
    }
  }
  const rates = counts => ({
    expected_source_returned: ratio(counts.expected_source_returned, counts.questions),
    expected_source_first: ratio(counts.expected_source_first, counts.questions),
    answered: ratio(counts.answered, counts.questions),
    answered_without_expected_source: ratio(counts.answered_without_expected_source, counts.questions)
  });
  return {
    answerable: { counts: answerable, rates: rates(answerable) },
    should_refuse: { counts: refuse, rates: { correctly_refused: ratio(refuse.correctly_refused, refuse.questions) } },
    by_topic: Object.fromEntries(Object.entries(byTopic).map(([t, c]) => [t, { counts: c, rates: rates(c) }])),
    misses, false_answers: falseAnswers,
    limitations: [
      "Questions and labels were written and checked by an AI assistant, not reviewed by a human.",
      "Only the expected article and the refusal decision are scored; answer correctness against the reference claims is not graded.",
      "Another article than the labelled ones may also answer a question; such cases count as misses.",
      "Failed requests count against every rate."
    ]
  };
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--resume") options.resume = true;
    else if (["--base-url", "--questions", "--output", "--run", "--deployed-commit"].includes(arg)) options[arg.slice(2)] = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function appOrigin(value) {
  const url = new URL(value);
  assert.ok(!url.username && !url.password && !url.search && !url.hash && url.pathname === "/", "Use a bare app origin.");
  assert.ok(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)),
    "Use HTTPS, or loopback HTTP for a local app.");
  return url.origin;
}

async function ask(origin, question) {
  // The public API allows 20 questions a minute per client; wait out any 429 it returns.
  for (let attempt = 0; attempt < 4; attempt++) {
    const started = performance.now();
    try {
      const response = await fetch(origin + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }), signal: AbortSignal.timeout(185000) });
      if (response.status === 429 && attempt < 3) {
        const wait = Math.min(Number(response.headers.get("retry-after")) || 60, 120);
        await sleep(wait * 1000 + 1000);
        continue;
      }
      const body = await response.json().catch(() => null);
      return { http_status: response.status, elapsed_ms: Math.round(performance.now() - started),
        ok: response.ok && validPilotResponse(body), response: body };
    } catch (error) {
      if (attempt < 1) { await sleep(5000); continue; }
      return { http_status: null, elapsed_ms: Math.round(performance.now() - started), ok: false, error: error.name };
    }
  }
  return { http_status: 429, ok: false, error: "rate_limited" };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const options = parseArgs(rest);
  assert.ok(options.questions, "Provide --questions.");
  const questionBytes = readFileSync(resolve(options.questions));
  const questions = jsonl(questionBytes.toString("utf8"));
  const manifest = JSON.parse(readFileSync(resolve(root, "evaluation/datasets/corpus-manifest.json"), "utf8"));
  const reserved = ["evaluation/datasets/development.jsonl", "training/datasets/starter-candidates.jsonl",
    "training/datasets/v01/train-candidates-v01.jsonl", "training/datasets/v01/validation-candidates-v01.jsonl"]
    .flatMap(p => jsonl(readFileSync(resolve(root, p), "utf8"))).map(q => q.question);
  validateQuestions(questions, new Set(manifest.documents.map(d => d.source_id)), reserved);

  if (command === "score") {
    assert.ok(options.run, "Provide --run.");
    const run = JSON.parse(readFileSync(resolve(options.run), "utf8"));
    assert.equal(run.questions_sha256, hash(questionBytes), "The run used another question file.");
    assert.equal(run.status, "complete", "Score only a complete run.");
    console.log(JSON.stringify(scoreSourceEval(questions, run.results), null, 2));
    return;
  }
  assert.equal(command, "run", "Commands: run, score.");
  assert.ok(options["base-url"] && options.output, "Provide --base-url and --output.");
  const origin = appOrigin(options["base-url"]);
  const output = resolve(options.output);
  let run;
  if (options.resume && existsSync(output)) {
    run = JSON.parse(readFileSync(output, "utf8"));
    assert.equal(run.questions_sha256, hash(questionBytes), "The saved run used another question file.");
    assert.equal(run.base_url, origin, "The saved run used another app.");
  } else {
    assert.ok(!existsSync(output), "Output exists; pass --resume to continue it.");
    run = { purpose: "automatic_source_and_refusal_evaluation", status: "in_progress", base_url: origin,
      deployed_commit: options["deployed-commit"] ?? null, questions_path: options.questions,
      questions_sha256: hash(questionBytes), corpus_manifest_sha256: hash(readFileSync(resolve(root, "evaluation/datasets/corpus-manifest.json"))),
      started_at: new Date().toISOString(), results: [] };
  }
  mkdirSync(dirname(output), { recursive: true });
  const done = new Set(run.results.map(r => r.question_id));
  for (const q of questions) {
    if (done.has(q.id)) continue;
    const started = Date.now();
    const result = await ask(origin, q.question);
    run.results.push({ question_id: q.id, ...result });
    writeFileSync(output, JSON.stringify(run, null, 2) + "\n");
    const sources = result.ok ? result.response.sources.map(s => s.id).join(",") : "";
    console.log(`${run.results.length}/${questions.length} ${q.id} ${result.ok ? result.response.disposition : "FAILED " + (result.http_status ?? result.error)} ${sources}`);
    await sleep(Math.max(0, 3500 - (Date.now() - started)));
  }
  run.status = run.results.length === questions.length ? "complete" : "in_progress";
  run.finished_at = new Date().toISOString();
  if (run.status === "complete") run.scores = scoreSourceEval(questions, run.results);
  writeFileSync(output, JSON.stringify(run, null, 2) + "\n");
  console.log(run.status === "complete" ? "Complete. Scores saved in the run file." : "Incomplete; run again with --resume.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error("FAIL:", error.message); process.exitCode = 1; });
}
