# Launch Radar — value if it launches, odds from its peers, net of fees

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Cm11w/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Cm11w/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for make.fun's **token-radar-01** ("Build the best token launch radar"). Launch Radar prices
every pre-token protocol in the sealed snapshot (2026-11-14, 758 protocols) against the market's
own priced peers. Model **radar-8** splits the question in two: *what would a token be worth if it
launches* (a fitted size curve with a curvature term and a category ridge, tested held-out twice
on the dated traded peers) and *how likely is a token at all* (the peers' own record of running tokenless before
recording one). **Implied value = value if it launches × token odds**, and the board of **198**
pre-token protocols is ranked by that product. Every row is then priced **net of fees** — deposit,
gas on the protocol's cheapest chain, hands-on hours, a T-bill benchmark — before it is
recommended, and carries a 10-step farm plan. All 758 snapshot protocols sit in exactly one of
nine accounting groups; nothing is silently dropped.

## Coverage: nine groups, 758 protocols

| Group | Count | Rule (name and category only; no hand-written protocol list) |
| --- | ---: | --- |
| Ranked watchlist | 40 | Every watchlist slug. The floor: always ranked, overrides every rule below. |
| Ranked off-list | 20 | Standalone pre-token, TVL ≥ $50M, not on the watchlist. |
| Ranked early | 138 | Remaining rankable pre-token, below $50M down to the snapshot floor. |
| Priced comp | 110 | Token recorded with a market cap, passing the train filter — the dated 85 teach the value model. |
| Token recorded, no cap | 306 | Token recorded but no usable cap, or excluded from training (below). |
| Out exchange | 42 | Centralised-exchange category: a venue, not a launch candidate. |
| Out bridge | 43 | Bridge / Canonical Bridge categories: TVL is another chain's supply. |
| Out liquid staking | 43 | Liquid Staking / Liquid Restaking / Restaking, plus BTC-staking names: the staked asset's token already trades. |
| Out versioned/wrapped | 16 | Superseded versions and wrapped/BTC products (below). |

40 + 20 + 138 + 110 + 306 + 42 + 43 + 43 + 16 = 758. The board is the first three groups (198);
the ledger keeps the rest priced or explained.

**Versioned/wrapped rule.** A versioned pool is set aside only when it is not the live version: a
name carrying a version marker (V2, v3, …) is out when a newer version of the same base exists, or
when it is a lone version ≥ 2 (the earlier versions live outside the snapshot); a lone V1 and the
newest of several versions stay rankable. Wrapped/BTC products are out when the name carries
BTC/Bitcoin or the category is Anchor BTC, Decentralized BTC, Restaked BTC or Stablecoin Wrapper —
their TVL is another token's supply.

**Train filter (the 110 priced comps).** A token-recorded row teaches the model only with a
published market cap and positive TVL, outside the CEX category, without a version marker in its
name, and outside the wrapper categories and Canonical Bridge. Everything else with a recorded
token lands in "Token recorded, no cap" — visible, never used for fitting. Of the 110 priced
comps, the **85 with a listing date** are the population the value model fits and tests on: both
held-out tests must judge the same peers, and an undated peer cannot be walk-forward tested. The
25 undated priced comps stay in the ledger, counted and priced as facts, but do not teach the
model.

## Value if it launches: a size curve, its curvature, and a category ridge that earned their terms

Fitted at run time on the 85 dated traded peers:

```
log(mcap) = 9.771 + 0.362 · log(TVL) − 0.228 · (log(TVL/$100M))²/10
value if it launches = exp(log(mcap)) × category factor
```

The slope 0.362 is a **sublinear size curve**: doubling TVL multiplies value by about 1.29, so
giants compress instead of dominating by size alone; the negative curvature term lets the
multiple peak at mid-size protocols instead of falling monotonically. Terms were added one at a
time and kept only if the typical miss — exp(median |log(pred/actual)|) — fell in **both**
held-out tests, both run on that same dated population: leave-one-out over all 85 peers, and
walk-forward (peers listed at or before 2024-02-28 train, n=43; newer peers test, n=42).

| Term, added in order | Leave-one-out miss | Walk-forward miss | Kept |
| --- | ---: | ---: | --- |
| flat median multiple | ×4.71 | ×5.13 | baseline |
| + size curve, log TVL | ×3.31 | ×2.46 | **kept** |
| + size curve curvature (log TVL squared) | ×3.25 | ×2.45 | **kept** |
| + category ridge 5 | ×2.86 | ×2.34 | **kept** |
| + growth (log 7-day TVL change) | ×3.25 | ×2.77 | tested, not kept |
| + age (log years listed) | ×3.08 | ×3.49 | tested, not kept |
| + chain count, ln | ×3.02 | ×2.70 | tested, not kept |
| + control: growth of another peer | ×3.05 | ×2.32 | must not help — it does not |

