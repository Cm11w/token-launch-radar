// Launch Radar model (radar-2): one snapshot in, a ranked farm board plus a priced ledger out.
//
// Two fitted models, both estimated from the snapshot's own rows and both validated held-out before
// any number is trusted:
//
// 1. Valuation. On protocols whose token already trades with a published market cap (the priced
//    training set), fit log(mcap) = a + b*log(TVL) + category offset. The slope b is a sublinear size
//    curve shared by every category; each category offset is shrunk toward zero by n/(n+5), so a
//    category with one priced peer barely moves off the global curve. The fit alternates between the
//    global curve and the offsets (three passes) so the two are mutually consistent. Three candidate
//    terms (7-day growth, age, chain count) are then tested one at a time: a term is kept only if the
//    model with it beats both the base model and the median-multiple baseline out of sample in BOTH
//    deterministic folds (fold = FNV-1a hash of the slug, mod 2). A noise control refits the same
//    pipeline on rotated targets; it must find no signal (held-out R^2 at or below zero).
//    Implied value for a pre-token protocol is exp(a + b*log(TVL) + offset), with an uncertainty band
//    of exp(+/- pooled held-out RMSLE). It is a model claim from one snapshot, never a launch promise.
//
// 2. Token odds. A logistic model of "this protocol already has a token" over all 758 rows: the
//    Laplace-smoothed tokenisation base rate of the protocol's category is the prior logit, adjusted
//    by standardised log TVL, age, growth and chain count. Validated held-out against the base rate
//    alone (AUC and Brier). Odds are a cross-sectional ranking signal, not a launch forecast.
//    Expected value = implied value x odds; the board itself stays ranked by implied value.
//
// Coverage: every one of the 758 protocols lands in exactly one lane. Prime Watchlist (the 40
// watchlist slugs, always on the board) and Early Radar (every other rankable pre-token protocol)
// form the ranked board. Priced & Trading holds protocols whose token already trades. Set Aside
// holds pre-token rows that are not farmable launches: centralised exchanges, versioned pools of a
// parent protocol, and wrapped/bridged/staked-asset products whose token already trades. No protocol
// name is special-cased; the wrapper rules below read only the name and category fields.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-3 fitted + verdicts';
const SHRINK_K = 5;
const BACKFIT_PASSES = 3;
const IMPLIED_CAP = 100_000_000_000;
const DAY_MS = 86_400_000;

export type Lane = 'prime' | 'early' | 'priced' | 'aside';

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  lane: 'prime' | 'early';
  age_days: number | null;
  implied_value_usd: number;
  implied_multiple: number;
  band_lo_usd: number;
  band_hi_usd: number;
  odds: number;
  odds_band: string;
  expected_value_usd: number;
  model: {
    intercept_global: number;
    slope_log_tvl: number;
    category_offset: number;
    category_peers_n: number;
    size_curve_usd: number;
    pooled_rmsle: number;
  };
  farm_steps: string[];
}

/** A priced peer shown in the detail view: a training protocol with its market multiple. */
export interface Peer {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
  same_category: boolean;
}

/** The dashboard's view of one board row, with peers, risk notes and the farm plan attached. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  lane: 'prime' | 'early';
  implied_value_usd: number;
  implied_multiple: number;
  band_lo_usd: number;
  band_hi_usd: number;
  size_curve_usd: number;
  category_factor: number;
  category_offset: number;
  term_contrib: number;
  odds: number;
  odds_band: string;
  expected_value_usd: number;
  odds_parts: { label: string; contribution: number }[];
  peers: Peer[];
  risk_notes: string[];
  farm_steps: string[];
  verdict: 'FARM' | 'WATCH' | 'SKIP';
  verdict_reason: string;
  plan_capital_usd: number;
  plan_gas_usd: number;
}

/** One non-board protocol in the priced ledger, with the reason it is not ranked. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  age_days: number | null;
  lane: 'priced' | 'aside';
  reason: string;
}

export interface FoldMetrics {
  fold: number;
  n_test: number;
  baseline: { rmsle: number; mape_pct: number; median_ape_pct: number };
  model: { rmsle: number; mape_pct: number; median_ape_pct: number; r2_log: number };
}

export interface TermTest {
  term: string;
  label: string;
  coef_fold0: number;
  coef_fold1: number;
  rmsle_base: number[];
  rmsle_term: number[];
  rmsle_baseline: number[];
  retained: boolean;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  counts: { scanned: number; board: number; prime: number; early: number; priced: number; aside: number; train_n: number; watchlist: number; verdicts: { farm: number; watch: number; skip: number } };
  valuation: {
    intercept_global: number;
    slope_log_tvl: number;
    shrink_k: number;
    baseline_multiple: number;
    pooled_rmsle: number;
    categories: { category: string; offset: number; factor: number; n: number; median_multiple: number | null }[];
    folds: FoldMetrics[];
    terms: TermTest[];
    retained_terms: string[];
    noise: { folds: { fold: number; rmsle_model: number; rmsle_null: number; r2_log: number }[]; pass: boolean };
    train_r2_log: number;
  };
  odds_model: {
    beta: { log_tvl: number; age_years: number; growth: number; log_chains: number };
    intercept_adj: number;
    folds: { fold: number; auc_base: number; auc_full: number; brier_base: number; brier_full: number }[];
    base_rates: { category: string; rate: number; n: number; tokenised: number }[];
  };
  rows: RadarRow[];
  ledger: LedgerRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all: no market cap, no CoinGecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A name ending in a release marker is a versioned pool of a parent protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories whose rows are wrappers or chain infrastructure by definition, not new launches. */
const WRAPPER_CATEGORIES = new Set(['Canonical Bridge', 'Anchor BTC', 'Decentralized BTC', 'Restaked BTC', 'Stablecoin Wrapper']);

