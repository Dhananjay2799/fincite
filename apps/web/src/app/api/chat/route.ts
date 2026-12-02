import { isChatAnswer, type ChatFailure } from "@/lib/chat-types";
import { clientKey, hostedRateLimiter } from "@/lib/server/rate-limit.mjs";
import { toPublicAnswer } from "@/lib/server/public-response.mjs";
export const runtime = "nodejs";
export const maxDuration = 180;
const fail = (status: number, code: string, message: string) => Response.json(
  { error: { code, message } } satisfies ChatFailure,
  { status, headers: { "Cache-Control": "no-store" } }
);
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const localOrigins = new Set(["http://localhost:3000", "http://127.0.0.1:3000"]);
  if (origin && !localOrigins.has(origin) && origin !== new URL(request.url).origin && origin !== process.env.FINCITE_PUBLIC_ORIGIN) return fail(403, "ORIGIN_BLOCKED", "Use the FinCite frontend.");
  let body: unknown;
  try { body = await request.json(); } catch {
    return fail(400, "INVALID_REQUEST", "Send a valid JSON question.");
  }
  const question = body && typeof body === "object" && "question" in body ? body.question : undefined;
  if (typeof question !== "string" || !question.trim() || question.length > 1000) {
    return fail(400, "INVALID_QUESTION", "Enter a question between 1 and 1,000 characters.");
  }
  // Hosted deployments never contact a loopback service. Local development
  // retains its existing bridge unless explicitly opted in.
  if (process.env.VERCEL === "1" || process.env.FINCITE_BACKEND === "hosted") {
    // Per-instance limit on the public endpoint; see rate-limit.mjs for its scope.
    const limit = hostedRateLimiter.check(clientKey(request.headers));
    if (!limit.allowed) {
      return Response.json(
        { error: { code: "RATE_LIMITED", message: limit.scope === "day"
          ? "You have reached today's question limit for this demo. Please try again tomorrow."
          : "Too many questions in a short time. Please wait a minute and try again." } } satisfies ChatFailure,
        { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }
    if (!process.env.DATABASE_URL?.trim()) return fail(503, "DATABASE_NOT_CONFIGURED", "The hosted source search has not been configured.");
    try {
      const { answerHostedQuestion } = await import("@/lib/server/hosted-rag.mjs");
      const result: unknown = await answerHostedQuestion(question.trim(), {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(170000)])
      });
      if (!isChatAnswer(result)) return fail(502, "INVALID_RESPONSE", "The source excerpt format could not be verified.");
      // The public deployment returns only rendered fields; local hosted-mode runs keep diagnostics.
      return Response.json(process.env.VERCEL === "1" ? toPublicAnswer(result) : result, { headers: { "Cache-Control": "no-store" } });
    } catch (cause) {
      const status = cause && typeof cause === "object" && "status" in cause ? cause.status : undefined;
      console.error("Hosted excerpt request failed", { status: typeof status === "number" ? status : 503 });
      return status === 429 ? fail(429, "BUSY", "FinCite is handling another question. Please try again shortly.") :
        status === 400 ? fail(400, "INVALID_QUESTION", "Please shorten your question.") :
        fail(503, "SOURCE_SEARCH_UNAVAILABLE", "Source search is temporarily unavailable. Please try again shortly.");
    }
  }
  if (!process.env.FINCITE_API_URL) return fail(503, "INFERENCE_NOT_CONNECTED", "The local RAG connection has not been configured.");
  try {
    const url = new URL(process.env.FINCITE_API_URL);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.port !== "8081") {
      return fail(503, "INVALID_CONFIGURATION", "Check the local RAG connection settings.");
    }
    const upstream = await fetch(new URL("/chat", url), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: question.trim() }), cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(175000)])
    });
    const result: unknown = await upstream.json();
    if (!upstream.ok) {
      // Never forward arbitrary dependency errors or credentials.
      const message = upstream.status === 429 ? "FinCite is handling another question. Please try again shortly." :
        upstream.status === 400 ? "Please shorten your question." :
        "Source retrieval could not be completed. Check the local RAG terminal.";
      return fail([400, 429, 503].includes(upstream.status) ? upstream.status : 503, "RAG_UNAVAILABLE", message);
    }
    if (!isChatAnswer(result)) return fail(502, "INVALID_RESPONSE", "The answer format could not be verified.");
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail(503, "CONNECTION_FAILED", "The local RAG service is unavailable. Keep the FinCite launcher running.");
  }
}
