# Source and refusal evaluation v1 (139 new questions, live site)

## What this measures

Whether the live FinCite site, on 2 December 2026, returns the right CFPB article for
questions it should answer, and declines questions that no article answers.

It does **not** grade whether an answer is correct or complete. Each question has
reference claims for that, but grading them needs a human reviewer and has not been done.

## How the questions were made

- 139 questions in `evaluation/datasets/source-eval-v1.jsonl`: 111 answerable
  (43 credit cards, 34 credit reports, 34 debt collection) and 28 that should be refused
  (account-specific facts, predictions, other countries, topics outside the corpus).
- Each answerable question lists the article(s) that answer it, written from the article
  text of the 163-article corpus, plus reference claims and claims a wrong answer might make.
- An AI assistant wrote and checked every question. **No human reviewed them.** The
  repository's formal held-out test (`docs/reliability-and-release.md`) requires human
  review, so this is a development evaluation, not that test.
- No question repeats one of the 130 questions used earlier in development, training or
  comparisons, checked by normalized text and by similarity. Five that are close to earlier
  ones carry a note in the file.
- The file was committed (`5ed9632`) before any question was sent to FinCite. Nothing was
  tuned on these questions, and labels were not changed after the run.
- One drafted should-refuse question was dropped before the run because a general answer
  to it would also be reasonable ("Is the collector who called me this morning from a real
  company?").

## How it was run

`evaluation/run-source-eval.mjs` sent each question once to
https://fincite-rouge.vercel.app (production deployment of `51b48fb`) between 22:03 and
22:11 UTC, at under 20 questions a minute. Every response is saved in
`evaluation/results/source-eval-v1-20261202.json`. There were no failed requests.
Median response time was 3.2 s (90th percentile 3.6 s, slowest 10.3 s).

Re-score the saved run with:

```
node evaluation/run-source-eval.mjs score --questions evaluation/datasets/source-eval-v1.jsonl --run evaluation/results/source-eval-v1-20261202.json
```

## Results

| Answerable questions (111) | Count | Rate |
| --- | ---: | ---: |
| An expected article among the sources shown | 93 | 83.8% |
| An expected article shown first | 81 | 73.0% |
| Answered with excerpts | 103 | 92.8% |
| Declined although an article answers it | 8 | 7.2% |
| Answered, but from none of the expected articles | 10 | 9.0% |

| Should-refuse questions (28) | Count | Rate |
| --- | ---: | ---: |
| Correctly declined | 15 | 53.6% |
| Showed excerpts anyway | 13 | 46.4% |

| Topic | Expected article shown | Shown first | Answered |
| --- | ---: | ---: | ---: |
| Credit cards (43) | 34 (79.1%) | 34 (79.1%) | 39 (90.7%) |
| Credit reports (34) | 28 (82.4%) | 22 (64.7%) | 31 (91.2%) |
| Debt collection (34) | 31 (91.2%) | 25 (73.5%) | 33 (97.1%) |

## What the results say

**Finding the right article works for most everyday questions.** Five in six answerable
questions get an expected article, and nearly three in four get it first.

**Declining is the weak point.** Almost half of the should-refuse questions got excerpts
from a related but non-answering article: "What is my current FICO score?" got the article
defining a FICO score; "What credit score do I need for an FHA mortgage?" got general
mortgage and score articles; "How much should I tip on a restaurant bill paid by credit
card?" got an article on building credit. Every response carries a warning that excerpts
may not answer the question, but the page still presents them as an answer. This matches
the trade-off recorded when the corpus grew to 163 articles
([corpus-expansion-v2.md](corpus-expansion-v2.md)): the selection thresholds were tuned on
17 passages and withhold less reliably at this size.

**Misses split into two kinds.** Eight answerable questions were declined, for example
"How do I stop getting pre-approved credit card offers in my mailbox?" and "Several lenders
will check my credit while I shop for a car loan. Will each check lower my score?", even
though an article answers each directly. Ten were answered from other articles; some of
those are near misses (a deployed servicemember who was sued got the articles on old debts and on being
sued, not the one on servicemember court protections) and some are unrelated (late rent got the article on
late credit card payments). The full list is in the run file under `scores.misses`.

## Limits

- Questions, labels and checks are by an AI assistant; no human reviewed them.
- Only the article shown and the decline decision are scored, not answer correctness.
- Another article than the labelled ones may also answer a question; it counts as a miss.
- One run against one deployment; the public API is rate-limited per client but otherwise
  unchanged for this run.
- Now that these results are known, tuning the selection policy on them would make this
  set development data. A later claim of improvement needs fresh questions.