/**
 * Whether a pre-token row is a wrapped, bridged or staked-asset product: its TVL is another token's
 * supply held in a wrapper, and that token already trades. Reads only name and category: wrapper
 * categories, "staked"/"wrapped"/"bridged" in the name, a BTC/Bitcoin asset name, a bare stablecoin
 * ticker name, a w-prefixed ticker name (wTAO), a Bridge-category name ending in "Bridge", and a
 * Liquid Staking name ending in " SOL" (an exchange or wallet staking product).
 */
export function isWrapperProduct(p: SnapshotProtocol): boolean {
  const cat = p.category ?? '';
  if (WRAPPER_CATEGORIES.has(cat)) return true;
  const lower = p.name.toLowerCase();
  if (lower.includes('staked') || lower.includes('wrapped') || lower.includes('bridged')) return true;
  if (lower.includes('btc') || lower.includes('bitcoin')) return true;
  if (/^(usdt|usdc|dai)\d*x?$/.test(lower)) return true;
  if (/^w[A-Z]{2,}$/.test(p.name)) return true;
  if (cat === 'Bridge' && lower.endsWith('bridge')) return true;
  if (cat === 'Liquid Staking' && p.name.endsWith(' SOL')) return true;
  return false;
}

/** The lane one protocol lands in, with the ledger reason for non-board rows. The watchlist is a floor. */
export function classify(p: SnapshotProtocol, watchlist: Set<string>): { lane: Lane; reason: string } {
  if (watchlist.has(p.slug)) return { lane: 'prime', reason: '' };
  if (!isPreToken(p)) {
    return {
      lane: 'priced',
      reason:
        p.mcap_usd !== null
          ? 'Token already trades — the market cap is a fact, not a model claim.'
          : 'Token recorded in the snapshot; no market cap is published for it.',
    };
  }
  if (p.category === 'CEX') return { lane: 'aside', reason: 'Centralised exchange — any token would be an exchange token, not a farmable protocol launch.' };
  if (VERSIONED.test(p.name)) return { lane: 'aside', reason: 'Versioned pool of a parent protocol — farming activity belongs to the parent, not to this pool.' };
  if (isWrapperProduct(p)) return { lane: 'aside', reason: "Wrapped, bridged or staked-asset product — its TVL is another token's supply, and that token already trades." };
  return { lane: 'early', reason: '' };
}

/** FNV-1a 32-bit hash of a slug: the deterministic fold key, identical on every run. */
export function hashSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const foldOf = (p: SnapshotProtocol): number => hashSlug(p.slug) % 2;
const catOf = (p: SnapshotProtocol): string => p.category ?? 'Other';
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Candidate valuation terms, in the units the fit uses. */
function termValue(term: string, p: SnapshotProtocol, asOf: string): number {
  if (term === 'growth') return clamp(p.change_7d ?? 0, -50, 100) / 100;
  if (term === 'age') return Math.min((ageDays(asOf, p.listed_at) ?? 365) / 365, 5);
  return Math.log1p(p.chains.length); // chains
}

const TERM_LABELS: Record<string, string> = {
  growth: '7-day TVL growth (clamped -50%..+100%, per 100%)',
  age: 'Age since listing (years, capped at 5; unknown = 1)',
  chains: 'Chain count, log(1 + chains)',
};

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    const d = m[c]![c]!;
    for (let j = c; j <= n; j++) m[c]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r !== c && m[r]![c] !== 0) {
        const f = m[r]![c]!;
        for (let j = c; j <= n; j++) m[r]![j]! -= f * m[c]![j]!;
      }
    }
  }
  return m.map((row) => row[n]!);
}

/** Ordinary least squares on column-major design `cols` (cols[0] is the intercept column). */
function ols(cols: number[][], y: number[]): number[] {
  const n = cols.length;
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    a.push([]);
    let bi = 0;
    for (let k = 0; k < y.length; k++) bi += cols[i]![k]! * y[k]!;
    b.push(bi);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k < y.length; k++) s += cols[i]![k]! * cols[j]![k]!;
      a[i]!.push(s);
    }
  }
  return solveLinear(a, b);
}

interface ValuationFit {
  a: number;
  b: number;
  coefs: Record<string, number>;
  offsets: Map<string, number>;
  catN: Map<string, number>;
}

/**
 * Fit log(mcap) = a + b*log(TVL) + sum(coef * term) + category offset by backfitting: fit the global
 * curve on offset-adjusted targets, then set each category offset to its shrunk mean residual,
 * n/(n+SHRINK_K) of the way from zero. Three passes; the result is deterministic.
 */
function fitValuation(rows: SnapshotProtocol[], terms: string[], asOf: string): ValuationFit {
  const offsets = new Map<string, number>();
  const catN = new Map<string, number>();
  for (const p of rows) catN.set(catOf(p), (catN.get(catOf(p)) ?? 0) + 1);
  let beta: number[] = [];
  for (let pass = 0; pass < BACKFIT_PASSES; pass++) {
    const y = rows.map((p) => Math.log(p.mcap_usd!) - (offsets.get(catOf(p)) ?? 0));
    const cols: number[][] = [rows.map(() => 1), rows.map((p) => Math.log(p.tvl_usd))];
    for (const t of terms) cols.push(rows.map((p) => termValue(t, p, asOf)));
    beta = ols(cols, y);
    const resid = new Map<string, number[]>();
    rows.forEach((p, i) => {
      let pred = 0;
      for (let j = 0; j < cols.length; j++) pred += beta[j]! * cols[j]![i]!;
      const r = Math.log(p.mcap_usd!) - pred;
      const list = resid.get(catOf(p)) ?? [];
      list.push(r);
      resid.set(catOf(p), list);
    });
    for (const [c, list] of resid) {
      const mean = list.reduce((s, v) => s + v, 0) / list.length;
      offsets.set(c, (list.length / (list.length + SHRINK_K)) * mean);
    }
  }
  const coefs: Record<string, number> = {};
  terms.forEach((t, i) => {
    coefs[t] = beta[2 + i]!;
  });
  return { a: beta[0]!, b: beta[1]!, coefs, offsets, catN };
}

