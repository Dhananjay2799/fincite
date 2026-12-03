// Small-talk check for the source-excerpt responder.
//
// A greeting, a thank-you or a question about FinCite itself is not a consumer
// finance question, so no CFPB excerpt can answer it. Those messages get a short
// fixed reply that explains what FinCite does, instead of a "no answer" notice.
//
// Only a whole message made of these phrases counts. "Hi, can a debt collector call
// me at work?" is searched as usual.
export const SMALL_TALK_VERSION = "small-talk-v1";

const PHRASES = {
  about: [
    "who are you", "what are you", "what is fincite", "what's fincite", "what is this", "what's this",
    "what is this (?:site|app|tool|website|page)", "what's this (?:site|app|tool|website|page)",
    "what can you do", "what do you do", "what can (?:you|fincite) help (?:me )?with", "what can i ask(?: you| fincite)?",
    "what should i ask", "what do you know", "how does (?:this|it|fincite) work", "how do i use (?:this|it|fincite)",
    "help", "help me", "are you (?:a bot|a robot|a person|a human|human|an ai|ai|real|chatgpt|claude)"
  ],
  greeting: [
    "hi+", "hello+", "hey+", "hiya", "howdy", "yo", "greetings", "good (?:morning|afternoon|evening|day)",
    "sup", "what'?s up", "how are (?:you|u)(?: doing)?(?: today)?", "how r u", "how'?s it going", "how do you do",
    "how are things", "nice to meet you", "test", "testing"
  ],
  thanks: [
    "thanks", "thank you", "thank you so much", "thanks a lot", "thx", "ty", "cheers", "appreciate it",
    "bye", "goodbye", "good bye", "see you"
  ]
};
const MATCHERS = Object.entries(PHRASES).flatMap(([kind, list]) =>
  list.map(phrase => ({ kind, pattern: new RegExp(String.raw`^(?:${phrase})(?: (?:fincite|there))?(?= |$)`, "u") })));

export const SMALL_TALK_MESSAGES = Object.freeze({
  greeting: "Hi! FinCite answers general questions about credit cards, credit reports and debt collection. It shows the exact wording from the CFPB's consumer guidance, with a link to each article.",
  about: "FinCite answers general questions about credit cards, credit reports and debt collection. It shows the exact wording from the CFPB's consumer guidance, with a link to each article. It can't see your accounts or give personal financial advice.",
  thanks: "Glad to help. Ask another question about credit cards, credit reports or debt collection whenever you like."
});

// Returns "about", "greeting" or "thanks" for a message that is only small talk, else null.
export function detectSmallTalk(question) {
  if (typeof question !== "string" || !question.trim()) throw new Error("Invalid question.");
  let text = question.normalize("NFKC").toLowerCase().replace(/[’‘]/gu, "'")
    .replace(/[^\p{L}\p{N}'\s]+/gu, " ").replace(/\s+/gu, " ").trim();
  if (!text || text.length > 80) return null;
  const kinds = new Set();
  for (let phrases = 0; text && phrases < 3; phrases++) {
    let longest = null;
    for (const { kind, pattern } of MATCHERS) {
      const match = pattern.exec(text);
      if (match && (!longest || match[0].length > longest.length)) longest = { kind, length: match[0].length };
    }
    if (!longest) return null;
    kinds.add(longest.kind);
    text = text.slice(longest.length).trim();
  }
  if (text) return null;
  return kinds.has("about") ? "about" : kinds.has("greeting") ? "greeting" : "thanks";
}
