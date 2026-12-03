import test from "node:test";
import assert from "node:assert/strict";
import { toPublicAnswer } from "../apps/web/src/lib/server/public-response.mjs";

const full = {
  answer: "Excerpt text. [cfpb-29]",
  disposition: "answer",
  output_mode: "source_excerpts",
  answer_origin: "retrieved_source_text",
  generation_attempts: 0,
  warnings: ["Source wording copied exactly."],
  excerpt_policy_version: "source-excerpts-v3-publisher",
  focus_policy_version: "excerpt-focus-v3-publisher-scope",
  focus_check_applied: true,
  focus_diagnostics: { checked_units: 3, rejected_units: 1 },
  selected_units: [{ unit_id: "abc", source_id: "cfpb-29", score: 0.5 }],
  sources: [{ id: "cfpb-29", title: "Title", url: "https://www.consumerfinance.gov/ask-cfpb/x-en-29/",
    quote: "Excerpt text.", cited: true, chunk_id: "cfpb-29-chunk-000", score: 0.5 }]
};

test("the public answer keeps only the fields the page renders", () => {
  assert.deepEqual(toPublicAnswer(full), {
    answer: full.answer,
    disposition: "answer",
    output_mode: "source_excerpts",
    warnings: full.warnings,
    sources: [{ id: "cfpb-29", title: "Title", url: full.sources[0].url, quote: "Excerpt text.", cited: true }]
  });
});

test("optional fields stay absent when the responder omits them", () => {
  const limited = { answer: "No excerpt.", disposition: "evidence_limited", sources: [], selected_units: [] };
  assert.deepEqual(toPublicAnswer(limited), { answer: "No excerpt.", disposition: "evidence_limited", sources: [] });
});

test("the input is not modified", () => {
  const copy = structuredClone(full);
  toPublicAnswer(full);
  assert.deepEqual(full, copy);
});

test("a small-talk reply keeps its help flag and drops its diagnostics", () => {
  const help = { answer: "Hi! FinCite answers general questions.", disposition: "evidence_limited", output_mode: "source_excerpts",
    answer_origin: "fixed_help_message", reply_kind: "help", warnings: [], sources: [],
    small_talk: { version: "small-talk-v1", kind: "greeting" }, selected_units: [] };
  assert.deepEqual(toPublicAnswer(help), { answer: help.answer, disposition: "evidence_limited", output_mode: "source_excerpts",
    warnings: [], reply_kind: "help", sources: [] });
});
