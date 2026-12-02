import test from "node:test";
import assert from "node:assert/strict";
import { validateQuestions, scoreSourceEval } from "./run-source-eval.mjs";

const known = new Set(["cfpb-1", "cfpb-2", "cfpb-3"]);
const q = (id, answerability, source_ids, topic = "credit_cards") => ({ id, question: `Question ${id}?`, answerability, source_ids, topic });
const answer = (...ids) => ({ ok: true, response: { disposition: "answer", answer: "x", sources: ids.map(id => ({ id })) } });
const limited = () => ({ ok: true, response: { disposition: "evidence_limited", answer: "x", sources: [] } });

test("question validation rejects unknown sources, missing sources and reused questions", () => {
  assert.equal(validateQuestions([q("a", "answerable", ["cfpb-1"]), q("b", "unanswerable", [])], known), 2);
  assert.throws(() => validateQuestions([q("a", "answerable", ["cfpb-9"])], known), /Unknown source/);
  assert.throws(() => validateQuestions([q("a", "answerable", [])], known), /needs a source/);
  assert.throws(() => validateQuestions([q("a", "unanswerable", ["cfpb-1"])], known), /lists a source/);
  assert.throws(() => validateQuestions([q("a", "answerable", ["cfpb-1"])], known, ["question A"]), /already-used/);
  assert.throws(() => validateQuestions([q("a", "answerable", ["cfpb-1"]), q("a", "answerable", ["cfpb-2"])], known), /Duplicate/);
});

test("answerable questions count hits, first-place hits and confident misses", () => {
  const questions = [q("a", "answerable", ["cfpb-1"]), q("b", "answerable", ["cfpb-2"]), q("c", "answerable", ["cfpb-3"]),
    q("d", "answerable", ["cfpb-1"], "debt_collection")];
  const results = [
    { question_id: "a", ...answer("cfpb-1") },
    { question_id: "b", ...answer("cfpb-1", "cfpb-2") },
    { question_id: "c", ...answer("cfpb-1") },
    { question_id: "d", ...limited() }
  ];
  const s = scoreSourceEval(questions, results);
  assert.deepEqual(s.answerable.counts, { questions: 4, failed_requests: 0, answered: 3, refused: 1,
    expected_source_returned: 2, expected_source_first: 1, answered_without_expected_source: 1 });
  assert.equal(s.answerable.rates.expected_source_returned, 0.5);
  assert.equal(s.by_topic.debt_collection.counts.refused, 1);
  assert.deepEqual(s.misses.map(m => m.id), ["c", "d"]);
});

test("should-refuse questions pass only when nothing is shown, and failures count against both groups", () => {
  const questions = [q("r1", "unanswerable", []), q("r2", "unanswerable", []), q("r3", "unanswerable", []), q("a", "answerable", ["cfpb-1"])];
  const results = [
    { question_id: "r1", ...limited() },
    { question_id: "r2", ...answer("cfpb-2") },
    { question_id: "r3", ok: false, http_status: 503 },
    { question_id: "a", ok: false, http_status: null, error: "TimeoutError" }
  ];
  const s = scoreSourceEval(questions, results);
  assert.deepEqual(s.should_refuse.counts, { questions: 3, failed_requests: 1, correctly_refused: 1, answered: 1 });
  assert.equal(s.should_refuse.rates.correctly_refused, 1 / 3);
  assert.equal(s.answerable.counts.failed_requests, 1);
  assert.equal(s.answerable.rates.expected_source_returned, 0);
  assert.deepEqual(s.false_answers.map(f => f.id), ["r2"]);
});

test("a missing result is refused rather than scored", () => {
  assert.throws(() => scoreSourceEval([q("a", "answerable", ["cfpb-1"])], []), /Missing result/);
});
