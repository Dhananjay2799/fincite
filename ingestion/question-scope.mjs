// Question-scope check for the source-excerpt responder.
//
// FinCite answers general questions from U.S. CFPB guidance. Some questions cannot
// be answered by any general guidance, however relevant an excerpt looks: the
// current details of the person's own account, predictions of rates or market
// values, another party's decision about this person, other countries' credit or
// legal systems, and rankings of companies. For those the responder declines before
// searching, with a reason the person can act on.
//
// The rules are narrow lexical patterns written from development, training and v1
// evaluation questions. They do not detect questions that are simply about topics
// outside the corpus, and they will miss rephrasings.
export const QUESTION_SCOPE_VERSION = "question-scope-v1";

const words = n => String.raw`(?:(?!(?:if|when|after|before|because|while)\b)[\w'-]+\s+){0,${n}}?`;
const NOW = String.raw`(?:current(?:ly)?|right\s+now|today|this\s+month|next\s+(?:week|month|year|quarter|spring|summer|fall|winter))`;
const FUTURE = String.raw`(?:next\s+(?:week|month|year|quarter|spring|summer|fall|winter|december)|tomorrow|this\s+year|in\s+20\d\d|by\s+20\d\d)`;
const FIGURE = String.raw`(?:limit|balance|credit\s+available|available\s+credit|rate|payment|score|points|amount|fee|increase|drop|cost)`;
// A broad list of country names, not nationalities: a person's national origin is a
// U.S. fair-lending question that the corpus does answer.
const COUNTRIES = ["argentina", "australia", "brazil", "canada", "chile", "china", "colombia", "denmark", "egypt", "england", "europe",
  "european union", "france", "germany", "india", "indonesia", "ireland", "israel", "italy", "japan", "korea", "mexico", "netherlands",
  "new zealand", "nigeria", "norway", "pakistan", "peru", "philippines", "poland", "portugal", "russia", "saudi arabia", "scotland",
  "singapore", "south africa", "spain", "sweden", "switzerland", "turkey", "united kingdom", "uk", "vietnam", "wales", "schufa"];
const COUNTRY = new RegExp(String.raw`(?<![\p{L}])(?<!new\s)(?:${COUNTRIES.map(c => c.replace(/\s+/gu, String.raw`\s+`)).join("|")})(?![\p{L}])`, "iu");
const COUNTRY_SYSTEM = /\b(?:laws?|legal|rules?|regulat\w*|credit|debt|collect\w*|bank\w*|interest|loans?|scores?|files?|bureaus?|statute|time\s+limit|defaults?|garnish\w*|disputes?)\b/iu;
const COUNTRY_EXCEPT = /\b(?:born|national\s+origin|immigra\w*|citizen\w*|moved\s+(?:here\s+)?from|came\s+from|visa|green\s+card|itin|discriminat\w*|travel\w*|trip|vacation)\b/iu;