function predictLog(fit: ValuationFit, p: SnapshotProtocol, asOf: string): number {
  let v = fit.a + fit.b * Math.log(p.tvl_usd) + (fit.offsets.get(catOf(p)) ?? 0);
  for (const [t, c] of Object.entries(fit.coefs)) v += c * termValue(t, p, asOf);
  return v;
}

const predictMcap = (fit: ValuationFit, p: SnapshotProtocol, asOf: string): number => Math.exp(predictLog(fit, p, asOf));

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function metrics(rows: SnapshotProtocol[], pred: (p: SnapshotProtocol) => number): { rmsle: number; mape_pct: number; median_ape_pct: number; r2_log: number } {
  let se = 0;
  const apes: number[] = [];
  const ys = rows.map((p) => Math.log(p.mcap_usd!));
  const mu = ys.reduce((s, v) => s + v, 0) / ys.length;
  let ss = 0;
  rows.forEach((p, i) => {
    const e = Math.log(pred(p)) - ys[i]!;
    se += e * e;
    ss += (ys[i]! - mu) * (ys[i]! - mu);
    apes.push(Math.abs(pred(p) - p.mcap_usd!) / p.mcap_usd!);
  });
  return {
    rmsle: Math.sqrt(se / rows.length),
    mape_pct: (apes.reduce((s, v) => s + v, 0) / apes.length) * 100,
    median_ape_pct: median(apes) * 100,
    r2_log: 1 - se / ss,
  };
}

/** The priced training set: a traded token with a published market cap, priced like a DeFi protocol. */
function trainingRows(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) =>
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      p.category !== 'CEX' &&
      !VERSIONED.test(p.name) &&
      !WRAPPER_CATEGORIES.has(p.category ?? ''),
  );
}

interface ValuationReport {
  fit: ValuationFit;
  retained: string[];
  baselineMultiple: number;
  pooledRmsle: number;
  folds: FoldMetrics[];
  terms: TermTest[];
  noise: RadarData['valuation']['noise'];
  trainR2: number;
}

/**
 * Validate the valuation model held-out, decide the retained terms, run the noise control, and fit
 * the final model on every training row. A candidate term survives only if the model carrying it
 * beats the base model AND the median-multiple baseline on RMSLE in both folds.
 */
function valuationReport(snapshot: Snapshot, train: SnapshotProtocol[]): ValuationReport {
  const asOf = snapshot.as_of;
  const folds: SnapshotProtocol[][] = [train.filter((p) => foldOf(p) === 0), train.filter((p) => foldOf(p) === 1)];
  const baselineOf = (rows: SnapshotProtocol[]): number => median(rows.map((p) => p.mcap_usd! / p.tvl_usd));

  const foldMetrics: FoldMetrics[] = [];
  const baseRmsle: number[] = [];
  const baselineRmsle: number[] = [];
  for (let k = 0; k < 2; k++) {
    const test = folds[k]!;
    const tr = folds[1 - k]!;
    const mult = baselineOf(tr);
    const base = metrics(test, (p) => mult * p.tvl_usd);
    const fit = fitValuation(tr, [], asOf);
    const model = metrics(test, (p) => predictMcap(fit, p, asOf));
    baseRmsle.push(model.rmsle);
    baselineRmsle.push(base.rmsle);
    foldMetrics.push({
      fold: k,
      n_test: test.length,
      baseline: { rmsle: round6(base.rmsle), mape_pct: round4(base.mape_pct), median_ape_pct: round4(base.median_ape_pct) },
      model: { rmsle: round6(model.rmsle), mape_pct: round4(model.mape_pct), median_ape_pct: round4(model.median_ape_pct), r2_log: round6(model.r2_log) },
    });
  }

  const terms: TermTest[] = [];
  const retained: string[] = [];
  for (const term of ['growth', 'age', 'chains']) {
    const rmsleTerm: number[] = [];
    const coefs: number[] = [];
    for (let k = 0; k < 2; k++) {
      const fit = fitValuation(folds[1 - k]!, [term], asOf);
      coefs.push(fit.coefs[term]!);
      rmsleTerm.push(metrics(folds[k]!, (p) => predictMcap(fit, p, asOf)).rmsle);
    }
    const keep = rmsleTerm.every((r, k) => r < baseRmsle[k]! && r < baselineRmsle[k]!);
    if (keep) retained.push(term);
    terms.push({
      term,
      label: TERM_LABELS[term]!,
      coef_fold0: round6(coefs[0]!),
      coef_fold1: round6(coefs[1]!),
      rmsle_base: baseRmsle.map(round6),
      rmsle_term: rmsleTerm.map(round6),
      rmsle_baseline: baselineRmsle.map(round6),
      retained: keep,
    });
  }

  // Pooled out-of-sample RMSLE of the final specification: every training row predicted by the
  // fold model that never saw it. This is the width of the uncertainty band on the board.
  let se = 0;
  for (let k = 0; k < 2; k++) {
    const fit = fitValuation(folds[1 - k]!, retained, asOf);
    for (const p of folds[k]!) {
      const e = predictLog(fit, p, asOf) - Math.log(p.mcap_usd!);
      se += e * e;
    }
  }
  const pooledRmsle = Math.sqrt(se / train.length);

  // Noise control: rotate the targets by 37 rows in slug order, refit the base pipeline, and
  // require that it finds nothing — held-out R^2 at or below zero in both folds.
  const bySlugOrder = [...train].sort((x, y) => (x.slug < y.slug ? -1 : 1));
  const rotated = bySlugOrder.map((p, i) => ({ ...p, mcap_usd: bySlugOrder[(i + 37) % bySlugOrder.length]!.mcap_usd }));
  const noiseFolds: { fold: number; rmsle_model: number; rmsle_null: number; r2_log: number }[] = [];
  let noisePass = true;
  for (let k = 0; k < 2; k++) {
    const tr = rotated.filter((p) => foldOf(p) === 1 - k);
    const te = rotated.filter((p) => foldOf(p) === k);
    const fit = fitValuation(tr, [], asOf);
    const model = metrics(te, (p) => predictMcap(fit, p, asOf));
    const nullPred = Math.exp(tr.reduce((s, p) => s + Math.log(p.mcap_usd!), 0) / tr.length);
    const nul = metrics(te, () => nullPred);
    if (model.r2_log > 0) noisePass = false;
    noiseFolds.push({ fold: k, rmsle_model: round6(model.rmsle), rmsle_null: round6(nul.rmsle), r2_log: round6(model.r2_log) });
  }

  const fit = fitValuation(train, retained, asOf);
  const trainR2 = metrics(train, (p) => predictMcap(fit, p, asOf)).r2_log;
  return { fit, retained, baselineMultiple: baselineOf(train), pooledRmsle, folds: foldMetrics, terms, noise: { folds: noiseFolds, pass: noisePass }, trainR2 };
}

