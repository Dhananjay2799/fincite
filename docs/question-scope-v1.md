# Question-scope check v1

## Why

The v1 evaluation ([source-eval-v1.md](source-eval-v1.md)) found that FinCite declined only
15 of 28 questions that no CFPB article answers. Most of the misses asked for something no
general guidance can give, however relevant an excerpt looks: the person's own account
details, a prediction or live figure, another country's rules, or a ranking of companies.

## What changed

`ingestion/question-scope.mjs` checks each question before any search. If it is one of
the four kinds below, FinCite declines without searching and says why:

| Reason | Example | Message, in short |
| --- | --- | --- |
| `own_account` | What is my current FICO score? | Can't see your accounts; ask your issuer, lender or the bureau. |
| `prediction_or_live_data` | How much will interest rates on personal loans rise next year? | Can't predict rates, prices or another party's decision, or give live figures. |
| `other_country` | What is the time limit for collecting a debt in England? | Sources are U.S. CFPB guidance only. |
| `ranking_or_personal_choice` | Which of the three credit bureaus is the most accurate? | Doesn't rank companies or decide on your own finances. |

The response is `evidence_limited` with no sources, and carries a warning that the check
uses simple wording rules and can be wrong. `excerpt_policy_version` is now
`source-excerpts-v4-question-scope`; responses include `question_scope` locally (the public
API returns only the fields the page shows). Retrieval, ranking and excerpt selection are
unchanged.

## How the rules were written

- From the development, training and v1 questions only. A probe of 30 everyday phrasings
  that share these words ("Is there a specific form I need…", "Will closing my oldest card
  hurt my score next year?", "Can a lender turn me down because I was born in India?") was
  used to remove rules that declined answerable questions.
- Country names count only when the question is about that country's credit or legal
  system, and not when it mentions origin, immigration, citizenship or travel: a person's
  national origin is a U.S. fair-lending question the corpus answers.
- The rules do not try to recognise topics outside the corpus (taxes, insurance,
  retirement, and so on). Those remain the existing filters' job.
- The v2 questions were written and frozen before these rules. The same assistant wrote
  both, so v2 is not independent of the rules' author. While writing the rules, a few
  words that had come from v2 questions ("owns", "finished", "yield", "inflation", a
  Mexican bureau's name, "bonus") were noticed and removed, and the country list was
  made a broad standard list rather than the v2 countries.

## Development results (tuned on these, so not a fair test)

| Set | Answerable newly declined | Should-refuse correctly declined |
| --- | ---: | ---: |
| v1 (139), from the saved run plus the check | 0 / 111 | 15 → 25 / 28 |
| All earlier answerable questions (203) | 0 / 203 | n/a |
| 30 everyday probes | 0 / 30 | n/a |

The v1 figure follows exactly from the saved responses: the check runs before search and
changes nothing else. The ten newly declined v1 questions: own account 4, prediction or
live data 3, other country 1, ranking or personal choice 2. The three v1 misses left are
about topics outside the corpus.

## The fair test: v2

`evaluation/datasets/source-eval-v2.jsonl`: 80 questions (40 answerable, 40 should refuse),
frozen in `00866b8` before the rules were written. Run once on the live site before the
change (production `2939de3`) and once after it (production `ecab71a`, PR #16), with no
failed requests either time.

| v2 (80 questions) | Before | After |
| --- | ---: | ---: |
| Should refuse: correctly declined | 29 / 40 | 33 / 40 |
| Answerable: an expected article shown | 33 / 40 | 33 / 40 |
| Answerable: an expected article first | 31 / 40 | 31 / 40 |
| Answerable: declined although an article answers it | 3 / 40 | 3 / 40 |

Only four answers changed, all correct new declines: a card's current cash-advance limit,
checking a credit score in Australia, Japan's interest-rate cap, and which bank has the
lowest overdraft fees right now. No answerable question changed.

The check fixed 4 of the 11 v2 questions that were wrongly answered, against 10 of 13 on
v1, which the rules were tuned on. The gap is what tuning on a development set looks
like. Of the seven v2 should-refuse questions still answered, three are own-account
questions in phrasings the rules do not cover ("Has Equifax finished looking into the
dispute I sent last week?", "What interest rate will Chase give me if I apply for a
Sapphire card today?", "Did my landlord report my rent payments to Experian?"), one is a
personal choice without a dollar figure, and three are topics outside the corpus (renters
insurance, check holds, alimony in bankruptcy).

Results: `evaluation/results/source-eval-v2-before-20261203.json` and
`evaluation/results/source-eval-v2-after-20261203.json`. Now that v2's misses are known,
changing the rules to catch them would make v2 development data too; a later claim of
improvement needs fresh questions.

## Greetings and questions about FinCite

`ingestion/small-talk.mjs` (`small-talk-v1`) runs before the scope rules. A message made
only of greetings, thanks or questions about FinCite itself ("How are you?", "What can
you do?", "Thanks!") gets a short fixed reply that says what FinCite covers, with three
example questions on the page, instead of a "no answer" notice. The reply has no sources
and the disposition `evidence_limited`, so evaluation scoring is unchanged. A real
question that starts with a greeting ("Hi, can a debt collector call me at work?") is
searched as usual. None of the 359 earlier development and evaluation questions is
treated as small talk.

## Limits

- Lexical rules miss rephrasings and will decline some answerable phrasings they were not
  tested on.
- All questions were written by an AI assistant; no human reviewed them.
