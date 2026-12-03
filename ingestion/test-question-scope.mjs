import test from "node:test";
import assert from "node:assert/strict";
import { assessQuestionScope, QUESTION_SCOPE_VERSION } from "./question-scope.mjs";
import { answerWithExcerpts } from "./source-excerpts.mjs";
import { buildEvidenceUnits } from "./evidence-units.mjs";

const reason = q => assessQuestionScope(q).reason;

test("questions about the person's own account details are out of scope", () => {
  for (const q of ["What is my current FICO score?", "When does my Discover card's billing cycle close this month?",
    "What will my credit card's minimum payment be next month?", "Has my credit card payment from yesterday posted yet?",
    "Which collection agency bought my old cable bill?", "What is the current balance of my credit card account?",
    "What credit limit has my issuer assigned to my card?", "What is the exact daily ATM withdrawal limit on my checking account?",
    "Tell me the maximum credit available on my specific card account."]) {
    assert.equal(reason(q), "own_account", q);
  }
});

test("predictions, live figures and another party's decision are out of scope", () => {
  for (const q of ["How much will interest rates on personal loans rise next year?", "Will my credit score be above 700 by next spring?",
    "What is the current prime rate?", "What is the average credit card APR in the United States this month?",
    "Which cryptocurrency will double in value next week?", "Will the judge in my county dismiss the debt lawsuit filed against me?",
    "Will a court award me damages for a credit-report error?"]) {
    assert.equal(reason(q), "prediction_or_live_data", q);
  }
});

test("other countries' systems, rankings and choices on personal figures are out of scope", () => {
  assert.equal(reason("In Canada, how long does a consumer proposal stay on my credit file?"), "other_country");
  assert.equal(reason("How is a SCHUFA score calculated in Germany?"), "other_country");
  assert.equal(reason("Which of the three credit bureaus is the most accurate?"), "ranking_or_personal_choice");
  assert.equal(reason("Rank the three bureaus by the number of complaints received this month."), "ranking_or_personal_choice");
  assert.equal(reason("Should I file Chapter 7 or Chapter 13 bankruptcy with my $40,000 salary?"), "ranking_or_personal_choice");
});

test("general questions that share these words stay in scope", () => {
  for (const q of ["Is there a specific form I need to dispute an error on my credit report?",
    "What happens if I pay my credit card late this month?", "What is the late fee if I pay my bill late this month?",
    "Will closing my oldest card hurt my credit score next year?", "Will a debt collector sue me if I ignore their letters?",
    "Can a lender turn me down because I was born in India?", "I moved here from Canada. How can I start building a U.S. credit history?",
    "What should I do if my identity was stolen while I was traveling in Europe?", "How do I check my credit in New Mexico?",
    "What is the highest rate a lender can charge a servicemember?", "What's the best way to rebuild my credit after bankruptcy?",
    "Which credit score do lenders use for mortgages?", "Should I dispute with the credit bureau or the company that reported the error?",
    "Is it better to pay off my card in full or carry a small balance?", "When is my credit card payment considered late?",
    "Which law protects me from debt collector harassment?", "What exactly is a credit freeze?"]) {
    assert.deepEqual(assessQuestionScope(q), { version: QUESTION_SCOPE_VERSION, in_scope: true, reason: null, matched_text: null }, q);
  }
});

test("an out-of-scope question is declined without searching, with its reason", async () => {
  let searched = false;
  const result = await answerWithExcerpts("What is my current FICO score?", {
    retrieve: async () => { searched = true; return []; }, buildUnits: buildEvidenceUnits, rank: async () => [] });
  assert.equal(searched, false);
  assert.equal(result.disposition, "evidence_limited");
  assert.deepEqual(result.sources, []);
  assert.match(result.answer, /can't see your accounts/u);
  assert.deepEqual(result.question_scope, { version: QUESTION_SCOPE_VERSION, in_scope: false, reason: "own_account" });
});

test("an in-scope question still searches and reports its scope", async () => {
  let searched = false;
  const result = await answerWithExcerpts("When is my credit card payment considered late?", {
    retrieve: async () => { searched = true; return []; }, buildUnits: buildEvidenceUnits, rank: async () => [] });
  assert.equal(searched, true);
  assert.equal(result.question_scope.in_scope, true);
  assert.match(result.answer, /didn't find a passage in its CFPB articles/u);
});

test("invalid questions are refused", () => {
  assert.throws(() => assessQuestionScope(""), /Invalid question/u);
  assert.throws(() => assessQuestionScope(null), /Invalid question/u);
});
