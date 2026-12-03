export type Source = { id: string; title: string; url: string; quote: string; cited?: boolean };
export type ChatAnswer = { answer: string; disposition: "answer" | "evidence_limited"; sources: Source[]; warnings?: string[]; output_mode?: "source_excerpts" | "selected_source_excerpt"; reply_kind?: "help" };
export type ChatFailure = { error: { code: string; message: string } };

// Validate server output before rendering. Never render raw HTML.
export function isChatAnswer(value: unknown): value is ChatAnswer {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.answer === "string" && item.answer.trim().length > 0 &&
    (item.output_mode === undefined || item.output_mode === "source_excerpts" || item.output_mode === "selected_source_excerpt") &&
    (item.disposition === "answer" || item.disposition === "evidence_limited") &&
    (item.reply_kind === undefined || item.reply_kind === "help") &&
    (item.warnings === undefined || (Array.isArray(item.warnings) && item.warnings.every(w => typeof w === "string"))) &&
    Array.isArray(item.sources) && item.sources.every((source: unknown) => {
      if (!source || typeof source !== "object") return false;
      const s = source as Record<string, unknown>;
      if (s.cited !== undefined && typeof s.cited !== "boolean") return false;
      if (![s.id, s.title, s.quote, s.url].every((field) => typeof field === "string")) return false;
      try { const url = new URL(s.url as string); return url.protocol === "https:" && url.hostname === "www.consumerfinance.gov"; }
      catch { return false; }
    });
}
