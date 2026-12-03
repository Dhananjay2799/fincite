import vocabulary from "./excerpt-vocabulary.json" with { type: "json" };
import { assessExcerptFocus, EXCERPT_FOCUS_VERSION } from "./excerpt-focus.mjs";
import { assessQuestionScope, SCOPE_MESSAGES } from "./question-scope.mjs";
import { detectSmallTalk, SMALL_TALK_MESSAGES, SMALL_TALK_VERSION } from "./small-talk.mjs";

export const EXCERPT_POLICY_VERSION = "source-excerpts-v6-small-talk";
// Development calibration only: logits are not probabilities or correctness scores.
export const EXCERPT_POLICY = Object.freeze({ minimum_logit: -5, score_margin: 2, max_units: 3 });

export function renderExcerpts(passages, candidates, rankings, policy = EXCERPT_POLICY, question) {
  const byId = new Map(candidates.map(unit => [unit.unit_id, unit]));
  const seen = new Set();
  const ranked = rankings.map(item => {
    const unit = byId.get(item.unit_id);
    if (!unit || seen.has(item.unit_id) || !Number.isFinite(item.score)) throw new Error("Invalid excerpt ranking.");
    seen.add(item.unit_id);
    // Never render model output. Verify exact span and attribution before copying.
    const valid = passages.some(p => p.source_id === unit.source_id && p.title === unit.title &&
      p.url === unit.url && Number.isInteger(unit.start_char) && Number.isInteger(unit.end_char) &&
      unit.start_char >= 0 && unit.end_char > unit.start_char &&
      p.chunk_text.slice(unit.start_char, unit.end_char) === unit.text);
    const url = new URL(unit.url);
    if (!valid || !/^cfpb-\d+$/.test(unit.source_id) || url.protocol !== "https:" || url.hostname !== "www.consumerfinance.gov") {
      throw new Error("Excerpt does not match its supplied source.");
    }
    return { ...unit, score: item.score };
  }).sort((a, b) => b.score - a.score || a.unit_id.localeCompare(b.unit_id));
  const best = ranked[0]?.score;
  const eligible = best === undefined || best < policy.minimum_logit ? [] : ranked.filter(unit =>
    unit.score >= policy.minimum_logit && unit.score >= best - policy.score_margin);
  // Copy/attribution checks above always run first. Query scope is used on live paths;
  // direct render-only callers without a question perform copying checks only.
  const focusApplied = typeof question === "string";
  // Greetings and questions about FinCite itself get a fixed reply, not excerpts.
  const smallTalk = focusApplied ? detectSmallTalk(question) : null;
  // Questions that no general guidance can answer are declined whatever the excerpts.
  const scope = focusApplied && !smallTalk ? assessQuestionScope(question) : null;
  const inScope = !smallTalk && (!scope || scope.in_scope);
  const assessments = new Map(focusApplied && inScope ? eligible.map(unit =>
    [unit.unit_id, assessExcerptFocus(question, unit, vocabulary)]) : []);
  const seenText = new Set();
  const selected = eligible.filter(unit => inScope && (!focusApplied || assessments.get(unit.unit_id).accepted))
    .filter(unit => {
      const key = unit.text.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
      if (seenText.has(key)) return false;
      seenText.add(key); return true;
    }).slice(0, policy.max_units);
  // Neighbouring chunks of one article overlap, so two selected excerpts can repeat a
  // paragraph or list item. Show each once per article; every paragraph kept is still
  // exact source text. Selection and selected_units are unchanged.
  const shownBySource = new Map();
  const shown = selected.map(unit => {
    const shownParts = shownBySource.get(unit.source_id) ?? new Set();
    shownBySource.set(unit.source_id, shownParts);
    const parts = unit.text.split(/\r?\n[ \t]*\r?\n/u).filter(part => {
      const key = part.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
      if (!key || shownParts.has(key)) return false;
      shownParts.add(key); return true;
    });
    return { unit, text: parts.join("\n\n") };
  }).filter(item => item.text);
  const sources = [];
  for (const { unit, text } of shown) {
    const previous = sources.find(source => source.id === unit.source_id);
    if (previous) previous.quote += "\n\n" + text;
    else sources.push({ id: unit.source_id, title: unit.title, url: unit.url, quote: text, cited: true });
  }
  return {
    answer: selected.length ? shown.map(({ unit, text }) => `${text} [${unit.source_id}]`).join("\n\n") :
      smallTalk ? SMALL_TALK_MESSAGES[smallTalk] :
      !inScope ? SCOPE_MESSAGES[scope.reason] :
      "FinCite didn't find a passage in its CFPB articles that closely matches this question, so it can't answer it here.",
    disposition: selected.length ? "answer" : "evidence_limited",
    output_mode: "source_excerpts", answer_origin: smallTalk ? "fixed_help_message" : "retrieved_source_text", generation_attempts: 0,
    ...(smallTalk ? { reply_kind: "help" } : {}),
    sources,
    warnings: smallTalk ? [] : [selected.length ? "Source wording copied exactly. These excerpts may not fully answer your question. General guidance cannot determine account-specific decisions or future outcomes." :
      !inScope ? "This check uses simple wording rules and can be wrong. If you meant a general question about U.S. consumer rules, try rephrasing it." :
      "That doesn't mean the CFPB has no guidance on it. Try different wording, or search consumerfinance.gov."],
    excerpt_policy_version: EXCERPT_POLICY_VERSION,
    focus_policy_version: focusApplied ? EXCERPT_FOCUS_VERSION : null,
    focus_check_applied: focusApplied && inScope,
    small_talk: smallTalk ? { version: SMALL_TALK_VERSION, kind: smallTalk } : null,
    question_scope: scope ? { version: scope.version, in_scope: scope.in_scope, reason: scope.reason } : null,
    focus_diagnostics: focusApplied ? { checked_units: eligible.length,
      rejected_units: [...assessments.values()].filter(value => !value.accepted).length,
      scope_unconfirmed: [...assessments.values()].some(value => !value.scope.confirmed),
      personal_decision_guarantee: [...assessments.values()].some(value => value.personal_decision_guarantee) } : null,
    selected_units: selected.map(unit => ({ unit_id: unit.unit_id, source_id: unit.source_id, score: unit.score,
      start_char: unit.start_char, end_char: unit.end_char })),
  };
}

export async function answerWithExcerpts(question, { retrieve, buildUnits, rank, signal }) {
  signal?.throwIfAborted();
  // No search for small talk or for a question that no excerpt could answer.
  if (detectSmallTalk(question) || !assessQuestionScope(question).in_scope) return renderExcerpts([], [], [], EXCERPT_POLICY, question);
  const passages = await retrieve(question);
  signal?.throwIfAborted();
  const candidates = buildUnits(passages);
  const rankings = candidates.length ? await rank(question, candidates, signal) : [];
  signal?.throwIfAborted();
  return renderExcerpts(passages, candidates, rankings, EXCERPT_POLICY, question);
}