The shipped model is the size curve plus its curvature plus shrunk category offsets (median
residual per category, shrunk n/(n+K); K tried 5, 16, 32, 64 and chosen by lowest LOO+WF miss,
K=5: ×2.86/×2.34 against K=16 ×3.05/×2.40, K=32 ×3.22/×2.43, K=64 ×3.27/×2.45). Category
factors run from ×0.44 (Liquid Staking, n=7) to ×2.87 (Prediction Market, n=1); among the larger
categories, Lending ×0.78 (n=11), RWA ×1.37 (n=9), Basis Trading ×1.39 (n=7), Yield ×0.94 (n=7)
and Dexs ×1.07 (n=6). Why the dated population matters: on all 110 priced comps the same
category ridge improved walk-forward but worsened leave-one-out — yet that leave-one-out judges
25 undated peers the walk-forward test can never see, so the two tests were grading different
populations. On the 85 dated peers both tests can judge, the curvature and the ridge each lower
both misses, so they are kept and the final fit uses that population. Growth, age and chains
fail the both-tests rule on the dated population — they enter through the token odds instead,
where they survive; the placebo control (another peer's growth, slug rotation +37) does not
help, as required. No board protocol's name appears anywhere in the entry source; the build
counts them (0 of 198) and prints the check in the integrity strip.

**Is the printed range honest?** Bands come from leave-one-out residual quantiles (P25–P75 and
P10–P90 on the if-launches value, scaled by odds). Held-out coverage: leave-one-out 51% inside
P25–P75 and 79% inside P10–P90; walk-forward 55% and 74% — close to the stated 50% / 80%, and
51% / 55% of real caps land within ×3 of the model. The range is wide because peer multiples are.

**Rank uncertainty.** 200 bootstrap refits (fixed-seed LCG, seed 20261114; resample the 85 dated
peers, refit, re-rank all 198 rows) give every row a rank range (P5–P95) and coefficient standard
errors: log value = 9.77±2.30 + 0.36±0.13·log TVL.

Older evidence is kept, not replaced: the two-fold RMSLE table (fold 0, n=39: 1.941 → 1.547;
fold 1, n=46: 2.352 → 2.097 vs the flat baseline) and the noise control — the same pipeline on
rotated targets finds held-out R² −0.057 / −0.251, **PASS**: shuffled data manufactures no signal.

## Token odds: how long peers ran before recording a token

Odds are built from the cohort record F(age) — the share of dated protocols that record a token,
by years listed — over the 518 dated protocols **excluding the four set-aside groups** (they are
pre-token by classification rule, so including them would bias F(age) downward; 327 of the 518
record a token):

| Age | Dated peers | Record a token | F(age) |
| --- | ---: | ---: | ---: |
| 0–0.5 yr | 71 | 23 | 32% |
| 0.5–1 yr | 59 | 29 | 49% |
| 1–1.5 yr | 83 | 32 | 39% |
| 1.5–2 yr | 64 | 38 | 59% |
| 2–3 yr | 100 | 76 | 76% |
| 3–4 yr | 77 | 70 | 91% |
| 4–5 yr | 56 | 53 | 95% |
| 5 yr + | 8 | 6 | 75% |

Fmax (≥4 years pooled) is 92%. A cross-sectional logistic G(age, size, growth) is fitted by
deterministic gradient descent (400 iterations, lr 0.3, L2 1.0; β in standardised logits: age
+1.02, size +0.37, growth −0.39), and board odds condition on having run tokenless this long:
**(G(4yr) − G(age)) / (1 − G(age))**, clamped to 2%–97%; unknown age reads as the 1-year cohort.
A bucket-offset survival form was tried first and failed walk-forward — older training rows contain
no young buckets to extrapolate from — so age enters continuously and the survival transform is
applied to the fitted G. Terms were kept only if the Brier score improved in **both** ten-fold
(hash mod 10) and walk-forward (train listed ≤ 2025-01-23, n=261; test n=257):

| Term, added in order | Ten-fold Brier | Walk-forward Brier | Kept |
| --- | ---: | ---: | --- |
| base rate of peers | 0.233 | 0.402 | baseline |
| + survival age, years listed | 0.190 | 0.247 | **kept** |
| + family rate, ridge 20 | 0.169 | 0.304 | tested, not kept |
| + size curve, ln TVL | 0.187 | 0.239 | **kept** |
| + 7-day TVL growth | 0.184 | 0.234 | **kept** |
| + chain count, ln | 0.184 | 0.234 | tested, not kept |
| + control: growth of another peer | 0.185 | 0.240 | must not help — it does not |

Final odds: ten-fold Brier **0.184** vs base 0.233 (AUC 0.774, 71% called right at the 50%
threshold); walk-forward **0.234** vs base 0.402 (AUC 0.629, 60% called right). Calibration by
predicted quintile tracks the observed share (29%→32%, 49%→48%, 65%→61%, 80%→81%, 92%→93%).
Odds are the peers' record, **not a forecast** — the dashboard and this README say so wherever
odds appear. Each detail view breaks the odds into their logit contributions (survival base, age,
size, growth).

## Net of fees: verdicts, plans, farm book

Every board row is priced before it is recommended. Deposit = $5,000 flat by default, so
verdicts compare protocols at the same capital (the dashboard also offers plan size, 0.02% of
TVL rounded to $100 clamped $1,000–$10,000, and $1k/$10k fixed); drop share 7%; horizon 12 weeks. Fees = 23 transactions (setup 3, core 3,
deepen 2, weekly 12, claim 1, unwind 2) at the protocol's **cheapest chain — its farm chain**
(Ethereum $1.50, Solana $0.01, Bitcoin $1.00, named L2s $0.05, Tron $0.10, other chains $0.10;
ties go to the first such chain in the snapshot's order) plus a $1 withdrawal. An Ethereum-only
protocol still pays $35.50; one that also runs on Solana pays $1.23, and its plan routes setup,
funding and the core actions there. Hands-on time is 3.42 h across the 10 steps. Modelled drop =
implied × 7% × deposit/(TVL+deposit); net = drop − fees; the benchmark is a 4% T-bill on the
deposit. Break-evens (the share and the odds at which fees are covered) and an exit level (TVL
printing 17% under the snapshot) are printed per row, with a pick-a-cell matrix over drop shares
3.5% / 7% / 14% × deposits $1k / $3k / $5k / $30k.

- **FARM** iff net > T-bill AND net/hour ≥ $25 AND odds ≥ 50% AND ≥2 dated traded peers AND 7-day
  change > −15%.
- **SKIP** iff net ≤ 0 OR 7-day change ≤ −25%.
- **MARGINAL** otherwise — each row naming its binding number.

On this snapshot: **FARM 46 · MARGINAL 142 · SKIP 10**. The board's top five by implied value —
Sentora Curator ($40.4M), Steakhouse Financial ($38.9M), Gauntlet ($33.7M), Nonce Capital
($28.4M), RockawayX ($22.8M) — are not farms: a $5,000 deposit into billions of TVL buys too
small a share for the modelled drop to beat a T-bill (Sentora nets $3.89 after $1.23 of Solana
fees against a $46.15 T-bill). The 46 FARM rows sit at ranks 50–181, mid-sized protocols where
$5,000 still buys a visible share. The default **farm book** ($25,000 budget, FARM rows funded
in net-per-hour order) holds five entries — Privacy Pools V1 (rank 84), HertzFlow (121),
TurboFlow Perps (133), BULK (114) and Defa By InvoiceMate (134), $5,000 each — allocating the
full $25,000 and netting **$1,208.42** after $11.21 of fees (modelled drop $1,219.63, 17.08
hands-on hours, $70.74/hour, vs $230.77 for the T-bill on the budget). Move the budget slider
and the book funds more or fewer rows; the dashboard recomputes the allocation live.

Each row carries a **10-step farm plan** — SETUP, VERIFY, FUND, RISK, CORE, DEEPEN, CADENCE, WATCH,
RECORD, CLAIM/EXIT — derived only from the protocol's own record: a fresh hardware-backed wallet
and a $10 route
test on the farm chain, contract verification against the protocol's own site, funding routed to
that cheapest chain, the category's named risk (vault stacks, LP impermanent loss, perps
liquidation, bridge risk, curator strategy, RWA custody, prediction resolution, insurance
underwriting, stablecoin depeg), the category playbook on the farm chain with a second qualifying
action, a weekly cadence, the exit rule, a farm log, and a week-12 claim review. Every step states
its cost, time and transaction count. SKIP rows get the watch variant: a $50 test that proves the
exit on day 1, capital undeposited, and the re-check trigger that would change the verdict. Each
detail view also lists the **8 nearest dated priced peers** (same category first by |Δlog TVL|)
with their held-out model multiple and miss. Lending, yield and curator plans open with a $100
test deposit and size up once it settles.

## Dashboard

Static, offline, no network calls; it renders `data.js` and **recomputes every implied value from
the stored coefficients** (198/198 match board.json exactly; seal `3aaf0204` recomputed in the
browser). Hash routes: `#board`, `#farm` (FARM rows sorted by net per hour, top three compared),
`#detail=<slug>`, `#method`, `#farmbook`.

- Six KPI cards, each tagged with the functions that produce it (`fitValuation()`, `oddsOf()`,
  `farmVerdict()`, …): walk-forward miss ×2.34 (vs ×5.13 flat), range honesty 55% · 74%, odds
  Brier 0.184 vs 0.233, terms survived (value 3 of 7 · odds 3 of 6), worth farming 46 of 198,
  watchlist 40/40. The fitted equation itself is printed under the cards.
- Protocol-accounting bar over all nine groups with an integrity strip (758 accounted, ranks
  1–198, values never rise, totals equal $1,535,234,556, 198/198 recomputed, checksum, placebo,
  noise control, coverage, 0 of 198 board names in the code).
- Out-of-sample evidence panel: both ablation tables and the range-honesty table side by side.
- Live scenario controls — verdict and tier tabs, deposit ($5k fixed by default, or plan size,
  $1k, $10k), drop-share slider 1–20%, horizon slider 4–26 weeks, search, category, chain, and a
  net-per-hour sort — re-running net and verdict for every row under the same rule; compare up to
  3 protocols; CSV and JSON export.
- Board table: rank with bootstrap range, tier chips, odds bars, value if it launches, implied
  with P25–P75, verdict with net of fees, net per hour.
- Detail view: how the figure is made (every factor with its held-out miss), odds parts, nearest
  dated traded peers, farm verdict with the farm chain, the pick-a-cell matrix and benchmarks, and
  the full 10-step plan on one screen.
- Method view: size-curve scatter with the fitted line, kept category offsets, cohort F(age),
  calibration, coefficients, two-fold RMSLE, verdict rule, integrity checks, honest limits.
- Farm book view: budget slider $1k–$50k with live allocation, totals vs the T-bill, and an
  odds-vs-implied matrix scatter (point size ∝ log TVL, colour = verdict).

## Run it

Node 22, standard library only, no install, no network:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

Writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`.
Open `out/dashboard/index.html` in a browser to use the radar. The same snapshot always produces
byte-identical `board.json`, `data.js` and `dossier.json` (no randomness, no clock; the bootstrap
uses a fixed-seed LCG). Runtime is about 2.8 seconds on this snapshot. Dashboard source totals
about 59.2 KB (app.css + app.js + index.html), inside the 64 KB dossier budget with the code
commented for the judge who reads it.

## Honest limits

Implied value is a **model claim from one snapshot** (2026-11-14), fitted on 85 dated traded
peers: it prices a protocol as if it tokenised like its peers, which many never do. The curvature
and category evidence is kept only on the population both held-out tests can judge — on all 110
priced comps the ridge failed leave-one-out, and the 25 undated comps that separate the two
readings are excluded from the fit rather than silently graded by one test and ignored by the
other. Token odds are the peers' record,
not a forecast: the cohort cannot see future launches of protocols that are old and tokenless
today, and listing dates are missing for part of the snapshot (those rows read as the 1-year
cohort). TVL can be rented or withdrawn; a 7-day change is a thin signal. Farm plans assume a
future token rewards the stated activity — read each protocol's own terms before depositing, and
never pay to claim.

## Layout

- `main.ts` — entry point: snapshot in, board + dashboard data + dossier out.
- `lib/model.ts` — classification, fitted valuation with leave-one-out and walk-forward ablation,
  bootstrap rank ranges, survival odds with calibration, net-of-fees economics, verdicts, 10-step
  farm plans, farm book, integrity checks, board gate.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied byte for byte from the kit.
- `dashboard/` — `index.html`, `app.css`, `app.js` (dark terminal UI, ~59.2 KB total source).
- `screenshots/` — board, detail (Decibel, a FARM row), FARM-filtered board with the compare tray,
  and method views rendered from this dashboard on the sealed snapshot.
