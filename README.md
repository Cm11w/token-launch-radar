# Launch Radar — fitted value, tested twice

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Cm11w/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Cm11w/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for make.fun's **token-radar-01** ("Build the best token launch radar"). Launch Radar prices
every pre-token protocol in the sealed snapshot against the market's own priced peers, with a model
that is **fitted from the snapshot and validated held-out twice** before any number is trusted. The
board ranks 226 farmable protocols by implied token value; a second fitted model estimates token
odds, so the dashboard can also rank by expected value (implied × odds). All 758 protocols in the
snapshot are accounted for in four lanes.

## Coverage: four lanes, 758 protocols

| Lane | Count | What it holds |
| --- | ---: | --- |
| Prime Watchlist | 40 | Every watchlist slug (TVL ≥ $50M, no token). The floor: always on the board. |
| Early Radar | 186 | Every other rankable pre-token protocol, down to the snapshot's $5M floor. |
| Priced & Trading | 416 | Protocols whose token already trades, shown at market value, never model value. |
| Set Aside | 116 | Pre-token rows that are not farmable launches, each with its reason (below). |

40 + 186 + 416 + 116 = 758. The board (Prime + Early) is ranked by implied value; the ledger keeps
the rest priced or explained instead of silently dropped.

**Set Aside rules** (name and category only, no hand-written list): centralised exchanges (42),
versioned pools whose name ends in a release marker such as "V3" (11), and wrapped / bridged /
staked-asset products (63) — wrapper categories (Canonical Bridge, Anchor BTC, Decentralized BTC,
Restaked BTC, Stablecoin Wrapper), names containing "staked", "wrapped" or "bridged", BTC/Bitcoin
asset names, bare stablecoin-ticker names, w-prefixed tickers, Bridge-category names ending in
"Bridge", and Liquid Staking names ending in " SOL". Their TVL is another token's supply, and that
token already trades. The watchlist overrides every rule: a watchlist slug is always ranked.

## Valuation model (radar-2 fitted)

Fitted at run time on the snapshot's **110 priced peers** (traded token, published market cap,
positive TVL; exchanges, versioned pools and wrapper categories excluded):

```
log(mcap) = 8.012 + 0.458 · log(TVL) + offset(category)
implied   = exp(log(mcap))
```

- The slope 0.458 is a **sublinear size curve**: doubling TVL multiplies value by about 1.37, so
  giants compress instead of dominating by size alone.
- Each category offset is **shrunk toward zero by n/(n+5)** (n = priced peers in the category), so
  a category with one peer barely moves off the global curve. Largest offsets: Lending −0.67
  (×0.51, n=14), Basis Trading +0.69 (×1.98, n=7), Liquid Staking −0.55 (×0.58, n=9).
- The global curve and the offsets are fitted jointly by backfitting (three passes).
- Every implied value carries an **uncertainty band** of exp(±1.89), the pooled held-out RMSLE.

### Held-out validation (fold = FNV-1a hash of slug mod 2; RMSLE is the decision metric)

| Fold | RMSLE baseline | RMSLE model | Median APE baseline | Median APE model | MAPE model | R² (log) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 (n=50) | 2.060 | **1.711** | 91.9% | **85.5%** | 324% | 0.18 |
| 1 (n=60) | 2.264 | **2.032** | 87.1% | **82.9%** | 762% | 0.15 |

The baseline is the median priced multiple (0.205× TVL). MAPE is shown for completeness; with
heavy-tailed market caps it is dominated by a few extreme peers, so RMSLE decides. In-sample
R² (log) is 0.31 — reported, never used for selection.

### Candidate terms: tested twice, none kept

A term joins the model only if it beats **both** the base model and the baseline out of sample in
**both** folds:

| Term | Coefficient (fold 0 / 1) | RMSLE base | RMSLE with term | Verdict |
| --- | --- | --- | --- | --- |
| 7-day growth | −10.02 / +3.26 | 1.711 / 2.032 | 1.993 / 2.112 | Rejected (sign flips) |
| Age since listing | −0.20 / +0.15 | 1.711 / 2.032 | 1.766 / 2.070 | Rejected |
| Chain count | +0.10 / −0.13 | 1.711 / 2.032 | 1.717 / 2.039 | Rejected |

The shipped model is therefore the parsimonious size curve plus category offsets. The rejection
table is part of the product: it is the evidence that the retained terms earned their place.

### Noise control

The same pipeline refitted on rotated targets must find nothing: held-out R² is −0.034 (fold 0) and
−0.025 (fold 1), with RMSLE at the null model's level. **PASS** — shuffled data manufactures no
signal, so the real fit's edge over baseline is not an artefact of the fitting machinery.

## Token odds model