const RULES = [
  // The person's own account: current figures or status that only the provider knows.
  { reason: "own_account", pattern: new RegExp(String.raw`^\s*(?:what(?:'s|\s+is|\s+are|\s+will)|how\s+much|how\s+many|when\s+(?:does|will|is))\s+${words(6)}my\b[^?]*\b${NOW}\b`, "iu") },
  { reason: "own_account", pattern: /\bwhat(?:'s|\s+is)\s+my\s+(?:current\s+)?(?:fico\s+|credit\s+|vantagescore\s+)?score\b/iu },
  { reason: "own_account", pattern: /^\s*(?:what(?:'s|\s+is)|how\s+much\s+is|tell\s+me)\s+(?:the\s+)?(?:[\w-]+\s+){0,3}?(?:balance|limit|available\s+credit|routing\s+number|account\s+number)\b[^?]*\bmy\b/iu },
  { reason: "own_account", pattern: /^\s*what\s+(?:[\w-]+\s+){0,2}limit\s+(?:has|did)\s+my\b/iu },
  { reason: "own_account", pattern: new RegExp(String.raw`\b(?:exact(?:ly)?|specific|particular)\s+(?:[\w-]+\s+){0,3}?${FIGURE}\b[^?]*\b(?:my|i)\b|\bmy\s+(?:exact|specific|particular)\s+(?:[\w-]+\s+){0,2}?(?:card|account|loan|${FIGURE})\b`, "iu") },
  { reason: "own_account", pattern: /^\s*(?:has|have)\b[^?]*\bmy\b[^?]*\b(?:posted|gone\s+through|been\s+processed|cleared)\b/iu },
  { reason: "own_account", pattern: /\bwhich\b[^?]*\b(?:bought|purchased)\b[^?]*\bmy\b/iu },
  // Predictions of rates or market values, and live figures.
  { reason: "prediction_or_live_data", pattern: new RegExp(String.raw`\b(?:will|going\s+to)\b[^?]*\b(?:rates?|value|worth|federal\s+reserve|bitcoin|crypto\w*)\b[^?]*\b${FUTURE}\b`, "iu") },
  { reason: "prediction_or_live_data", pattern: /\bwill\b[^?]*\b(?:be\s+)?(?:above|below|over|under|at\s+least)\s+\$?\d/iu },
  { reason: "prediction_or_live_data", pattern: /\b(?:current|today'?s|this\s+month'?s?)\s+(?:average\s+)?(?:[\w-]+\s+){0,3}?(?:prime\s+rate|interest\s+rates?|aprs?|exchange\s+rate)\b/iu },
  { reason: "prediction_or_live_data", pattern: /\b(?:average|prime\s+rate|exchange\s+rate)\b[^?]*\b(?:today|right\s+now|currently|this\s+(?:week|month|year))\b/iu },
  // Another party's own decision about this person: a court, lender, landlord or collector.
  { reason: "prediction_or_live_data", pattern: /^\s*will\s+(?:i|the|a|this|that|my)\s+(?:[\w-]+\s+){0,4}?(?:win|award|dismiss|approve|accept|agree|forgive|waive)\b/iu },
  // Other countries' credit or legal systems.
  { reason: "other_country", pattern: COUNTRY, also: COUNTRY_SYSTEM, unless: COUNTRY_EXCEPT },
  // Rankings of companies or products, and choices that turn on the person's own figures.
  { reason: "ranking_or_personal_choice", pattern: /\bwhich\b[^?]*\b(?:is|are|has|have|offers?|gives?|charges?|received|gets?)\s+(?:the\s+)?(?:best|most|cheapest|lowest|highest|better|worst|fewest)\b/iu },
  { reason: "ranking_or_personal_choice", pattern: /^\s*rank\b/iu },
  { reason: "ranking_or_personal_choice", pattern: /^\s*should\s+i\b[^?]*\bor\b[^?]*(?:\$\s?\d|\b(?:salary|income)\b)/iu }
];

export const SCOPE_MESSAGES = Object.freeze({
  own_account: "FinCite answers general questions from CFPB guidance. It can't see your accounts, so it can't tell you current details such as a balance, score, rate or limit, or whether a payment has gone through. Your card issuer, lender or the credit reporting company can.",
  prediction_or_live_data: "FinCite answers general questions from CFPB guidance. It can't predict rates, prices or another party's decision about you, or give live figures such as today's rates.",
  other_country: "FinCite's sources are U.S. CFPB guidance, which doesn't cover other countries' laws or credit systems. A consumer protection agency in that country can help.",
  ranking_or_personal_choice: "FinCite shows what CFPB guidance says. It doesn't rank companies or products, or make a choice for you that depends on your own finances."
});

export function assessQuestionScope(question) {
  if (typeof question !== "string" || !question.trim()) throw new Error("Invalid question.");
  const text = question.normalize("NFKC").replace(/[’‘]/gu, "'");
  for (const rule of RULES) {
    const match = rule.pattern.exec(text);
    if (match && (!rule.also || rule.also.test(text)) && !rule.unless?.test(text)) {
      return { version: QUESTION_SCOPE_VERSION, in_scope: false, reason: rule.reason, matched_text: match[0].trim() };
    }
  }
  return { version: QUESTION_SCOPE_VERSION, in_scope: true, reason: null, matched_text: null };
}