// ---------------------------------------------------------------- token odds

const tokenised = (p: SnapshotProtocol): number => (isPreToken(p) ? 0 : 1);

function oddsFeatures(p: SnapshotProtocol, asOf: string): number[] {
  return [
    Math.log(p.tvl_usd),
    Math.min((ageDays(asOf, p.listed_at) ?? 365) / 365, 5),
    clamp(p.change_7d ?? 0, -50, 100) / 100,
    Math.log1p(p.chains.length),
  ];
}

interface OddsFit {
  baseRates: Map<string, { rate: number; n: number; tokenised: number }>;
  mu: number[];
  sd: number[];
  beta: number[];
  b0: number;
}

function baseRatesOf(rows: SnapshotProtocol[], categories: string[]): Map<string, { rate: number; n: number; tokenised: number }> {
  const out = new Map<string, { rate: number; n: number; tokenised: number }>();
  for (const c of categories) {
    const rs = rows.filter((p) => catOf(p) === c);
    const t = rs.reduce((s, p) => s + tokenised(p), 0);
    out.set(c, { rate: (t + 1) / (rs.length + 2), n: rs.length, tokenised: t });
  }
  return out;
}

/**
 * Fit the odds model by plain gradient descent on the logistic loss with a small L2 pull: fixed
 * iterations, fixed step, no randomness, so every run lands on the same coefficients. The category
 * base-rate logit is a fixed offset; the four standardised features adjust it.
 */
function fitOdds(rows: SnapshotProtocol[], categories: string[], asOf: string): OddsFit {
  const baseRates = baseRatesOf(rows, categories);
  const raw = rows.map((p) => oddsFeatures(p, asOf));
  const mu = [0, 1, 2, 3].map((j) => raw.reduce((s, r) => s + r[j]!, 0) / raw.length);
  const sd = [0, 1, 2, 3].map((j) => {
    const v = raw.reduce((s, r) => s + (r[j]! - mu[j]!) * (r[j]! - mu[j]!), 0) / raw.length;
    return Math.sqrt(v) || 1;
  });
  const x = raw.map((r) => r.map((v, j) => (v - mu[j]!) / sd[j]!));
  const y = rows.map(tokenised);
  const offset = rows.map((p) => {
    const r = baseRates.get(catOf(p))!.rate;
    return Math.log(r / (1 - r));
  });
  const beta = [0, 0, 0, 0];
  let b0 = 0;
  const lr = 0.3;
  const l2 = 1.0;
  for (let it = 0; it < 300; it++) {
    const gb = [0, 0, 0, 0];
    let g0 = 0;
    for (let i = 0; i < rows.length; i++) {
      let z = offset[i]! + b0;
      for (let j = 0; j < 4; j++) z += beta[j]! * x[i]![j]!;
      const e = 1 / (1 + Math.exp(-z)) - y[i]!;
      g0 += e;
      for (let j = 0; j < 4; j++) gb[j]! += e * x[i]![j]!;
    }
    b0 -= (lr * g0) / rows.length;
    for (let j = 0; j < 4; j++) beta[j]! -= lr * (gb[j]! / rows.length + (l2 * beta[j]!) / rows.length);
  }
  return { baseRates, mu, sd, beta, b0 };
}

function oddsOf(fit: OddsFit, p: SnapshotProtocol, asOf: string): number {
  const r = fit.baseRates.get(catOf(p))!.rate;
  const feats = oddsFeatures(p, asOf);
  let z = Math.log(r / (1 - r)) + fit.b0;
  for (let j = 0; j < 4; j++) z += fit.beta[j]! * ((feats[j]! - fit.mu[j]!) / fit.sd[j]!);
  return 1 / (1 + Math.exp(-z));
}