A logistic model over all 758 rows: each category's Laplace-smoothed tokenisation base rate is the
prior logit, adjusted by standardised log TVL (β +0.17), age (+0.46), 7-day growth (−0.31) and
chain breadth (+0.24). Held-out, it beats the base rate alone in both folds (AUC 0.721/0.715 vs
0.631/0.652; Brier 0.212/0.213 vs 0.239/0.229). Odds are displayed as a percentage and band
(High ≥ 55%, Medium ≥ 35%, else Low), with a per-protocol breakdown of every contribution.
**Expected value = implied × odds** is a sortable dashboard column; the board itself stays ranked by
implied value. Top expected values on this snapshot: Polymarket International ($45.5M), CCIP
($29.6M), BitFi Basis ($28.0M).

Odds are cross-sectional prevalence — the share of comparable protocols that already tokenised,
adjusted — **not** a launch forecast. The dashboard and this README say so wherever odds appear.

## Farm verdicts and plans

Every board row is **priced before it is recommended**. The verdict — **FARM 53 · WATCH 127 · SKIP
46** on this snapshot — comes from the row's own fitted numbers, never from its rank:

- **FARM** needs all four: token odds ≥ 50%, expected value ≥ $3M, at least two priced peers behind
  the category offset, and no 7-day TVL fall beyond 15%.
- **SKIP** fires on a TVL fall of 25% or more, on odds under 25% with expected value under $1.5M,
  or on a peerless category with odds under 30%.
- **WATCH** is everything else, each row naming its binding constraint (thin peer evidence, modest
  odds, a falling trend, or a small prize). The board's top four by implied value are all WATCH:
  their categories rest on a single priced peer, and the verdict says so.

Each verdict carries its **plan cost**: capital tiered by TVL ($50–$500) plus estimated gas (a $3
test, three tier-rate actions, $2 a week across the hold). Every row then carries a **7-step farm
plan** derived only from the protocol's own record: category playbook (lending supply+borrow, DEX
LP+volume, perps margin+hedge, bridge routes, staking/restaking, RWA mint, prediction positions,
curator vaults, insurance cover, stablecoin mint, yield strategies, plus a generic core-action
plan), a second qualifying action, a weekly cadence, an age-based hold window (30–60 days) with an
odds-aware sizing note, claim security (only the protocol's own published link, never pay to claim),
and a farm log with an unwind trigger. Each step states its action, cost and time. A SKIP verdict
turns its plan into a watch plan — test size only, capital undeposited, with the re-check trigger
that would change the verdict.

## Dashboard

Static, offline, no network calls; it renders `data.js` and **recomputes every implied value from
the fitted coefficients** (226/226 match board.json exactly). It provides:

- KPI strip: 758 scanned, 226 farmable (FARM 53 · WATCH 127 · SKIP 46), watchlist 40/40, held-out
  RMSLE vs baseline, terms kept 0/3, noise control PASS.
- Lane tabs (Farmable / Prime / Early / Priced / Set Aside / All) with search, category, chain and
  TVL-floor filters; sortable columns including Token odds, Expected value and Verdict.
- Charts: implied-value distribution and median priced multiple by category (inline SVG).
- Detail view per protocol: a costed verdict banner (decision, binding reason, plan cost, nearest
  peers), valuation waterfall (size curve × category factor, with band), nearest priced peers with
  their multiples, odds breakdown, an expected-value calculator (deposit / farmer-pool share / hold
  sliders), the 7-step farm plan and risk notes — laid out to share one screen.
- Method panel: fitted equation, fold table (RMSLE and median APE as the decision metrics, MAPE
  shown with its heavy-tail explanation), term-test table, noise control, odds validation, category
  offsets, the verdict rule, integrity checks and honest limits.

## Run it

Node 22, standard library only, no install, no network:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

Writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`.
Open `out/dashboard/index.html` in a browser to use the radar. The same snapshot always produces
byte-identical output (no randomness, no clock; folds keyed by slug hash). Runtime is under a
second on this snapshot.

## Honest limits

Implied value is a **model claim from one snapshot** (2026-11-14), fitted on 110 priced peers: it
prices a protocol as if it tokenised like its peers, which many never do. Categories with a single
priced peer (Risk Curators, the board's largest category) lean on the global curve, and their wide
bands say so. TVL can be rented or withdrawn; a 7-day change is a thin signal; listing dates are
missing for part of the snapshot. Farm plans assume a future token rewards the stated activity —
read each protocol's own terms before depositing, and never pay to claim.

## Layout

- `main.ts` — entry point: snapshot in, board + dashboard data + dossier out.
- `lib/model.ts` — classification, fitted valuation with held-out validation and noise control,
  odds model, peers, risk notes, farm playbooks, board gate checks.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied byte for byte from the kit.
- `dashboard/` — `index.html`, `app.css`, `app.js` (dark terminal UI, ~46 KB total source).
- `screenshots/` — board, detail and filtered views rendered from this dashboard on the sealed
  snapshot.
