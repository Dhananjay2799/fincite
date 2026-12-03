import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detectSmallTalk, SMALL_TALK_VERSION } from "./small-talk.mjs";
import { answerWithExcerpts } from "./source-excerpts.mjs";
import { buildEvidenceUnits } from "./evidence-units.mjs";

test("greetings, thanks and questions about FinCite are small talk", () => {
  for (const q of ["How are you?", "hi", "Hello!", "hey there", "Hi, how are you doing today?", "Good morning",
    "what's up", "test", "Hello FinCite"]) assert.equal(detectSmallTalk(q), "greeting", q);
  for (const q of ["What can you do?", "Who are you?", "help", "Hi! What is FinCite?", "how does this work",
    "What can I ask?", "Are you a bot?", "What is this site?"]) assert.equal(detectSmallTalk(q), "about", q);
  for (const q of ["Thanks!", "thank you so much", "thanks, bye", "Goodbye"]) {
    assert.equal(detectSmallTalk(q), "thanks", q);
  }
});

test("a real question is never small talk, even after a greeting", () => {
  for (const q of ["Hi, can a debt collector call me at work?", "Hello, what is a credit card grace period?",
    "What is this fee on my credit card statement?", "Help me understand my credit report",
    "How are credit scores calculated?", "Thanks to a late payment my score dropped. What can I do?",
    "What can I do if a debt collector calls me at work?", "Who are the three credit bureaus?",
    "What is a credit freeze?", "Is this a scam?"]) assert.equal(detectSmallTalk(q), null, q);
});

test("no question from the repository's question sets is small talk", () => {
  const files = ["evaluation/datasets/development.jsonl", "evaluation/datasets/fresh-candidates-v1.jsonl",
    "evaluation/datasets/source-eval-v1.jsonl", "evaluation/datasets/source-eval-v2.jsonl"];
  let checked = 0;
  for (const file of files) {
    for (const line of readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split("\n").filter(Boolean)) {
      const { question } = JSON.parse(line);
      assert.equal(detectSmallTalk(question), null, question);
      checked++;
    }
  }
  assert.ok(checked >= 200);
});

test("small talk gets a fixed help reply without searching", async () => {
  let searched = false;
  const result = await answerWithExcerpts("How are you?", {
    retrieve: async () => { searched = true; return []; }, buildUnits: buildEvidenceUnits, rank: async () => [] });
  assert.equal(searched, false);
  assert.equal(result.disposition, "evidence_limited");
  assert.equal(result.reply_kind, "help");
  assert.equal(result.answer_origin, "fixed_help_message");
  assert.deepEqual(result.sources, []);
  assert.deepEqual(result.warnings, []);
  assert.match(result.answer, /credit cards, credit reports and debt collection/u);
  assert.deepEqual(result.small_talk, { version: SMALL_TALK_VERSION, kind: "greeting" });
  assert.equal(result.question_scope, null);
});

test("invalid questions are refused", () => {
  assert.throws(() => detectSmallTalk(""), /Invalid question/u);
  assert.throws(() => detectSmallTalk(null), /Invalid question/u);
});