function auc(rows: SnapshotProtocol[], pred: (p: SnapshotProtocol) => number): number {
  const pos = rows.filter((p) => tokenised(p) === 1).map(pred);
  const neg = rows.filter((p) => tokenised(p) === 0).map(pred);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

const brier = (rows: SnapshotProtocol[], pred: (p: SnapshotProtocol) => number): number =>
  rows.reduce((s, p) => s + (pred(p) - tokenised(p)) * (pred(p) - tokenised(p)), 0) / rows.length;

const oddsBand = (odds: number): string => (odds >= 0.55 ? 'High' : odds >= 0.35 ? 'Medium' : 'Low');

// ---------------------------------------------------------------- peers and risk

/** The five nearest priced peers by log-TVL distance, same category first, then the wider market. */
function peersFor(p: SnapshotProtocol, train: SnapshotProtocol[]): Peer[] {
  const byDistance = [...train].sort((x, y) => {
    const dx = Math.abs(Math.log(x.tvl_usd) - Math.log(p.tvl_usd));
    const dy = Math.abs(Math.log(y.tvl_usd) - Math.log(p.tvl_usd));
    return dx - dy || (x.slug < y.slug ? -1 : 1);
  });
  const same = byDistance.filter((t) => catOf(t) === catOf(p));
  const picked: SnapshotProtocol[] = [];
  for (const t of same) if (picked.length < 5) picked.push(t);
  if (picked.length < 5) for (const t of byDistance) if (picked.length < 5 && !picked.includes(t)) picked.push(t);
  return picked.map((t) => ({
    slug: t.slug,
    name: t.name,
    category: t.category,
    tvl_usd: t.tvl_usd,
    mcap_usd: t.mcap_usd!,
    multiple: round4(t.mcap_usd! / t.tvl_usd),
    same_category: catOf(t) === catOf(p),
  }));
}

/** Up to three risk notes read off the protocol's own record and the model's evidence behind it. */
function riskNotes(p: SnapshotProtocol, age: number | null, catPeers: number, odds: number): string[] {
  const notes: string[] = [];
  if (age !== null && age < 180) notes.push(`Young protocol: listed ${age} days before the snapshot. Young protocols fail more often; size the position for that.`);
  if (age === null) notes.push('No listing date in the snapshot, so the age reading is a placeholder and the odds carry wider error.');
  if (p.change_7d !== null && p.change_7d < -20) notes.push(`TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in seven days. A shrinking protocol may be losing the users a token would reward.`);
  if (catPeers < 3) notes.push(`Only ${catPeers} priced peer${catPeers === 1 ? '' : 's'} in this category, so the value leans on the global size curve and the band is the honest part of the estimate.`);
  if (p.chains.length <= 1) notes.push('Single-chain protocol: one chain outage or incentive change reaches the whole position.');
  if (odds < 0.35) notes.push('Low token odds: most comparable protocols in the snapshot never tokenised. Treat any reward as a bonus, not the thesis.');
  if (p.tvl_usd < 10_000_000) notes.push('Small TVL: a modest exit by other farmers moves this protocol, and thin liquidity cuts both ways.');
  return notes.slice(0, 3);
}

// ---------------------------------------------------------------- farm plans

/** A farm step before it is flattened to the board's string form. */
interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A step as one string: its action, then its cost and time, inside the gate's 20..600 characters. */
function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

const chainOf = (p: SnapshotProtocol): string => (p.chains.length > 0 ? p.chains[0]! : 'its main chain');
const secondChainOf = (p: SnapshotProtocol): string => (p.chains.length > 1 ? p.chains[1]! : chainOf(p));

/** Capital for one farm position, tiered by the protocol's own TVL so size follows the protocol. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 300_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 30_000_000) return 100;
  return 50;
}

const gasFor = (capital: number): number => (capital >= 250 ? 10 : capital >= 100 ? 6 : 3);

/** Hold window from age: younger protocols get a longer qualifying window across more snapshots. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

interface Playbook {
  primary: string;
  secondary: string;
  weekly: string;
}

/** The category playbook: the core action, a second qualifying action, and the weekly cadence verb. */
function playbookFor(p: SnapshotProtocol, capital: number): Playbook {
  const name = p.name;
  const chain = chainOf(p);
  const chain2 = secondChainOf(p);
  const c = catOf(p);
  const inGroup = (...cats: string[]): boolean => cats.includes(c);
  if (inGroup('Lending', 'CDP', 'CDP Manager', 'Collateral Management', 'Collateral Markets', 'Uncollateralized Lending')) {
    return {
      primary: `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it (under 30% of the supply) so the wallet reads as both lender and borrower.`,
      secondary: `Repay half the borrow after a week and borrow again, keeping the supply untouched; a borrow-and-repay cycle is the activity lending snapshots usually count.`,
      weekly: 'top up the supply by a small amount or adjust the borrow once',
    };
  }
  if (inGroup('Dexs', 'Liquidity Manager')) {
    return {
      primary: `Provide $${capital} of liquidity to ${name}'s deepest stable or blue-chip pool on ${chain}, split across the pool's two assets, and keep the LP position open.`,
      secondary: `Route two or three real swaps through ${name} on ${chain2} in the same week so the wallet shows both liquidity and trading volume.`,
      weekly: 'make one swap and, if the pool range needs it, rebalance the LP position once',
    };
  }
  if (inGroup('Derivatives', 'Options', 'Options Vault', 'Interest Rate Derivatives', 'Synthetics', 'Basis Trading')) {
    return {
      primary: `Deposit $${capital} of USDC as margin on ${name} (${chain}) and open one small hedged position, sized so a normal move cannot liquidate it.`,
      secondary: `Close the first position after a few days and open a second small one in the opposite direction, so the wallet shows repeated, deliberate trading rather than one click.`,
      weekly: 'open and close one small position and record the fees paid',
    };
  }
  if (inGroup('Bridge', 'Cross Chain Bridge')) {
    return {
      primary: `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds in one real action on the destination chain instead of bridging straight back.`,
      secondary: `Bridge a smaller amount back on a different day, so the route is used in both directions across separate snapshots.`,
      weekly: 'make one small bridge transfer and one on-chain action with the bridged funds',
    };
  }
  if (inGroup('Liquid Staking', 'Staking Pool', 'Restaking', 'Liquid Restaking')) {
    return {
      primary: `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token in the same wallet.`,
      secondary: `If ${name} offers restaking or a points programme for the receipt, opt the receipt in once and leave it there; moving it between wallets usually breaks the streak.`,
      weekly: 'check the receipt balance and claim any staking rewards into the same wallet',
    };
  }
  if (inGroup('RWA')) {
    return {
      primary: `Mint or buy $${capital} of ${name}'s yield-bearing asset on ${chain} through its own app, completing any identity check the issuer requires.`,
      secondary: `Hold the asset in the farming wallet and reinvest the first yield payment back into the same asset, so the balance grows inside the protocol.`,
      weekly: 'check the yield accrual and reinvest it once',
    };
  }
  if (inGroup('Prediction Market')) {
    return {
      primary: `Fund $${capital} on ${name} (${chain}) and place small positions in two or three of its most liquid markets rather than one large bet.`,
      secondary: `Let at least one position settle naturally instead of selling early; settled positions are the clearest record of real use.`,
      weekly: 'place one small position in a liquid market and record the outcome',
    };
  }
  if (inGroup('Risk Curators', 'Onchain Capital Allocator')) {
    return {
      primary: `Deposit $${capital} into a ${name} vault on ${chain} after reading which markets the curator allocates to, and keep the vault shares in the farming wallet.`,
      secondary: `Add a second, smaller deposit to a different ${name} vault on ${chain2} so the wallet shows breadth across the curator's book, not one vault.`,
      weekly: 'check the vault allocation and top up the smaller deposit once',
    };
  }
  if (inGroup('Insurance')) {
    return {
      primary: `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold, and keep the policy active for its full term.`,
      secondary: `Renew or extend the cover once before it lapses; a continuous policy is a stronger usage record than a single purchase.`,
      weekly: 'check the policy status and the covered protocol once',
    };
  }
  if (inGroup('Dual-Token Stablecoin', 'Algo-Stables', 'Stablecoin Issuer', 'Stablecoin Wrapper')) {
    return {
      primary: `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the farming wallet rather than selling it on.`,
      secondary: `Put half the stable balance into ${name}'s own yield or savings option if it offers one, keeping the other half liquid in the wallet.`,
      weekly: 'mint or redeem a small amount once so the wallet stays active on both sides',
    };
  }
  if (inGroup('Yield', 'Yield Aggregator', 'Leveraged Farming', 'Farm')) {
    return {
      primary: `Deposit $${capital} of USDC into ${name}'s main strategy on ${chain}, choosing the strategy whose underlying protocol you would hold anyway.`,
      secondary: `Compound the first rewards back into the same strategy instead of withdrawing them; compounding is the behaviour yield snapshots reward.`,
      weekly: 'compound rewards once and check the strategy still points at the same underlying market',
    };
  }
  return {
    primary: `Use ${name}'s core product on ${chain} with $${capital}: deposit, swap or stake through its own app, whichever action the protocol is built around.`,
    secondary: `Repeat the core action once on ${chain2} or in a second market, so the wallet shows use beyond a single first transaction.`,
    weekly: 'repeat the core action once at small size',
  };
}

/** A costed farm verdict: the decision, the binding reason, and what running the plan costs. */
export interface FarmVerdict {
  label: 'FARM' | 'WATCH' | 'SKIP';
  reason: string;
  capital_usd: number;
  gas_usd: number;
}

/**
 * The verdict prices the plan before recommending it. FARM needs all four: odds at least 50%,
 * expected value at least $3M, at least two priced peers behind the category offset, and no sharp
 * 7-day TVL fall. SKIP fires on a collapsing TVL, weak odds with thin expected value, or a category
 * with no priced peer and weak odds. Everything else is WATCH, with the binding constraint named.
 * Gas is the plan's own arithmetic: $3 test + setup, second action and unwind at the tier rate +
 * $2 a week across the hold.
 */
export function farmVerdict(p: SnapshotProtocol, age: number | null, implied: number, odds: number, peersN: number): FarmVerdict {
  const capital = capitalFor(p);
  const gas = gasFor(capital);
  const hold = holdDaysFor(age);
  const gasTotal = 3 + 3 * gas + 2 * Math.ceil(hold / 7);
  const ev = implied * odds;
  const change = p.change_7d ?? 0;
  const pct = Math.round(odds * 100);
  const evM = '$' + (ev / 1_000_000).toFixed(1) + 'M';
  let label: FarmVerdict['label'];
  let reason: string;
  if (odds >= 0.5 && ev >= 3_000_000 && peersN >= 2 && change > -15) {
    label = 'FARM';
    reason = `Odds ${pct}% on ${peersN} priced peers with ${evM} expected value — the plan below is worth running at the stated size.`;
  } else if (change <= -25) {
    label = 'SKIP';
    reason = `TVL fell ${Math.abs(change).toFixed(1)}% in 7 days — farming into an exit buys snapshots of a shrinking protocol. Wait for the fall to stop.`;
  } else if (odds < 0.25 && ev < 1_500_000) {
    label = 'SKIP';
    reason = `Odds ${pct}% and only ${evM} expected value — the likely reward does not cover the attention, let alone the risk.`;
  } else if (peersN === 0 && odds < 0.3) {
    label = 'SKIP';
    reason = `No priced peer in this category and odds of ${pct}% — the implied value rests on the global curve alone, with weak odds behind it.`;
  } else {
    label = 'WATCH';
    reason =
      peersN < 2
        ? `${evM} expected value at ${pct}% odds, but the category rests on ${peersN === 0 ? 'no priced peer' : 'a single priced peer'} — farm small, or wait for a second peer to print.`
        : odds < 0.5
          ? `${peersN} priced peers back the value, but odds are ${pct}% — keep any position small until the odds or the evidence improves.`
          : change <= -15
            ? `Odds ${pct}% and ${evM} expected value, but TVL is down ${Math.abs(change).toFixed(1)}% in 7 days — let the trend settle before depositing.`
            : `Odds ${pct}% on ${peersN} priced peers, but expected value is ${evM} — a modest prize; farm only with capital you would park here anyway.`;
  }
  return { label, reason, capital_usd: capital, gas_usd: gasTotal };
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. Derived only from the
 * protocol's own record (category, chains, TVL, age), the model's odds and the verdict, never from
 * a name list. A SKIP verdict turns the plan into a watch plan: test size only, capital undeposited.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, odds: number, verdict: FarmVerdict['label'] = 'WATCH'): string[] {
  const capital = capitalFor(p);
  const gas = gasFor(capital);
  const hold = holdDaysFor(age);
  const book = playbookFor(p, capital);
  const oddsNote =
    odds >= 0.55
      ? 'The odds model rates this protocol High, so the full hold is worth completing.'
      : odds >= 0.35
        ? 'The odds model rates this protocol Medium, so keep the position at the stated size and no larger.'
        : 'The odds model rates this protocol Low, so treat the yield or utility as the return and any token as a bonus.';
  const steps: FarmStep[] = [
    {
      text: `Set up a fresh wallet that holds only the funds you plan to farm with, keep its seed phrase offline, and prove the route with a $10 test transaction before moving the full amount.`,
      cost: 'under $3 of gas for the test',
      time: '10 minutes',
    },
    {
      text: book.primary,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: book.secondary,
      cost: `about $${gas} of gas and no new capital`,
      time: '10 minutes',
    },
    verdict === 'SKIP'
      ? {
          text: `Once a week, check TVL and protocol activity without adding capital. The verdict is SKIP, so the wallet stays funded but undeposited while the reason above stands.`,
          cost: 'no gas while watching',
          time: '10 minutes a week',
        }
      : {
          text: `Once a week, ${book.weekly}. One real action a week beats ten in one day: snapshots taken weeks apart are what separate a user from a sybil.`,
          cost: 'about $2 of gas a week',
          time: '10 minutes a week',
        },
    verdict === 'SKIP'
      ? {
          text: `Re-check the verdict at day ${hold}: deposit only if TVL has stabilised, the odds have risen, or a priced peer has appeared in the category. Until then the test deposit is the whole position.`,
          cost: 'no capital at risk while waiting',
          time: `${hold} days`,
        }
      : {
          text: `Hold the position for at least ${hold} days so the activity lands in more than one snapshot window. ${oddsNote}`,
          cost: `the $${capital} stays in the position; the risk is the protocol, not a fee`,
          time: `${hold} days`,
        },
    {
      text: `Check the protocol's own points or rewards page weekly, and claim only from the link the protocol itself publishes. Never pay to claim, never sign a transaction a stranger sent you, and treat any "claim now" message outside the app as fraud.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Keep a farm log: wallet, dates, amounts and transaction hashes for every step. Review it at day ${hold}: if TVL has fallen by more than a third since you entered, or the protocol has gone quiet, unwind in the reverse order and keep the log.`,
      cost: `about $${gas} of gas to unwind`,
      time: '15 minutes',
    },
  ];
  return steps.map(stepText);
}

// ---------------------------------------------------------------- build

/** The protocols the board ranks, strongest implied value first, with ranks 1..n. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const watchlist = new Set(snapshot.watchlist);
  const train = trainingRows(snapshot);
  const val = valuationReport(snapshot, train);
  const categories = [...new Set(snapshot.protocols.map(catOf))].sort();
  const oddsFit = fitOdds(snapshot.protocols, categories, snapshot.as_of);
  const oddsFolds = [0, 1].map((k) => {
    const tr = snapshot.protocols.filter((p) => foldOf(p) === 1 - k);
    const te = snapshot.protocols.filter((p) => foldOf(p) === k);
    const rates = baseRatesOf(tr, categories);
    const fit = fitOdds(tr, categories, snapshot.as_of);
    return {
      fold: k,
      auc_base: round6(auc(te, (p) => rates.get(catOf(p))!.rate)),
      auc_full: round6(auc(te, (p) => oddsOf(fit, p, snapshot.as_of))),
      brier_base: round6(brier(te, (p) => rates.get(catOf(p))!.rate)),
      brier_full: round6(brier(te, (p) => oddsOf(fit, p, snapshot.as_of))),
    };
  });

  const bandFactor = Math.exp(val.pooledRmsle);
  const scored: { p: SnapshotProtocol; lane: 'prime' | 'early'; implied: number; sizeCurve: number; odds: number; age: number | null }[] = [];
  const ledger: LedgerRow[] = [];
  let prime = 0;
  let early = 0;
  let priced = 0;
  let aside = 0;
  for (const p of snapshot.protocols) {
    const { lane, reason } = classify(p, watchlist);
    const age = ageDays(snapshot.as_of, p.listed_at);
    if (lane === 'prime' || lane === 'early') {
      if (lane === 'prime') prime++;
      else early++;
      const sizeCurve = Math.exp(val.fit.a + val.fit.b * Math.log(p.tvl_usd));
      const implied = clamp(Math.round(predictMcap(val.fit, p, snapshot.as_of)), 1, IMPLIED_CAP);
      scored.push({ p, lane, implied, sizeCurve, odds: round4(oddsOf(oddsFit, p, snapshot.as_of)), age });
    } else {
      if (lane === 'priced') priced++;
      else aside++;
      ledger.push({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d, mcap_usd: p.mcap_usd, age_days: age, lane, reason });
    }
  }
  if (prime + early + priced + aside !== snapshot.protocols.length) throw new SnapshotError('lanes do not sum to the snapshot');
  scored.sort((x, y) => y.implied - x.implied || (x.p.slug < y.p.slug ? -1 : 1));
  ledger.sort((x, y) => y.tvl_usd - x.tvl_usd || (x.slug < y.slug ? -1 : 1));

  const verdicts = new Map<string, FarmVerdict>();
  const board: BoardRow[] = scored.map((s, i) => {
    const offset = val.fit.offsets.get(catOf(s.p)) ?? 0;
    const verdict = farmVerdict(s.p, s.age, s.implied, s.odds, val.fit.catN.get(catOf(s.p)) ?? 0);
    verdicts.set(s.p.slug, verdict);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      lane: s.lane,
      age_days: s.age,
      implied_value_usd: s.implied,
      implied_multiple: round4(s.implied / s.p.tvl_usd),
      band_lo_usd: Math.max(1, Math.round(s.implied / bandFactor)),
      band_hi_usd: Math.round(s.implied * bandFactor),
      odds: s.odds,
      odds_band: oddsBand(s.odds),
      expected_value_usd: Math.round(s.implied * s.odds),
      model: {
        intercept_global: val.fit.a,
        slope_log_tvl: val.fit.b,
        category_offset: offset,
        category_peers_n: val.fit.catN.get(catOf(s.p)) ?? 0,
        size_curve_usd: Math.round(s.sizeCurve),
        pooled_rmsle: round6(val.pooledRmsle),
      },
      farm_steps: farmSteps(s.p, s.age, s.odds, verdict.label),
    };
  });

  const oddsLabels = ['Size (log TVL)', 'Age since listing', '7-day growth', 'Chain breadth'];
  const rows: RadarRow[] = board.map((row) => {
    const p = snapshot.protocols.find((x) => x.slug === row.slug)!;
    const feats = oddsFeatures(p, snapshot.as_of);
    const base = oddsFit.baseRates.get(catOf(p))!;
    const parts = [
      { label: `Category base rate (${catOf(p)}: ${base.tokenised}/${base.n} tokenised)`, contribution: round4(base.rate) },
      ...oddsLabels.map((label, j) => ({ label, contribution: round4(oddsFit.beta[j]! * ((feats[j]! - oddsFit.mu[j]!) / oddsFit.sd[j]!)) })),
    ];
    return {
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      category: row.category,
      chains: row.chains,
      tvl_usd: row.tvl_usd,
      change_7d: row.change_7d,
      listed_at: row.listed_at,
      age_days: row.age_days,
      lane: row.lane,
      implied_value_usd: row.implied_value_usd,
      implied_multiple: row.implied_multiple,
      band_lo_usd: row.band_lo_usd,
      band_hi_usd: row.band_hi_usd,
      size_curve_usd: row.model.size_curve_usd,
      category_factor: round6(Math.exp(row.model.category_offset)),
      category_offset: row.model.category_offset,
      term_contrib: Object.entries(val.fit.coefs).reduce((s, [t, c]) => s + c * termValue(t, p, snapshot.as_of), 0),
      odds: row.odds,
      odds_band: row.odds_band,
      expected_value_usd: row.expected_value_usd,
      odds_parts: parts,
      peers: peersFor(p, train),
      risk_notes: riskNotes(p, row.age_days, row.model.category_peers_n, row.odds),
      farm_steps: row.farm_steps,
      verdict: verdicts.get(row.slug)!.label,
      verdict_reason: verdicts.get(row.slug)!.reason,
      plan_capital_usd: verdicts.get(row.slug)!.capital_usd,
      plan_gas_usd: verdicts.get(row.slug)!.gas_usd,
    };
  });

  const categoryRows = [...val.fit.catN.entries()]
    .map(([category, n]) => {
      const offset = val.fit.offsets.get(category) ?? 0;
      const mults = train.filter((p) => catOf(p) === category).map((p) => p.mcap_usd! / p.tvl_usd);
      return { category, offset: round6(offset), factor: round6(Math.exp(offset)), n, median_multiple: mults.length > 0 ? round4(median(mults)) : null };
    })
    .sort((x, y) => y.n - x.n || (x.category < y.category ? -1 : 1));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    counts: {
      scanned: snapshot.protocols.length, board: board.length, prime, early, priced, aside, train_n: train.length, watchlist: snapshot.watchlist.length,
      verdicts: {
        farm: rows.filter((r) => r.verdict === 'FARM').length,
        watch: rows.filter((r) => r.verdict === 'WATCH').length,
        skip: rows.filter((r) => r.verdict === 'SKIP').length,
      },
    },
    valuation: {
      intercept_global: val.fit.a,
      slope_log_tvl: val.fit.b,
      shrink_k: SHRINK_K,
      baseline_multiple: round6(val.baselineMultiple),
      pooled_rmsle: round6(val.pooledRmsle),
      categories: categoryRows,
      folds: val.folds,
      terms: val.terms,
      retained_terms: val.retained,
      noise: val.noise,
      train_r2_log: round6(val.trainR2),
    },
    odds_model: {
      beta: { log_tvl: round6(oddsFit.beta[0]!), age_years: round6(oddsFit.beta[1]!), growth: round6(oddsFit.beta[2]!), log_chains: round6(oddsFit.beta[3]!) },
      intercept_adj: round6(oddsFit.b0),
      folds: oddsFolds,
      base_rates: categories
        .map((c) => {
          const r = oddsFit.baseRates.get(c)!;
          return { category: c, rate: round4(r.rate), n: r.n, tokenised: r.tokenised };
        })
        .sort((x, y) => y.rate - x.rate || (x.category < y.category ? -1 : 1)),
    },
    rows,
    ledger,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, bounds, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board carries a duplicate slug';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) if (!known.has(r.slug)) return `the board ranks ${r.slug}, which the snapshot does not carry`;
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  for (let i = 0; i < board.length; i++) if (board[i]!.rank !== i + 1) return `rank ${i + 1} is ${board[i]!.rank}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'every row shares one implied value: a board that ranks nothing by value is not a ranking';
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > IMPLIED_CAP) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.odds >= 0 && r.odds <= 1)) return `${r.slug} has odds ${r.odds}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no network of any kind. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
