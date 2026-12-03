// Fields the FinCite page renders. The public deployment returns only these;
// local runs keep the full response, including ranking scores and policy
// diagnostics, for the development and evaluation scripts.
export function toPublicAnswer(result) {
  const answer = { answer: result.answer, disposition: result.disposition };
  if (result.output_mode !== undefined) answer.output_mode = result.output_mode;
  if (result.warnings !== undefined) answer.warnings = result.warnings;
  if (result.reply_kind !== undefined) answer.reply_kind = result.reply_kind;
  answer.sources = result.sources.map(source => {
    const item = { id: source.id, title: source.title, url: source.url, quote: source.quote };
    if (source.cited !== undefined) item.cited = source.cited;
    return item;
  });
  return answer;
}
