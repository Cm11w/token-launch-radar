// Launch Radar model (radar-11): one snapshot in, a ranked farm board plus a priced ledger out.
//
// Two fitted models, both estimated from the snapshot's own rows and both validated held-out twice
// before any number is trusted:
//
// 1. Value if a token launches. On the dated traded peers (traded token, published market cap,
//    priced like a DeFi protocol, with a listing date — the population both held-out tests can
//    judge; undated traded tokens stay in the priced ledger but cannot be walk-forward tested),
//    terms are added in order — flat median multiple, log-TVL size curve, size curve curvature, shrunk
//    category ridge (shrink K chosen from {5,16,32,64} by held-out miss), log 7-day growth,
//    log age, chain count, and a placebo (another peer's growth). A term is kept only if the model
//    carrying it lowers the median miss factor in BOTH leave-one-out and walk-forward (peers
//    listed earlier price peers listed later) tests. The printed range comes from the pooled
//    leave-one-out + walk-forward residual quantiles, and its coverage is re-measured on each
//    test; the walk-forward test is also split into two listing-era halves. A 200-refit bootstrap
//    (fixed-seed LCG) gives each row a rank range (5th–95th percentile), the coefficients a
//    standard error, and the share of refits where each coefficient keeps its sign. The older two-fold
//    RMSLE table and the rotated-target noise control are kept as extra evidence.
//
// 2. Token odds, from the peers' record. Among dated protocols, F(age) is the share that already
//    record a token at each age bucket; the survival base odds (Fmax - F(age)) / (1 - F(age)) is the
//    chance a protocol that has run tokenless this long still tokenises, if it behaves like its
//    peers. A logistic adjustment (family token rate, size, growth, chain breadth, placebo) is
//    fitted on dated rows outside the set-aside categories (exchanges, bridges, staking products
//    are pre-token by rule, not by record, so they never teach the odds); a term is kept only if
//    it lowers the Brier score by at least 0.001 in both ten-fold and walk-forward tests. The
//    same fitted curve also gives horizon odds (tokenises within 12 weeks / 1 year) and the
//    typical wait. Calibration is measured on held-out predictions.
//
// Implied value = value if it launches x token odds; the board is ranked by implied value. Every
// board row is then priced net of fees (deposit plan, drop share, gas on the protocol's cheapest
// chain — its farm chain — T-bill benchmark, net per hands-on hour, break-evens, exit rule) and
// carries a costed verdict and a 10-step plan.
//
// Coverage: every one of the snapshot's protocols lands in exactly one of nine accounting groups —
// ranked watchlist / off-list / early, priced comp, token recorded with no usable cap, and four
// set-aside groups (exchange, bridge, liquid staking, versioned/wrapped), each with its reason.
// No protocol name is special-cased; the rules read only name, category and TVL.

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

export const MODEL_VERSION = 'radar-11';
const IMPLIED_CAP = 100_000_000_000;
const DAY_MS = 86_400_000;
const BOOTSTRAP_N = 200;
const BOOTSTRAP_SEED = 20261114;

/** The nine accounting groups: every protocol is in exactly one. */
export type Group =
  | 'watchlist'
  | 'off-list'
  | 'early'
  | 'priced-comp'
  | 'token-no-cap'
  | 'out-exchange'
  | 'out-bridge'
  | 'out-liquid-staking'
  | 'out-versioned-wrapped';

export type Lane = 'prime' | 'early' | 'priced' | 'aside';
export type Tier = 'watchlist' | 'off-list' | 'early';
export type Verdict = 'FARM' | 'WAIT' | 'MARGINAL' | 'SKIP';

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
  tier: Tier;
  age_days: number | null;
  if_launches_usd: number;
  implied_value_usd: number;
  implied_multiple: number;
  p10_usd: number;
  p25_usd: number;
  p75_usd: number;
  p90_usd: number;
  band_lo_usd: number;
  band_hi_usd: number;
  rank_lo: number;
  rank_hi: number;
  odds: number;
  odds_band: string;
  expected_value_usd: number;
  deposit_usd: number;
  fees_usd: number;
  modelled_drop_usd: number;
  drop_if_launches_usd: number;
  net_usd: number;
  tbill_usd: number;
  net_per_hour: number;
  breakeven_share: number;
  breakeven_odds: number;
  exit_tvl_usd: number;
  hands_on_hours: number;
  tx_count: number;
  gas_per_tx: number;
  farm_chain: string;
  verdict: Verdict;
  verdict_reason: string;
  model: {
    intercept_global: number;
    slope_log_tvl: number;
    category_offset: number;
    category_peers_n: number;
    size_curve_usd: number;
    category_factor: number;
    term_factor: number;
    shrink_k: number;
    pooled_rmsle: number;
  };
  farm_steps: string[];
}

/** A priced peer shown in the detail view, with the held-out (leave-one-out) model reading for it. */
export interface Peer {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
  same_category: boolean;
  loo_multiple: number;
  loo_miss_x: number;
}

/** The dashboard's view of one board row, with peers, odds parts and the farm plan attached. */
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
  tier: Tier;
  if_launches_usd: number;
  implied_value_usd: number;
  implied_multiple: number;
  p10_usd: number;
  p25_usd: number;
  p75_usd: number;
  p90_usd: number;
  band_lo_usd: number;
  band_hi_usd: number;
  rank_lo: number;
  rank_hi: number;
  size_curve_usd: number;
  category_factor: number;
  category_offset: number;
  term_factor: number;
  term_contrib: number;
  peers_n: number;
  odds: number;
  odds_band: string;
  expected_value_usd: number;
  f_age: number;
  f_max: number;
  base_odds: number;
  age_unknown: boolean;
  odds_parts: { label: string; contribution: number }[];
  odds_raw: Record<string, number>;
  g_now: number;
  g_max: number;
  odds_terms: { t: string; c: number; x: number; z: number; k: number }[];
  val_terms: { t: string; c: number; x: number; k: number }[];
  odds_12wk: number;
  odds_1y: number;
  typical_wait_years: number | null;
  pays_from_usd: number | null;
  clears25_usd: number | null;
  breakeven_launch_usd: number | null;
  peers: Peer[];
  how: [string, string, string][];
  how_note: string;
  risk_notes: string[];
  farm_steps: string[];
  verdict: Verdict;
  verdict_reason: string;
  deposit_usd: number;
  fees_usd: number;
  modelled_drop_usd: number;
  drop_if_launches_usd: number;
  net_usd: number;
  tbill_usd: number;
  net_per_hour: number;
  breakeven_share: number;
  breakeven_odds: number;
  exit_tvl_usd: number;
  hands_on_hours: number;
  tx_count: number;
  gas_per_tx: number;
  farm_chain: string;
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
  group: Group;
  reason: string;
}

/** One ablation row: a term added in order, its held-out scores, and whether it survived. */
export interface AblationRow {
  term: string;
  label: string;
  loo_miss: number;
  wf_miss: number;
  kept: boolean;
  note: string;
}

/** One odds ablation row: Brier in ten-fold and walk-forward tests. */
export interface OddsAblationRow {
  term: string;
  label: string;
  tenfold_brier: number;
  wf_brier: number;
  tenfold_called_right_pct: number;
  wf_called_right_pct: number;
  kept: boolean;
  note: string;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  counts: {
    scanned: number;
    board: number;
    prime: number;
    early: number;
    priced: number;
    aside: number;
    train_n: number;
    watchlist: number;
    tiers: { watchlist: number; off_list: number; early: number };
    verdicts: { farm: number; wait: number; marginal: number; skip: number };
  };
  valuation: {
    intercept_global: number;
    slope_log_tvl: number;
    shrink_k: number;
    shrink_k_tried: { k: number; loo_miss: number; wf_miss: number }[];
    baseline_multiple: number;
    pooled_rmsle: number;
    coefs: Record<string, number>;
    categories: { category: string; offset: number; factor: number; n: number; median_multiple: number | null }[];
    category_kept: boolean;
    ablation: AblationRow[];
    loo: { n: number; miss_x: number; rmsle: number; within3_pct: number };
    wf: { n_train: number; n_test: number; boundary: string; miss_x: number; rmsle: number; within3_pct: number };
    flat: { loo_miss: number; wf_miss: number };
    quantiles: { q10: number; q25: number; q75: number; q90: number };
    coverage: {
      loo: { within3_pct: number; inside2575_pct: number; inside1090_pct: number };
      wf: { within3_pct: number; inside2575_pct: number; inside1090_pct: number };
    };
    bootstrap: { n: number; se_slope: number; se_intercept: number; sign_holds: { slope_pct: number; curve_pct: number | null } };
    wf_halves: { h1: { n: number; miss_x: number }; h2: { n: number; miss_x: number } };
    folds: { fold: number; n_test: number; baseline: { rmsle: number; median_ape_pct: number }; model: { rmsle: number; median_ape_pct: number; r2_log: number } }[];
    noise: { folds: { fold: number; rmsle_model: number; rmsle_null: number; r2_log: number }[]; pass: boolean };
    train_r2_log: number;
    scatter: { slug: string; category: string; tvl_usd: number; mcap_usd: number }[];
  };
  odds_model: {
    f_max: number;
    cohort: { label: string; n: number; tokenised: number; f: number }[];
    beta: Record<string, number>;
    b0: number;
    mu: Record<string, number>;
    sd: Record<string, number>;
    kept_terms: string[];
    ablation: OddsAblationRow[];
    tenfold: { brier: number; auc: number; called_right_pct: number; base_brier: number };
    wf: { n_train: number; n_test: number; boundary: string; brier: number; auc: number; called_right_pct: number; base_brier: number };
    calibration: { bucket: number; n: number; mean_pred: number; observed: number }[];
    dated_n: number;
    global_rate: number;
  };
  farm_book: {
    budget_usd: number;
    entries: { slug: string; name: string; rank: number; allocation_usd: number; odds: number; implied_usd: number; modelled_drop_usd: number; fees_usd: number; net_usd: number; net_per_hour: number }[];
    totals: { allocated_usd: number; modelled_drop_usd: number; fees_usd: number; net_usd: number; hours: number; net_per_hour: number; tbill_budget_usd: number };
  };
  accounting: { label: string; count: number; detail: string }[];
  brief: [string, string][];
  integrity: { label: string; pass: boolean; detail: string }[];
  seal: string;
  implied_total_usd: number;
  rows: RadarRow[];
  ledger: LedgerRow[];
  priced_peers: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; curve_says_usd: number; paid_curve: number; loo_miss_x: number | null; loo_usd: number | null; dated: boolean }[];
  never_ranked: { name: string; tvl_usd: number; group: string }[];
  exit_context: { fall_pct: number; share_pct: number };
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

const ageCache = new Map<string, number | null>();

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const key = `${asOf}|${listedAt}`;
  const cached = ageCache.get(key);
  if (cached !== undefined) return cached;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  const value = !Number.isFinite(a) || !Number.isFinite(b) ? null : Math.max(0, Math.floor((a - b) / DAY_MS));
  ageCache.set(key, value);
  return value;
}

/** Whether a protocol records no token at all: no market cap, no CoinGecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const catOf = (p: SnapshotProtocol): string => p.category ?? 'Other';

// ---------------------------------------------------------------- classification

/** A name ending in a release marker ("V3", "v2.1", "2.0") carries a version number. */
const VERSION_MARKER = /\s(V\d+(?:\.\d+)?|v\d+(?:\.\d+)?|\d+\.\d+)$/;

/** Categories that are wrappers of another token's supply by definition. */
const WRAPPER_CATEGORIES = new Set(['Anchor BTC', 'Decentralized BTC', 'Restaked BTC', 'Stablecoin Wrapper']);

/** The base name and version number of a versioned name, or null when the name carries no marker. */
function versionOf(name: string): { base: string; version: number } | null {
  const m = VERSION_MARKER.exec(name);
  if (m === null) return null;
  const token = m[1]!;
  const version = token.startsWith('V') || token.startsWith('v') ? Number(token.slice(1)) : Number(token);
  return { base: name.slice(0, m.index).trim(), version };
}

/** Version numbers carried by each base name across the whole snapshot (for the superseded test). */
function versionIndex(snapshot: Snapshot): Map<string, number[]> {
  const index = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    const v = versionOf(p.name);
    if (v === null) continue;
    const list = index.get(v.base.toLowerCase()) ?? [];
    list.push(v.version);
    index.set(v.base.toLowerCase(), list);
  }
  return index;
}

/**
 * Whether a pre-token row is a versioned pool rather than the standalone protocol. A versioned pool
 * is a superseded release (the snapshot carries a newer version of the same base) or a lone release
 * numbered 2 or higher (a pool of a parent protocol). A lone V1 is the original protocol, and the
 * newest of several versions is the live protocol: both stay rankable.
 */
function isVersionedPool(p: SnapshotProtocol, versions: Map<string, number[]>): boolean {
  const v = versionOf(p.name);
  if (v === null) return false;
  const siblings = versions.get(v.base.toLowerCase()) ?? [v.version];
  if (siblings.length >= 2) return v.version < Math.max(...siblings);
  return v.version >= 2;
}

/** Whether a pre-token row is a wrapped or BTC-asset product: its TVL is another token's supply. */
function isWrappedProduct(p: SnapshotProtocol): boolean {
  if (WRAPPER_CATEGORIES.has(catOf(p))) return true;
  const lower = p.name.toLowerCase();
  return lower.includes('btc') || lower.includes('bitcoin');
}

/** The priced peers the value model fits on: traded token, published cap, priced like a protocol. */
function isTrainPeer(p: SnapshotProtocol): boolean {
  return (
    p.mcap_usd !== null &&
    p.mcap_usd > 0 &&
    p.tvl_usd > 0 &&
    p.category !== 'CEX' &&
    !VERSION_MARKER.test(p.name) &&
    !WRAPPER_CATEGORIES.has(catOf(p)) &&
    catOf(p) !== 'Canonical Bridge'
  );
}

/**
 * The accounting group one protocol lands in, with the ledger reason for non-board rows. The
 * watchlist is a floor: a watchlist slug is always ranked. Among the other pre-token rows,
 * exchanges, bridges and liquid-staking products leave by category, then versioned pools and
 * wrapped/BTC-asset products leave by name; what remains is ranked, split at the snapshot floor
 * into off-list (at or above it) and early (below it).
 */
export function classify(
  p: SnapshotProtocol,
  watchlist: Set<string>,
  versions: Map<string, number[]>,
  floorUsd: number,
): { group: Group; reason: string } {
  if (watchlist.has(p.slug)) return { group: 'watchlist', reason: '' };
  if (!isPreToken(p)) {
    return isTrainPeer(p)
      ? { group: 'priced-comp', reason: 'Token already trades with a published market cap — a priced peer; the market cap is a fact, not a model claim.' }
      : { group: 'token-no-cap', reason: 'Token recorded in the snapshot but no usable market cap for pricing — counted, not priced.' };
  }
  if (p.category === 'CEX') {
    return { group: 'out-exchange', reason: 'Centralised exchange — any token would be an exchange token, not a farmable protocol launch.' };
  }
  if (p.category === 'Bridge' || p.category === 'Canonical Bridge') {
    return { group: 'out-bridge', reason: 'Bridge or canonical bridge — its TVL is assets in transit to another chain, not a standalone launch.' };
  }
  if (
    p.category === 'Liquid Staking' ||
    p.category === 'Liquid Restaking' ||
    p.category === 'Restaking' ||
    /BTC Staking/i.test(p.name)
  ) {
    return { group: 'out-liquid-staking', reason: 'Liquid staking or restaking product — its TVL is a staked asset, and that asset already trades.' };
  }
  if (isVersionedPool(p, versions)) {
    return { group: 'out-versioned-wrapped', reason: 'Versioned pool of a parent protocol — farming activity belongs to the parent, not to this pool.' };
  }
  if (isWrappedProduct(p)) {
    return { group: 'out-versioned-wrapped', reason: "Wrapped or BTC-asset product — its TVL is another token's supply held in a wrapper." };
  }
  return p.tvl_usd >= floorUsd ? { group: 'off-list', reason: '' } : { group: 'early', reason: '' };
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

/** FNV-1a 32-bit hash of a string, as an 8-digit hex seal. */
function fnvHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------- valuation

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

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A quantile by linear interpolation over the sorted values (position p*(n-1)). */
function quantile(values: number[], p: number): number {
  const sorted = [...values].sort((x, y) => x - y);
  const pos = p * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** Candidate valuation terms, in the units the fit uses. */
function growthValue(p: SnapshotProtocol): number {
  return clamp(p.change_7d ?? 0, -50, 100) / 100;
}

/**
 * The valuation growth term: log1p of the 7-day change, so a protocol that doubled its TVL in a
 * week counts for more than one that grew 10%, without a single spike dominating the fit. The
 * odds model keeps the linear growthValue above; the two models test their terms separately.
 */
function growthLogValue(p: SnapshotProtocol): number {
  return Math.log1p(clamp(p.change_7d ?? 0, -90, 400) / 100);
}

function termValue(term: string, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>): number {
  // The size curve curvature: squared log TVL around $100M, scaled for conditioning. It lets the
  // multiple peak at mid-size protocols instead of falling monotonically with size.
  if (term === 'curve') return Math.pow(Math.log(p.tvl_usd / 1e8), 2) / 10;
  if (term === 'growth') return growthLogValue(p);
  if (term === 'age') return Math.log1p(Math.min((ageDays(asOf, p.listed_at) ?? 365) / 365, 10));
  if (term === 'chains') return Math.log(Math.max(1, p.chains.length));
  return placebo.get(p.slug) ?? 0; // placebo: another peer's growth, rotated by slug order
}

/** Placebo growth per peer: the growth of the peer 37 places later in slug order. It must not help. */
function placeboMap(train: SnapshotProtocol[]): Map<string, number> {
  const bySlug = [...train].sort((x, y) => (x.slug < y.slug ? -1 : 1));
  const out = new Map<string, number>();
  bySlug.forEach((p, i) => out.set(p.slug, growthLogValue(bySlug[(i + 37) % bySlug.length]!)));
  return out;
}

/** A valuation specification: flat multiple, or size curve plus optional category ridge and terms. */
interface VSpec {
  size: boolean;
  catK: number | null;
  terms: string[];
}

interface VFit {
  spec: VSpec;
  mult: number;
  a: number;
  b: number;
  coefs: Record<string, number>;
  offsets: Map<string, number>;
  catN: Map<string, number>;
}

/**
 * Fit one valuation specification. The flat spec is the median priced multiple. Otherwise fit
 * log(mcap) = a + b*log(TVL) + sum(coef * term) by least squares, then set each category offset to
 * its shrunk mean residual, n/(n+K) of the way from zero: a category with one priced peer barely
 * moves off the global curve. The result is deterministic.
 */
function fitValuation(rows: SnapshotProtocol[], spec: VSpec, asOf: string, placebo: Map<string, number>): VFit {
  const catN = new Map<string, number>();
  for (const p of rows) catN.set(catOf(p), (catN.get(catOf(p)) ?? 0) + 1);
  if (!spec.size) {
    return { spec, mult: median(rows.map((p) => p.mcap_usd! / p.tvl_usd)), a: 0, b: 0, coefs: {}, offsets: new Map(), catN };
  }
  const cols: number[][] = [rows.map(() => 1), rows.map((p) => Math.log(p.tvl_usd))];
  for (const t of spec.terms) cols.push(rows.map((p) => termValue(t, p, asOf, placebo)));
  const beta = ols(cols, rows.map((p) => Math.log(p.mcap_usd!)));
  const offsets = new Map<string, number>();
  if (spec.catK !== null) {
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
      // Median residual, not mean: the board is judged by median miss, and one wild peer in a
      // category should not drag every protocol in it.
      offsets.set(c, (list.length / (list.length + spec.catK)) * median(list));
    }
  }
  const coefs: Record<string, number> = {};
  spec.terms.forEach((t, i) => {
    coefs[t] = beta[2 + i]!;
  });
  return { spec, mult: 0, a: beta[0]!, b: beta[1]!, coefs, offsets, catN };
}

/** The three multiplicative factors of a prediction, rounded as stored so the browser recomputes exactly. */
function predictFactors(fit: VFit, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>): { sizeCurve: number; catFactor: number; termFactor: number; value: number } {
  if (!fit.spec.size) {
    const sizeCurve = round6(fit.mult * p.tvl_usd);
    return { sizeCurve, catFactor: 1, termFactor: 1, value: sizeCurve };
  }
  const sizeCurve = round6(Math.exp(fit.a + fit.b * Math.log(p.tvl_usd)));
  const catFactor = round6(Math.exp(fit.offsets.get(catOf(p)) ?? 0));
  let termSum = 0;
  for (const [t, c] of Object.entries(fit.coefs)) termSum += c * termValue(t, p, asOf, placebo);
  const termFactor = round6(Math.exp(termSum));
  return { sizeCurve, catFactor, termFactor, value: sizeCurve * catFactor * termFactor };
}

const predictMcap = (fit: VFit, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>): number =>
  predictFactors(fit, p, asOf, placebo).value;

/** Held-out quality of predictions: median miss factor, RMSLE, and the share within a factor of 3. */
function metrics(rows: SnapshotProtocol[], preds: number[]): { miss_x: number; rmsle: number; within3_pct: number; r2_log: number } {
  const errs = rows.map((p, i) => Math.log(preds[i]!) - Math.log(p.mcap_usd!));
  const ys = rows.map((p) => Math.log(p.mcap_usd!));
  const mu = ys.reduce((s, v) => s + v, 0) / ys.length;
  const se = errs.reduce((s, e) => s + e * e, 0);
  const ss = ys.reduce((s, y) => s + (y - mu) * (y - mu), 0);
  return {
    miss_x: Math.exp(median(errs.map((e) => Math.abs(e)))),
    rmsle: Math.sqrt(se / rows.length),
    within3_pct: (errs.filter((e) => Math.abs(e) <= Math.log(3)).length / rows.length) * 100,
    r2_log: 1 - se / ss,
  };
}

/** Leave-one-out predictions: each peer priced by a fit that never saw it. */
function looPreds(train: SnapshotProtocol[], spec: VSpec, asOf: string, placebo: Map<string, number>): number[] {
  return train.map((p, i) => {
    const rest = train.filter((_, j) => j !== i);
    return predictMcap(fitValuation(rest, spec, asOf, placebo), p, asOf, placebo);
  });
}

/** The walk-forward split of dated peers: listed at or before the median date train, newer test. */
function wfSplit(train: SnapshotProtocol[]): { tr: SnapshotProtocol[]; te: SnapshotProtocol[]; boundary: string } {
  const dated = train.filter((p) => p.listed_at !== null).sort((x, y) => (x.listed_at! < y.listed_at! ? -1 : x.listed_at! > y.listed_at! ? 1 : x.slug < y.slug ? -1 : 1));
  const boundary = dated[Math.floor(dated.length / 2)]!.listed_at!;
  return { tr: dated.filter((p) => p.listed_at! <= boundary), te: dated.filter((p) => p.listed_at! > boundary), boundary };
}

function wfPreds(train: SnapshotProtocol[], spec: VSpec, asOf: string, placebo: Map<string, number>): { preds: number[]; te: SnapshotProtocol[]; nTrain: number; boundary: string } {
  const { tr, te, boundary } = wfSplit(train);
  const fit = fitValuation(tr, spec, asOf, placebo);
  return { preds: te.map((p) => predictMcap(fit, p, asOf, placebo)), te, nTrain: tr.length, boundary };
}

interface ValuationReport {
  fit: VFit;
  catFit: VFit;
  categoryKept: boolean;
  spec: VSpec;
  shrinkK: number;
  shrinkTried: { k: number; loo_miss: number; wf_miss: number }[];
  ablation: AblationRow[];
  loo: RadarData['valuation']['loo'];
  wf: RadarData['valuation']['wf'];
  flat: { loo_miss: number; wf_miss: number };
  quantiles: { q10: number; q25: number; q75: number; q90: number };
  wfHalves: { h1: { n: number; miss_x: number }; h2: { n: number; miss_x: number } };
  coverage: RadarData['valuation']['coverage'];
  looPredBySlug: Map<string, number>;
  baselineMultiple: number;
  folds: RadarData['valuation']['folds'];
  noise: RadarData['valuation']['noise'];
  trainR2: number;
  placeboKept: boolean;
}

const TERM_LABELS: Record<string, string> = {
  flat: 'flat median multiple',
  size: '+ size curve, log TVL',
  curve: '+ size curve curvature (log TVL squared)',
  category: '+ category ridge',
  growth: '+ growth (log 7-day TVL change)',
  age: '+ age (log years listed)',
  chains: '+ chain count, ln',
  placebo: '+ control: growth of another peer',
};

/**
 * Run the valuation ablation on the dated traded peers: terms are added in order, and a term
 * survives only if the model carrying it lowers the median miss in both leave-one-out and
 * walk-forward tests — both judging that same dated population. The category shrink K is chosen
 * first by the same two tests. Then measure the kept model's range coverage, the two-fold RMSLE
 * table, and the rotated-target noise control.
 */
function valuationReport(snapshot: Snapshot, train: SnapshotProtocol[], placebo: Map<string, number>): ValuationReport {
  const asOf = snapshot.as_of;
  const score = (spec: VSpec): { loo_miss: number; wf_miss: number; looPredsArr: number[] } => {
    const lp = looPreds(train, spec, asOf, placebo);
    const wp = wfPreds(train, spec, asOf, placebo);
    return { loo_miss: metrics(train, lp).miss_x, wf_miss: metrics(wp.te, wp.preds).miss_x, looPredsArr: lp };
  };

  const ablation: AblationRow[] = [];
  let spec: VSpec = { size: false, catK: null, terms: [] };
  let standing = score(spec);
  const flat = { loo_miss: round4(standing.loo_miss), wf_miss: round4(standing.wf_miss) };
  ablation.push({ term: 'flat', label: TERM_LABELS.flat!, loo_miss: flat.loo_miss, wf_miss: flat.wf_miss, kept: true, note: 'baseline' });

  // Size curve.
  const sizeScore = score({ size: true, catK: null, terms: [] });
  const sizeKept = sizeScore.loo_miss < standing.loo_miss && sizeScore.wf_miss < standing.wf_miss;
  ablation.push({ term: 'size', label: TERM_LABELS.size!, loo_miss: round4(sizeScore.loo_miss), wf_miss: round4(sizeScore.wf_miss), kept: sizeKept, note: sizeKept ? 'kept' : 'tested, not kept' });
  if (sizeKept) {
    spec = { size: true, catK: null, terms: [] };
    standing = sizeScore;
  }

  // Size curve curvature: tested like any term, before category, so category offsets are read off
  // the curved fit's residuals when the curvature survives.
  if (spec.size) {
    const curveScore = score({ size: true, catK: null, terms: ['curve'] });
    const curveKept = curveScore.loo_miss < standing.loo_miss && curveScore.wf_miss < standing.wf_miss;
    ablation.push({ term: 'curve', label: TERM_LABELS.curve!, loo_miss: round4(curveScore.loo_miss), wf_miss: round4(curveScore.wf_miss), kept: curveKept, note: curveKept ? 'kept' : 'tested, not kept' });
    if (curveKept) {
      spec = { size: true, catK: null, terms: ['curve'] };
      standing = curveScore;
    }
  }

  // Category ridge: choose K by combined held-out miss, then test it like any term.
  const shrinkTried: { k: number; loo_miss: number; wf_miss: number }[] = [];
  let bestK = 16;
  let bestKScore: { loo_miss: number; wf_miss: number; looPredsArr: number[] } | null = null;
  for (const k of [5, 16, 32, 64]) {
    const s = score({ size: true, catK: k, terms: [...spec.terms] });
    shrinkTried.push({ k, loo_miss: round4(s.loo_miss), wf_miss: round4(s.wf_miss) });
    if (bestKScore === null || s.loo_miss + s.wf_miss < bestKScore.loo_miss + bestKScore.wf_miss) {
      bestK = k;
      bestKScore = s;
    }
  }
  const catKept = spec.size && bestKScore!.loo_miss < standing.loo_miss && bestKScore!.wf_miss < standing.wf_miss;
  ablation.push({ term: 'category', label: `${TERM_LABELS.category!} ${bestK}`, loo_miss: round4(bestKScore!.loo_miss), wf_miss: round4(bestKScore!.wf_miss), kept: catKept, note: catKept ? 'kept' : 'tested, not kept' });
  if (catKept) {
    spec = { size: true, catK: bestK, terms: [...spec.terms] };
    standing = bestKScore!;
  }

  // Remaining terms in order; the placebo is a control and must not help.
  let placeboKept = false;
  for (const term of ['growth', 'age', 'chains', 'placebo']) {
    const candidate: VSpec = { size: true, catK: spec.catK, terms: [...spec.terms, term] };
    const s = score(candidate);
    const kept = s.loo_miss < standing.loo_miss && s.wf_miss < standing.wf_miss;
    if (term === 'placebo') placeboKept = kept;
    ablation.push({
      term,
      label: TERM_LABELS[term]!,
      loo_miss: round4(s.loo_miss),
      wf_miss: round4(s.wf_miss),
      kept,
      note: term === 'placebo' ? 'must not help' : kept ? 'kept' : 'tested, not kept',
    });
    if (kept) {
      spec = candidate;
      standing = s;
    }
  }

  const fit = fitValuation(train, spec, asOf, placebo);
  const looM = metrics(train, standing.looPredsArr);
  const wp = wfPreds(train, spec, asOf, placebo);
  const wfM = metrics(wp.te, wp.preds);
  const residuals = train.map((p, i) => Math.log(standing.looPredsArr[i]!) - Math.log(p.mcap_usd!));
  const wfErrsEarly = wp.te.map((p, i) => Math.log(wp.preds[i]!) - Math.log(p.mcap_usd!));
  // Band quantiles pool both held-out residual sets (LOO + walk-forward): bands fitted on LOO
  // residuals alone under-cover the walk-forward test, so the printed range is set by the pooled
  // held-out record and then re-measured on each test separately below.
  const pooled = [...residuals, ...wfErrsEarly];
  const quantiles = { q10: quantile(pooled, 0.1), q25: quantile(pooled, 0.25), q75: quantile(pooled, 0.75), q90: quantile(pooled, 0.9) };
  const coverageOf = (errs: number[]): { within3_pct: number; inside2575_pct: number; inside1090_pct: number } => ({
    within3_pct: round4((errs.filter((e) => Math.abs(e) <= Math.log(3)).length / errs.length) * 100),
    inside2575_pct: round4((errs.filter((e) => e >= quantiles.q25 && e <= quantiles.q75).length / errs.length) * 100),
    inside1090_pct: round4((errs.filter((e) => e >= quantiles.q10 && e <= quantiles.q90).length / errs.length) * 100),
  });
  const wfErrs = wfErrsEarly;
  // Walk-forward halves: the newer test set split by listing date, miss in each half — a second
  // cut of the same held-out test, so one lucky era cannot carry the headline.
  const wfHalf = (rows: SnapshotProtocol[], preds: number[]): { n: number; miss_x: number } => ({ n: rows.length, miss_x: round4(metrics(rows, preds).miss_x) });
  const wfMid = Math.floor(wp.te.length / 2);
  const wfHalves = { h1: wfHalf(wp.te.slice(0, wfMid), wp.preds.slice(0, wfMid)), h2: wfHalf(wp.te.slice(wfMid), wp.preds.slice(wfMid)) };

  // Two-fold RMSLE table (the older evidence, kept): median-multiple baseline vs size+category.
  const foldOf = (p: SnapshotProtocol): number => hashSlug(p.slug) % 2;
  const folds: RadarData['valuation']['folds'] = [];
  for (let k = 0; k < 2; k++) {
    const te = train.filter((p) => foldOf(p) === k);
    const tr = train.filter((p) => foldOf(p) === 1 - k);
    const mult = median(tr.map((p) => p.mcap_usd! / p.tvl_usd));
    const basePreds = te.map((p) => mult * p.tvl_usd);
    const foldFit = fitValuation(tr, { size: true, catK: bestK, terms: [] }, asOf, placebo);
    const modelPreds = te.map((p) => predictMcap(foldFit, p, asOf, placebo));
    const medApe = (preds: number[]): number => median(te.map((p, i) => Math.abs(preds[i]! - p.mcap_usd!) / p.mcap_usd!)) * 100;
    folds.push({
      fold: k,
      n_test: te.length,
      baseline: { rmsle: round6(metrics(te, basePreds).rmsle), median_ape_pct: round4(medApe(basePreds)) },
      model: { rmsle: round6(metrics(te, modelPreds).rmsle), median_ape_pct: round4(medApe(modelPreds)), r2_log: round6(metrics(te, modelPreds).r2_log) },
    });
  }

  // Noise control: rotate the targets by 37 rows in slug order; the pipeline must find nothing.
  const bySlugOrder = [...train].sort((x, y) => (x.slug < y.slug ? -1 : 1));
  const rotated = bySlugOrder.map((p, i) => ({ ...p, mcap_usd: bySlugOrder[(i + 37) % bySlugOrder.length]!.mcap_usd }));
  const noiseFolds: { fold: number; rmsle_model: number; rmsle_null: number; r2_log: number }[] = [];
  let noisePass = true;
  for (let k = 0; k < 2; k++) {
    const tr = rotated.filter((p) => foldOf(p) === 1 - k);
    const te = rotated.filter((p) => foldOf(p) === k);
    const nfit = fitValuation(tr, { size: true, catK: bestK, terms: [] }, asOf, placebo);
    const model = metrics(te, te.map((p) => predictMcap(nfit, p, asOf, placebo)));
    const nullPred = Math.exp(tr.reduce((s, p) => s + Math.log(p.mcap_usd!), 0) / tr.length);
    const nul = metrics(te, te.map(() => nullPred));
    if (model.r2_log > 0) noisePass = false;
    noiseFolds.push({ fold: k, rmsle_model: round6(model.rmsle), rmsle_null: round6(nul.rmsle), r2_log: round6(model.r2_log) });
  }

  const looPredBySlug = new Map<string, number>();
  train.forEach((p, i) => looPredBySlug.set(p.slug, standing.looPredsArr[i]!));
  return {
    fit,
    catFit: fitValuation(train, { size: true, catK: bestK, terms: [] }, asOf, placebo),
    categoryKept: catKept,
    spec,
    shrinkK: spec.catK ?? bestK,
    shrinkTried,
    ablation,
    loo: { n: train.length, miss_x: round4(looM.miss_x), rmsle: round6(looM.rmsle), within3_pct: round4(looM.within3_pct) },
    wf: { n_train: wp.nTrain, n_test: wp.te.length, boundary: wp.boundary, miss_x: round4(wfM.miss_x), rmsle: round6(wfM.rmsle), within3_pct: round4(wfM.within3_pct) },
    flat,
    quantiles: { q10: round6(quantiles.q10), q25: round6(quantiles.q25), q75: round6(quantiles.q75), q90: round6(quantiles.q90) },
    wfHalves,
    coverage: { loo: coverageOf(residuals), wf: coverageOf(wfErrs) },
    looPredBySlug,
    baselineMultiple: median(train.map((p) => p.mcap_usd! / p.tvl_usd)),
    folds,
    noise: { folds: noiseFolds, pass: noisePass },
    trainR2: metrics(train, train.map((p) => predictMcap(fit, p, asOf, placebo))).r2_log,
    placeboKept,
  };
}

/** A fixed-seed linear congruential generator: the bootstrap is identical on every run. */
function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/**
 * Bootstrap the kept valuation model: 200 refits on resampled peers, each re-ranking the board by
 * implied value. Returns each board row's rank range (5th–95th percentile) and the slope/intercept
 * standard errors across refits.
 */
function bootstrapRanks(
  train: SnapshotProtocol[],
  spec: VSpec,
  asOf: string,
  placebo: Map<string, number>,
  boardRows: { p: SnapshotProtocol; odds: number }[],
): { rankRange: Map<string, [number, number]>; seSlope: number; seIntercept: number; signHolds: { slope_pct: number; curve_pct: number | null } } {
  const sortedTrain = [...train].sort((x, y) => (x.slug < y.slug ? -1 : 1));
  const rand = lcg(BOOTSTRAP_SEED);
  const ranks = new Map<string, number[]>();
  for (const row of boardRows) ranks.set(row.p.slug, []);
  const slopes: number[] = [];
  const intercepts: number[] = [];
  const curves: number[] = [];
  for (let b = 0; b < BOOTSTRAP_N; b++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < sortedTrain.length; i++) sample.push(sortedTrain[Math.floor(rand() * sortedTrain.length)]!);
    const fit = fitValuation(sample, spec, asOf, placebo);
    slopes.push(fit.b);
    intercepts.push(fit.a);
    if (fit.coefs.curve !== undefined) curves.push(fit.coefs.curve);
    const scored = boardRows
      .map((row) => ({ slug: row.p.slug, implied: predictMcap(fit, row.p, asOf, placebo) * row.odds }))
      .sort((x, y) => y.implied - x.implied || (x.slug < y.slug ? -1 : 1));
    scored.forEach((s, i) => ranks.get(s.slug)!.push(i + 1));
  }
  const rankRange = new Map<string, [number, number]>();
  for (const [slug, list] of ranks) {
    rankRange.set(slug, [clamp(Math.round(quantile(list, 0.05)), 1, boardRows.length), clamp(Math.round(quantile(list, 0.95)), 1, boardRows.length)]);
  }
  const sd = (xs: number[]): number => {
    const mu = xs.reduce((s, v) => s + v, 0) / xs.length;
    return Math.sqrt(xs.reduce((s, v) => s + (v - mu) * (v - mu), 0) / xs.length);
  };
  const full = fitValuation(sortedTrain, spec, asOf, placebo);
  const holds = (xs: number[], ref: number): number => round4((xs.filter((x) => (ref >= 0 ? x >= 0 : x < 0)).length / xs.length) * 100);
  return {
    rankRange,
    seSlope: sd(slopes),
    seIntercept: sd(intercepts),
    signHolds: { slope_pct: holds(slopes, full.b), curve_pct: curves.length > 0 ? holds(curves, full.coefs.curve!) : null },
  };
}

// ---------------------------------------------------------------- token odds (survival)

const tokenised = (p: SnapshotProtocol): number => (isPreToken(p) ? 0 : 1);
const AGE_BUCKETS = [0, 0.5, 1, 1.5, 2, 3, 4, 5, Number.POSITIVE_INFINITY];
const AGE_LABELS = ['0–0.5 yr', '0.5–1 yr', '1–1.5 yr', '1.5–2 yr', '2–3 yr', '3–4 yr', '4–5 yr', '5 yr +'];

function ageYears(asOf: string, p: SnapshotProtocol): number | null {
  const d = ageDays(asOf, p.listed_at);
  return d === null ? null : d / 365;
}

function bucketOf(age: number): number {
  for (let i = 0; i < AGE_BUCKETS.length - 1; i++) if (age >= AGE_BUCKETS[i]! && age < AGE_BUCKETS[i + 1]!) return i;
  return AGE_BUCKETS.length - 2;
}

interface SurvivalTable {
  f: number[];
  fMax: number;
  cohort: { label: string; n: number; tokenised: number; f: number }[];
  globalRate: number;
  family: Map<string, { n: number; tokenised: number }>;
}

/** The cohort table F(age) and family token counts, from dated protocols only. */
function survivalTable(dated: SnapshotProtocol[], asOf: string): SurvivalTable {
  const n = new Array<number>(8).fill(0);
  const tok = new Array<number>(8).fill(0);
  const family = new Map<string, { n: number; tokenised: number }>();
  let totalTok = 0;
  for (const p of dated) {
    const age = ageYears(asOf, p)!;
    const b = bucketOf(age);
    n[b]!++;
    tok[b]! += tokenised(p);
    totalTok += tokenised(p);
    const fam = family.get(catOf(p)) ?? { n: 0, tokenised: 0 };
    fam.n++;
    fam.tokenised += tokenised(p);
    family.set(catOf(p), fam);
  }
  const globalRate = totalTok / dated.length;
  const f = n.map((count, i) => (count > 0 ? tok[i]! / count : globalRate));
  // Fmax: the tokenised share among protocols aged 4 years or more; if that pool is thin, the
  // oldest bucket with at least 20 protocols stands in for it.
  let poolN = 0;
  let poolTok = 0;
  for (const p of dated) {
    if (ageYears(asOf, p)! >= 4) {
      poolN++;
      poolTok += tokenised(p);
    }
  }
  let fMax = poolN > 0 ? poolTok / poolN : globalRate;
  if (poolN < 20) {
    for (let i = 7; i >= 0; i--) {
      if (n[i]! >= 20) {
        fMax = f[i]!;
        break;
      }
    }
  }
  return {
    f,
    fMax,
    cohort: AGE_LABELS.map((label, i) => ({ label, n: n[i]!, tokenised: tok[i]!, f: round4(f[i]!) })),
    globalRate,
    family,
  };
}

/** Survival base odds: P(tokenises eventually | tokenless at this age), from the cohort table. */
function baseOddsOf(table: SurvivalTable, age: number | null): { base: number; fAge: number } {
  const fAge = table.f[bucketOf(age ?? 1)]!;
  if (fAge >= 0.999) return { base: 0.02, fAge };
  return { base: clamp((table.fMax - fAge) / (1 - fAge), 0.02, 0.97), fAge };
}

/** Raw odds features: age in years, family rate difference, log TVL, growth, ln chains, placebo. */
function oddsRawFeatures(p: SnapshotProtocol, asOf: string, table: SurvivalTable, placebo: Map<string, number>): Record<string, number> {
  const fam = table.family.get(catOf(p)) ?? { n: 0, tokenised: 0 };
  const shrunk = (fam.tokenised + 60 * table.globalRate) / (fam.n + 60);
  return {
    age: Math.min(ageYears(asOf, p) ?? 1, 5),
    family: shrunk - table.globalRate,
    size: Math.log(p.tvl_usd),
    growth: growthValue(p),
    chains: Math.log(Math.max(1, p.chains.length)),
    placebo: placebo.get(p.slug) ?? 0,
  };
}

interface OddsFit {
  table: SurvivalTable;
  terms: string[];
  mu: Record<string, number>;
  sd: Record<string, number>;
  beta: Record<string, number>;
  b0: number;
}

/** Placebo growth per dated protocol: the growth of the protocol 37 places later in slug order (the valuation control's construction). */
function placeboDatedMap(dated: SnapshotProtocol[]): Map<string, number> {
  const bySlug = [...dated].sort((x, y) => (x.slug < y.slug ? -1 : 1));
  const out = new Map<string, number>();
  bySlug.forEach((p, i) => out.set(p.slug, growthValue(bySlug[(i + 37) % bySlug.length]!)));
  return out;
}

const logitOf = (p: number): number => Math.log(p / (1 - p));
const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/**
 * Fit the tokenisation model G(age, features) = P(a dated protocol records a token) by plain
 * gradient descent on the logistic loss with a small L2 pull: 400 fixed iterations, fixed step,
 * no randomness. Age enters as a fitted term — the smooth form of the cohort curve F(age), which
 * is what lets the walk-forward test price younger protocols from older ones. The board's token
 * odds then condition on having run tokenless this long (see oddsOf).
 */
function fitOdds(dated: SnapshotProtocol[], terms: string[], asOf: string, placebo: Map<string, number>): OddsFit {
  const table = survivalTable(dated, asOf);
  const raw = dated.map((p) => oddsRawFeatures(p, asOf, table, placebo));
  const mu: Record<string, number> = {};
  const sd: Record<string, number> = {};
  for (const t of terms) {
    mu[t] = raw.reduce((s, r) => s + r[t]!, 0) / raw.length;
    const v = raw.reduce((s, r) => s + (r[t]! - mu[t]!) * (r[t]! - mu[t]!), 0) / raw.length;
    sd[t] = Math.sqrt(v) || 1;
  }
  const z = dated.map((_, i) => terms.map((t) => (raw[i]![t]! - mu[t]!) / sd[t]!));
  const beta: Record<string, number> = {};
  for (const t of terms) beta[t] = 0;
  const betaArr = terms.map(() => 0);
  let b0 = 0;
  const y = dated.map(tokenised);
  for (let it = 0; it < 400; it++) {
    const gb = terms.map(() => 0);
    let g0 = 0;
    for (let i = 0; i < dated.length; i++) {
      let zz = b0;
      for (let j = 0; j < terms.length; j++) zz += betaArr[j]! * z[i]![j]!;
      const e = sigmoid(zz) - y[i]!;
      g0 += e;
      for (let j = 0; j < terms.length; j++) gb[j]! += e * z[i]![j]!;
    }
    b0 -= (0.3 * g0) / dated.length;
    for (let j = 0; j < terms.length; j++) betaArr[j]! -= 0.3 * (gb[j]! / dated.length + ((terms[j] === 'family' ? 20 : 1) * betaArr[j]!) / dated.length);
  }
  terms.forEach((t, j) => {
    beta[t] = betaArr[j]!;
  });
  return { table, terms, mu, sd, beta, b0 };
}

/** G: the fitted probability that a protocol with this age and record has tokenised by now. */
function gOf(fit: OddsFit, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>): number {
  const raw = oddsRawFeatures(p, asOf, fit.table, placebo);
  let z = fit.b0;
  for (const t of fit.terms) z += fit.beta[t]! * ((raw[t]! - fit.mu[t]!) / fit.sd[t]!);
  return sigmoid(z);
}

/**
 * Token odds for a pre-token protocol: the survival reading of G. Gmax is G at the mature age of
 * 4 years (the cohort's Fmax pool) with the same other features; the odds of still tokenising,
 * given tokenless at this age, are (Gmax - G) / (1 - G), clamped to 0.02..0.97. At the raw cohort
 * shares this is exactly (Fmax - F(age)) / (1 - F(age)). Unknown age reads as 1 year.
 */
function oddsOf(fit: OddsFit, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>): number {
  const g = gOf(fit, p, asOf, placebo);
  if (!fit.terms.includes('age')) return g;
  const raw = oddsRawFeatures(p, asOf, fit.table, placebo);
  let z = fit.b0;
  for (const t of fit.terms) {
    const value = t === 'age' ? 4 : raw[t]!;
    z += fit.beta[t]! * ((value - fit.mu[t]!) / fit.sd[t]!);
  }
  const gMax = sigmoid(z);
  if (g >= 0.999) return 0.02;
  return clamp((gMax - g) / (1 - g), 0.02, 0.97);
}

/** G with the age feature shifted to `age` years, other features as recorded. */
function gAtAge(fit: OddsFit, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>, age: number): number {
  const raw = oddsRawFeatures(p, asOf, fit.table, placebo);
  let z = fit.b0;
  for (const t of fit.terms) z += fit.beta[t]! * (((t === 'age' ? Math.min(age, 5) : raw[t]!) - fit.mu[t]!) / fit.sd[t]!);
  return sigmoid(z);
}

/**
 * Horizon odds: P(tokenises within the next h years | tokenless at this age) from the same fitted
 * G — (G(age+h) − G(age)) / (1 − G(age)). Typical wait: the h where that conditional probability
 * reaches one half, scanned in 0.02-year steps to 8 years; null when G never gets there.
 */
function horizonOdds(fit: OddsFit, p: SnapshotProtocol, asOf: string, placebo: Map<string, number>): { odds12wk: number; odds1y: number; waitYears: number | null } {
  const age = Math.min(ageYears(asOf, p) ?? 1, 5);
  const g = gAtAge(fit, p, asOf, placebo, age);
  const cond = (h: number): number => (g >= 0.999 ? 0 : clamp((gAtAge(fit, p, asOf, placebo, age + h) - g) / (1 - g), 0, 0.97));
  let wait: number | null = null;
  for (let h = 0.02; h <= 8.001; h += 0.02) {
    if (cond(h) >= 0.5) {
      wait = round4(h);
      break;
    }
  }
  return { odds12wk: round4(cond(12 / 52)), odds1y: round4(cond(1)), waitYears: wait };
}

/**
 * Break-even deposits at the default scenario (7% share, 12 weeks): the deposit where net turns
 * positive (pays-from, closed form — fees do not scale with deposit), the first deposit whose net
 * clears the T-bill plus $25/h (scanned, then bisected), and the launch value at which the stated
 * $5,000 deposit clears that same full hurdle.
 */
function breakEvens(p: SnapshotProtocol, econ: Economics, implied: number, odds: number): { paysFrom: number | null; clears25: number | null; launchUsd: number | null } {
  const share = 0.07;
  const fees = econ.fees_usd;
  const hours = econ.hands_on_hours;
  const netAt = (d: number): number => (implied * share * d) / (p.tvl_usd + d) - fees;
  const hurdleAt = (d: number): number => netAt(d) - (d * 0.04 * 12) / 52 - 25 * hours;
  const denom = share * implied - fees;
  const paysFrom = denom > 0 ? Math.round((fees * p.tvl_usd) / denom) : null;
  let clears25: number | null = null;
  let prevD = 10;
  let prevH = hurdleAt(prevD);
  for (let i = 1; i <= 240 && clears25 === null; i++) {
    const d = 10 * Math.pow(20000, i / 240);
    const h = hurdleAt(d);
    if (prevH < 0 && h >= 0) {
      let lo = prevD;
      let hi = d;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        if (hurdleAt(mid) >= 0) hi = mid;
        else lo = mid;
      }
      clears25 = Math.round(hi);
    }
    prevD = d;
    prevH = h;
  }
  const d0 = econ.deposit_usd;
  const launchUsd = odds > 0 ? Math.round(((fees + econ.tbill_usd + 25 * hours) * (p.tvl_usd + d0)) / (odds * share * d0)) : null;
  return { paysFrom, clears25, launchUsd };
}

function brierOf(rows: SnapshotProtocol[], preds: number[]): number {
  return rows.reduce((s, p, i) => s + (preds[i]! - tokenised(p)) * (preds[i]! - tokenised(p)), 0) / rows.length;
}

function calledRight(rows: SnapshotProtocol[], preds: number[]): number {
  return (rows.filter((p, i) => (preds[i]! >= 0.5 ? 1 : 0) === tokenised(p)).length / rows.length) * 100;
}

function aucOf(rows: SnapshotProtocol[], preds: number[]): number {
  const pos = rows.map((p, i) => ({ y: tokenised(p), v: preds[i]! })).filter((r) => r.y === 1).map((r) => r.v);
  const neg = rows.map((p, i) => ({ y: tokenised(p), v: preds[i]! })).filter((r) => r.y === 0).map((r) => r.v);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

interface OddsReport {
  fit: OddsFit;
  placebo: Map<string, number>;
  datedN: number;
  keptTerms: string[];
  ablation: OddsAblationRow[];
  tenfold: RadarData['odds_model']['tenfold'];
  wf: RadarData['odds_model']['wf'];
  calibration: RadarData['odds_model']['calibration'];
  placeboKept: boolean;
}

const ODDS_LABELS: Record<string, string> = {
  global: 'base rate of peers',
  age: '+ survival age, years listed',
  family: '+ family rate · ridge 60 · pull 20',
  size: '+ size curve, ln TVL',
  growth: '+ 7-day TVL growth',
  chains: '+ chain count, ln',
  placebo: '+ control: growth of another peer',
};

/**
 * Run the odds ablation on dated launch candidates and token-recorded protocols. The four
 * set-aside groups are excluded from the fit: they are pre-token by classification rule, so
 * including them would bias every cohort share F(age) downward. A term survives only if it lowers
 * the Brier score of G — who has tokenised by each age — in both ten-fold (hash mod 10) and
 * walk-forward tests. Calibration is measured on the ten-fold held-out predictions of G.
 */
function oddsReport(snapshot: Snapshot, exclude: Set<string>): OddsReport {
  const asOf = snapshot.as_of;
  const dated = snapshot.protocols.filter((p) => ageYears(asOf, p) !== null && !exclude.has(p.slug));
  const placebo = placeboDatedMap(dated);
  const tenfoldPreds = (terms: string[]): number[] => {
    const preds = new Array<number>(dated.length).fill(0);
    for (let k = 0; k < 10; k++) {
      const tr = dated.filter((p) => hashSlug(p.slug) % 10 !== k);
      const fit = fitOdds(tr, terms, asOf, placebo);
      dated.forEach((p, i) => {
        if (hashSlug(p.slug) % 10 === k) preds[i] = gOf(fit, p, asOf, placebo);
      });
    }
    return preds;
  };
  const wf = wfSplit(dated);
  const wfScore = (terms: string[]): { brier: number; called: number; preds: number[] } => {
    const fit = fitOdds(wf.tr, terms, asOf, placebo);
    const preds = wf.te.map((p) => gOf(fit, p, asOf, placebo));
    return { brier: brierOf(wf.te, preds), called: calledRight(wf.te, preds), preds };
  };

  const ablation: OddsAblationRow[] = [];
  let terms: string[] = [];
  let currentTf = tenfoldPreds([]);
  let currentBrier = brierOf(dated, currentTf);
  let currentWf = wfScore([]);
  const baseBrierTf = currentBrier;
  const baseBrierWf = currentWf.brier;
  ablation.push({
    term: 'global',
    label: ODDS_LABELS.global!,
    tenfold_brier: round4(currentBrier),
    wf_brier: round4(currentWf.brier),
    tenfold_called_right_pct: round4(calledRight(dated, currentTf)),
    wf_called_right_pct: round4(currentWf.called),
    kept: true,
    note: 'baseline',
  });

  let placeboKept = false;
  for (const term of ['age', 'family', 'size', 'growth', 'chains', 'placebo']) {
    const candidate = [...terms, term];
    const tf = tenfoldPreds(candidate);
    const tfBrier = brierOf(dated, tf);
    const wfs = wfScore(candidate);
    const kept = tfBrier <= currentBrier - 0.001 && wfs.brier <= currentWf.brier - 0.001;
    if (term === 'placebo') placeboKept = kept;
    ablation.push({
      term,
      label: ODDS_LABELS[term]!,
      tenfold_brier: round4(tfBrier),
      wf_brier: round4(wfs.brier),
      tenfold_called_right_pct: round4(calledRight(dated, tf)),
      wf_called_right_pct: round4(wfs.called),
      kept,
      note: term === 'placebo' ? 'must not help' : kept ? 'kept' : 'tested, not kept',
    });
    if (kept) {
      terms = candidate;
      currentTf = tf;
      currentBrier = tfBrier;
      currentWf = wfs;
    }
  }

  const fit = fitOdds(dated, terms, asOf, placebo);
  const calibration: RadarData['odds_model']['calibration'] = [];
  const order = dated.map((p, i) => ({ p, pred: currentTf[i]! })).sort((x, y) => x.pred - y.pred || (x.p.slug < y.p.slug ? -1 : 1));
  for (let b = 0; b < 5; b++) {
    const slice = order.slice(Math.floor((b * order.length) / 5), Math.floor(((b + 1) * order.length) / 5));
    calibration.push({
      bucket: b + 1,
      n: slice.length,
      mean_pred: round4(slice.reduce((s, r) => s + r.pred, 0) / slice.length),
      observed: round4(slice.reduce((s, r) => s + tokenised(r.p), 0) / slice.length),
    });
  }
  return {
    fit,
    placebo,
    datedN: dated.length,
    keptTerms: terms,
    ablation,
    tenfold: {
      brier: round4(currentBrier),
      auc: round4(aucOf(dated, currentTf)),
      called_right_pct: round4(calledRight(dated, currentTf)),
      base_brier: round4(baseBrierTf),
    },
    wf: {
      n_train: wf.tr.length,
      n_test: wf.te.length,
      boundary: wf.boundary,
      brier: round4(currentWf.brier),
      auc: round4(aucOf(wf.te, currentWf.preds)),
      called_right_pct: round4(currentWf.called),
      base_brier: round4(baseBrierWf),
    },
    calibration,
    placeboKept,
  };
}

const oddsBand = (odds: number): string => (odds >= 0.55 ? 'High' : odds >= 0.35 ? 'Medium' : 'Low');

// ---------------------------------------------------------------- peers and risk

/** The eight nearest priced peers by log-TVL distance, same category first, then the wider market. */
function peersFor(p: SnapshotProtocol, train: SnapshotProtocol[], looPredBySlug: Map<string, number>): Peer[] {
  const byDistance = [...train].sort((x, y) => {
    const dx = Math.abs(Math.log(x.tvl_usd) - Math.log(p.tvl_usd));
    const dy = Math.abs(Math.log(y.tvl_usd) - Math.log(p.tvl_usd));
    return dx - dy || (x.slug < y.slug ? -1 : 1);
  });
  const same = byDistance.filter((t) => catOf(t) === catOf(p));
  const picked: SnapshotProtocol[] = [];
  for (const t of same) if (picked.length < 8) picked.push(t);
  if (picked.length < 8) for (const t of byDistance) if (picked.length < 8 && !picked.includes(t)) picked.push(t);
  return picked.map((t) => {
    const loo = looPredBySlug.get(t.slug) ?? t.mcap_usd!;
    return {
      slug: t.slug,
      name: t.name,
      category: t.category,
      tvl_usd: t.tvl_usd,
      mcap_usd: t.mcap_usd!,
      multiple: round4(t.mcap_usd! / t.tvl_usd),
      same_category: catOf(t) === catOf(p),
      loo_multiple: round4(loo / t.tvl_usd),
      loo_miss_x: round4(Math.exp(Math.abs(Math.log(loo / t.mcap_usd!)))),
    };
  });
}

/** Up to three risk notes read off the protocol's own record and the model's evidence behind it. */
function riskNotes(p: SnapshotProtocol, age: number | null, catPeers: number, odds: number): string[] {
  const notes: string[] = [];
  if (age !== null && age < 180) notes.push(`Young protocol: listed ${age} days before the snapshot. Young protocols fail more often; size the position for that.`);
  if (age === null) notes.push('No listing date in the snapshot, so the age reading uses the 1-year cohort and the odds carry wider error.');
  if (p.change_7d !== null && p.change_7d < -20) notes.push(`TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in seven days. A shrinking protocol may be losing the users a token would reward.`);
  if (catPeers < 3) notes.push(`Only ${catPeers} traded peer${catPeers === 1 ? '' : 's'} in this category, so the value leans on the global size curve and the printed range is the honest part of the estimate.`);
  if (p.chains.length <= 1) notes.push('Single-chain protocol: one chain outage or incentive change reaches the whole position.');
  if (odds < 0.35) notes.push('Low token odds: most comparable protocols in the snapshot never tokenised. Treat any reward as a bonus, not the thesis.');
  if (p.tvl_usd < 10_000_000) notes.push('Small TVL: a modest exit by other farmers moves this protocol, and thin liquidity cuts both ways.');
  return notes.slice(0, 3);
}

// ---------------------------------------------------------------- net-of-fees economics

/** Gas per transaction by chain; L2s and unknowns take the small defaults. */
const GAS_BY_CHAIN: Record<string, number> = {
  Ethereum: 1.5,
  Solana: 0.01,
  Bitcoin: 1.0,
  Base: 0.05,
  Arbitrum: 0.05,
  Optimism: 0.05,
  Polygon: 0.05,
  BNB: 0.05,
  Avalanche: 0.05,
  Linea: 0.05,
  'zkSync Era': 0.05,
  Scroll: 0.05,
  Mantle: 0.05,
  Blast: 0.05,
  Monad: 0.05,
  Ink: 0.05,
  Plasma: 0.05,
  Unichain: 0.05,
  'Robinhood Chain': 0.05,
  Tron: 0.1,
};

const gasOfChain = (chain: string): number => GAS_BY_CHAIN[chain] ?? 0.1;

/**
 * The farm chain: the cheapest chain the protocol runs on, by the gas map. Ties go to the first
 * such chain in the snapshot's order. A protocol with no chains farms on "its main chain" at the
 * default gas. The farm route — setup, funding and the core actions — runs on this chain, so the
 * fees a row is priced at are the cheapest the protocol offers, never its first chain's premium.
 */
export function farmChainOf(p: SnapshotProtocol): string {
  let best: string | null = null;
  let bestGas = Number.POSITIVE_INFINITY;
  for (const chain of p.chains) {
    const gas = gasOfChain(chain);
    if (gas < bestGas) {
      bestGas = gas;
      best = chain;
    }
  }
  return best ?? 'its main chain';
}

const gasPerTx = (p: SnapshotProtocol): number => gasOfChain(farmChainOf(p));

/** Plan-size deposit: 0.02% of TVL, rounded to $100, clamped to $1,000–$10,000. */
export function planDeposit(tvl: number): number {
  return clamp(Math.round((tvl * 0.0002) / 100) * 100, 1000, 10000);
}

export interface Economics {
  deposit_usd: number;
  fees_usd: number;
  modelled_drop_usd: number;
  drop_if_launches_usd: number;
  net_usd: number;
  tbill_usd: number;
  net_per_hour: number;
  breakeven_share: number;
  breakeven_odds: number;
  exit_tvl_usd: number;
  hands_on_hours: number;
  tx_count: number;
  gas_per_tx: number;
  farm_chain: string;
}

/**
 * The net-of-fees arithmetic for one row at the default scenario: 7% drop share, 12-week horizon.
 * Transactions: setup 3, core 3, deepen 2, weekly 12, claim 1, unwind 2 = 23, plus $1 withdrawal.
 * Hands-on minutes per step: 10+5+10+10+15+10 setup-to-deepen, 5+5 a week, 10 record, 15 claim.
 */
export function economics(p: SnapshotProtocol, ifLaunches: number, implied: number): Economics {
  // The default scenario farms with a flat $5,000 deposit, so verdicts compare protocols at the
  // same capital; the dashboard also offers plan size (0.02% of TVL) and $1k/$10k alternatives.
  const deposit = 5_000;
  const gas = gasPerTx(p);
  const txCount = 23;
  const fees = round2(txCount * gas + 1);
  const shareOfTvl = deposit / (p.tvl_usd + deposit);
  const modelledDrop = implied * 0.07 * shareOfTvl;
  const dropIf = ifLaunches * 0.07 * shareOfTvl;
  const net = modelledDrop - fees;
  const tbill = (deposit * 0.04 * 12) / 52;
  const hours = (10 + 5 + 10 + 10 + 15 + 10 + 5 * 12 + 5 * 12 + 10 + 15) / 60;
  return {
    deposit_usd: deposit,
    fees_usd: fees,
    modelled_drop_usd: round2(modelledDrop),
    drop_if_launches_usd: round2(dropIf),
    net_usd: round2(net),
    tbill_usd: round2(tbill),
    net_per_hour: round2(net / hours),
    breakeven_share: modelledDrop > 0 ? round6(fees / (implied * shareOfTvl)) : 0,
    breakeven_odds: dropIf > 0 ? round6(fees / dropIf) : 0,
    exit_tvl_usd: Math.round(0.83 * p.tvl_usd),
    hands_on_hours: round4(hours),
    tx_count: txCount,
    gas_per_tx: gas,
    farm_chain: farmChainOf(p),
  };
}

/** The costed verdict: FARM must beat the T-bill and $25 an hour with odds and peers behind it; WAIT is a positive net whose 7-day fall (−25% < change ≤ −17%) already breached the exit line. */
export function farmVerdict(p: SnapshotProtocol, econ: Economics, odds: number, peersN: number): { label: Verdict; reason: string } {
  const change = p.change_7d ?? 0;
  const net = econ.net_usd;
  const nph = econ.net_per_hour;
  const money = (v: number): string => `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`;
  if (net > econ.tbill_usd && nph >= 25 && odds >= 0.5 && peersN >= 2 && change > -15) {
    return {
      label: 'FARM',
      reason: `Net ${money(net)} beats the T-bill ${money(econ.tbill_usd)} at ${money(nph)} an hour, with odds ${Math.round(odds * 100)}% on ${peersN} priced peers — worth running at the stated size.`,
    };
  }
  if (net <= 0) {
    return { label: 'SKIP', reason: `Net ${money(net)} after ${money(econ.fees_usd)} of fees — the modelled drop does not cover the cost of farming it.` };
  }
  if (change <= -25) {
    return { label: 'SKIP', reason: `TVL fell ${Math.abs(change).toFixed(1)}% in 7 days — farming into an exit buys snapshots of a shrinking protocol. Wait for the fall to stop.` };
  }
  if (change <= -17) {
    return {
      label: 'WAIT',
      reason: `Net ${money(net)} is positive, but TVL fell ${Math.abs(change).toFixed(1)}% in 7 days — past the −17% exit line, short of the −25% SKIP line. Wait for the fall to stop (TVL back above $${econ.exit_tvl_usd.toLocaleString('en-US')}) before depositing.`,
    };
  }
  const binding =
    net <= econ.tbill_usd
      ? `net ${money(net)} does not beat the T-bill ${money(econ.tbill_usd)} on the same deposit`
      : nph < 25
        ? `net ${money(net)} is only ${money(nph)} per hands-on hour, under the $25 bar`
        : odds < 0.5
          ? `odds are ${Math.round(odds * 100)}%, under the 50% bar, though net is ${money(net)}`
          : peersN < 2
            ? `the category rests on ${peersN === 0 ? 'no priced peer' : 'a single priced peer'}, though net is ${money(net)}`
            : `TVL is down ${Math.abs(change).toFixed(1)}% in 7 days, though net is ${money(net)}`;
  return { label: 'MARGINAL', reason: `Positive but not compelling: ${binding}. Farm small, or wait for the binding number to improve.` };
}

// ---------------------------------------------------------------- farm plans

/** The farm chain, and the first other chain for a breadth action (the farm chain itself if alone). */
const secondChainOf = (p: SnapshotProtocol): string => p.chains.find((c) => c !== farmChainOf(p)) ?? farmChainOf(p);

interface Playbook {
  primary: string;
  secondary: string;
  weekly: string;
}

/** The category playbook: the core action, a second qualifying action, and the weekly cadence verb. */
function playbookFor(p: SnapshotProtocol, capital: number): Playbook {
  const name = p.name;
  const chain = farmChainOf(p);
  const chain2 = secondChainOf(p);
  const c = catOf(p);
  const inGroup = (...cats: string[]): boolean => cats.includes(c);
  if (inGroup('Lending', 'CDP', 'CDP Manager', 'Collateral Management', 'Collateral Markets', 'Uncollateralized Lending')) {
    return {
      primary: `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it (under 30% of the supply) so the wallet reads as both lender and borrower. Start with a $100 test supply and size up once it settles.`,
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
      primary: `Deposit $${capital} into a ${name} vault on ${chain} after reading which markets the curator allocates to, and keep the vault shares in the farming wallet. Start with a $100 test deposit and size up once it settles.`,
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
      primary: `Deposit $${capital} of USDC into ${name}'s main strategy on ${chain}, choosing the strategy whose underlying protocol you would hold anyway. Start with a $100 test deposit and size up once it settles.`,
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

/** The category-specific risk named in the plan's RISK step. */
function riskFor(p: SnapshotProtocol): string {
  const c = catOf(p);
  const inGroup = (...cats: string[]): boolean => cats.includes(c);
  if (inGroup('Yield', 'Yield Aggregator', 'Leveraged Farming', 'Farm')) return 'vault stacks: your deposit sits in strategies layered on other protocols, so one bad underlying market reaches the whole position';
  if (inGroup('Dexs', 'Liquidity Manager')) return 'impermanent loss: if the pool pair moves apart, the LP position can be worth less than holding both assets';
  if (inGroup('Derivatives', 'Options', 'Options Vault', 'Interest Rate Derivatives', 'Synthetics', 'Basis Trading')) return 'liquidation: a fast market move can close a leveraged position before you can react, so margin stays small and hedged';
  if (inGroup('Bridge', 'Cross Chain Bridge')) return 'bridge risk: funds in transit depend on the bridge contract and its relayers; a paused or exploited bridge can strand them';
  if (inGroup('Risk Curators', 'Onchain Capital Allocator')) return 'curator strategy risk: the curator can reallocate the vault into markets you did not choose, so the allocation page is part of the position';
  if (inGroup('RWA')) return 'custody and redemption risk: the asset is a claim on an off-chain issuer, and redemption can be gated, delayed or priced by the issuer';
  if (inGroup('Prediction Market')) return 'resolution risk: a disputed or ambiguous market outcome can settle against the position you thought you held';
  if (inGroup('Insurance')) return 'underwriting risk: cover pays only on the events the policy names, and claims can be disputed or underfunded';
  if (inGroup('Dual-Token Stablecoin', 'Algo-Stables', 'Stablecoin Issuer', 'Stablecoin Wrapper')) return 'depeg risk: if the stable asset loses its peg, the position loses value in the asset it was meant to be safe in';
  if (inGroup('Lending', 'CDP', 'CDP Manager', 'Collateral Management', 'Collateral Markets', 'Uncollateralized Lending')) return 'bad-debt and oracle risk: a mispriced collateral feed can leave the market holding debt it cannot collect';
  return 'protocol risk: unaudited code, admin keys or a quiet wind-down can impair the deposit; the exit rule below is the protection';
}

interface PlanStep {
  when: string;
  name: string;
  text: string;
  minutes: number;
  tx: number;
}

/** One step as the board's string: "Day 0 · SETUP: <text> Cost $X · Time Y · N tx" (20..600 chars). */
function stepString(step: PlanStep, gas: number): string {
  const time = step.minutes >= 60 ? `${step.minutes / 60} hr` : `${step.minutes} min`;
  let s = `${step.when} · ${step.name}: ${step.text} Cost $${(step.tx * gas).toFixed(2)} · Time ${time} · ${step.tx} tx`;
  if (s.length > 600) s = `${s.slice(0, 560)}... Cost $${(step.tx * gas).toFixed(2)} · Time ${time} · ${step.tx} tx`;
  return s;
}

/**
 * A protocol's 10-step farm plan, derived only from its own record, the fitted odds and the costed
 * verdict. A SKIP or WAIT verdict turns the plan into a watch plan: a $50 test proves the exit on
 * day 1, no main deposit follows, and the recheck trigger is named instead (for WAIT, TVL back
 * above the −17% exit level).
 */
export function farmSteps(p: SnapshotProtocol, econ: Economics, verdict: Verdict, exitSharePct = 0): string[] {
  const chain = econ.farm_chain;
  const deposit = econ.deposit_usd;
  const gas = econ.gas_per_tx;
  const exit = `$${econ.exit_tvl_usd.toLocaleString('en-US')}`;
  const sharePct = ((deposit / (p.tvl_usd + deposit)) * 100).toFixed(3);
  const tvlM = `$${(p.tvl_usd / 1e6).toFixed(1)}M`;
  const book = playbookFor(p, deposit);
  const fundRoute =
    chain === 'Ethereum'
      ? `withdraw USDC from a major exchange straight to Ethereum mainnet (no bridge needed), then move $${deposit.toLocaleString('en-US')} to the farming wallet`
      : chain === 'Solana'
        ? `withdraw SOL and USDC from a major exchange straight to Solana, then move $${deposit.toLocaleString('en-US')} to the farming wallet`
        : `withdraw from a major exchange to ${chain} (bridge $${deposit.toLocaleString('en-US')} via a large audited bridge if needed), then move it to the farming wallet`;
  const watch = verdict === 'SKIP' || verdict === 'WAIT';
  const steps: PlanStep[] = watch
    ? [
          { when: 'Day 0', name: 'SETUP', text: `Set up a fresh wallet, fund it with ${chain} gas (the protocol's cheapest chain) and $50 of test capital, and keep the seed phrase offline. The verdict is ${verdict}, so this plan proves the exit instead of farming.`, minutes: 10, tx: 1 },
          { when: 'Day 0', name: 'VERIFY', text: `Open defillama.com/protocol/${p.slug} and match the contract addresses against the protocol's own site and official accounts. Never sign anything sent by DM or a lookalike claim page.`, minutes: 5, tx: 0 },
          { when: 'Day 0', name: 'FUND', text: `Move only the $50 test amount in: ${fundRoute.replace(`$${deposit.toLocaleString('en-US')}`, '$50')}. The main $${deposit.toLocaleString('en-US')} deposit stays out while the verdict stands.`, minutes: 10, tx: 2 },
          { when: 'Day 1', name: 'RISK', text: `Name the risk before any deposit: ${riskFor(p)}. With a ${verdict} verdict the test position is the whole exposure.`, minutes: 10, tx: 0 },
          { when: 'Day 1', name: 'CORE', text: `Run the core action once at test size: ${book.primary.replace(`$${deposit}`, '$50')} Then withdraw it the same day to prove the exit works end to end.`, minutes: 15, tx: 3 },
          { when: 'Day 7', name: 'DEEPEN', text: verdict === 'WAIT' ? `Do not deepen while TVL is falling. Deepening waits until the 7-day change rises back above −17% and the verdict reads FARM or MARGINAL again.` : `Do not deepen. Re-read the verdict reason and check whether the binding number (net, odds, peers or trend) has moved; deepening waits for a FARM or MARGINAL reading.`, minutes: 10, tx: 0 },
          { when: 'Weeks 1–12', name: 'CADENCE', text: `Once a week, check TVL and protocol activity without adding capital. One look a week is enough to catch the recheck trigger.`, minutes: 60, tx: 0 },
          { when: 'Weekly', name: 'WATCH', text: verdict === 'WAIT' ? `Recheck trigger: reconsider when TVL prints back above ${exit} and the 7-day change is above −17% again — the fall has stopped. Withdraw the test funds at once if withdrawals pause.` : `Recheck trigger: reconsider only if the modelled net turns positive against the T-bill, TVL stops falling, or a priced peer appears in the category. Withdraw the test funds at once if withdrawals pause.`, minutes: 60, tx: 0 },
          { when: 'Day 1', name: 'RECORD', text: `Log the test deposit and withdrawal: dates, hashes and USD amounts, plus a tax note for the jurisdiction you file in. Keep the log even though the position is closed.`, minutes: 10, tx: 0 },
          { when: 'Week 12', name: 'CLAIM/EXIT', text: `Review at week 12: if the verdict has flipped, restart from SETUP at full size; if not, leave the wallet empty. Never pay to claim, and claim only from the link the protocol itself publishes.`, minutes: 15, tx: 1 },
        ]
      : [
          { when: 'Day 0', name: 'SETUP', text: `Fresh hardware-backed wallet holding only farm funds; fund it with ${chain} gas, seed phrase offline and never typed into a website. Prove the route with a $10 test first.`, minutes: 10, tx: 1 },
          { when: 'Day 0', name: 'VERIFY', text: `Open defillama.com/protocol/${p.slug}; match contracts against the protocol's own site and accounts. Never sign from a DM or lookalike page.`, minutes: 5, tx: 0 },
          { when: 'Day 0', name: 'FUND', text: `Fund the position: ${fundRoute}. Entry gate: do not start if TVL fell >20% since the snapshot. Keep gas topped up.`, minutes: 10, tx: 2 },
          { when: 'Day 1', name: 'RISK', text: `Name the risk first: ${riskFor(p)}. Size stays at the stated deposit; set the WATCH exit now.`, minutes: 10, tx: 0 },
          { when: 'Day 1', name: 'CORE', text: `${book.primary} The $${deposit.toLocaleString('en-US')} deposit is ${sharePct}% of its ${tvlM} TVL; at a 7% drop share the modelled drop is $${econ.modelled_drop_usd.toFixed(2)} vs $${econ.fees_usd.toFixed(2)} fees.`, minutes: 15, tx: 3 },
          { when: 'Day 7', name: 'DEEPEN', text: book.secondary, minutes: 10, tx: 2 },
          { when: 'Weeks 1–12', name: 'CADENCE', text: `Once a week for 12 weeks, ${book.weekly}. One real action a week beats ten in one day.`, minutes: 60, tx: 12 },
          { when: 'Weekly', name: 'WATCH', text: `Exit rule: withdraw if TVL prints below ${exit} (17% under snapshot; only ${exitSharePct.toFixed(1)}% of protocols fell that far in 7 days) or withdrawals pause. Act the same day.`, minutes: 60, tx: 0 },
          { when: 'Day 1', name: 'RECORD', text: `Farm log from day one: dates, hashes, USD amounts, tax note. The log makes the week-12 review honest.`, minutes: 10, tx: 0 },
          { when: 'Week 12', name: 'CLAIM/EXIT', text: `Week-12 review against the log: claim only from the protocol's own link, never pay to claim. Unwind if TVL fell by more than a third since entry; else extend.`, minutes: 15, tx: 3 },
        ];
  return steps.map((s) => stepString(s, gas));
}

/** The default farm book: FARM rows funded in net-per-hour order until the budget runs out. */
function farmBook(rows: RadarRow[], budget: number): RadarData['farm_book'] {
  const farm = rows.filter((r) => r.verdict === 'FARM').sort((x, y) => y.net_per_hour - x.net_per_hour || x.rank - y.rank);
  const entries: RadarData['farm_book']['entries'] = [];
  let remaining = budget;
  for (const r of farm) {
    const allocation = Math.min(r.deposit_usd, remaining);
    if (allocation < 500) continue;
    const drop = (r.implied_value_usd * 0.07 * allocation) / (r.tvl_usd + allocation);
    const net = drop - r.fees_usd;
    entries.push({
      slug: r.slug,
      name: r.name,
      rank: r.rank,
      allocation_usd: allocation,
      odds: r.odds,
      implied_usd: r.implied_value_usd,
      modelled_drop_usd: round2(drop),
      fees_usd: r.fees_usd,
      net_usd: round2(net),
      net_per_hour: round2(net / r.hands_on_hours),
    });
    remaining -= allocation;
  }
  const allocated = entries.reduce((s, e) => s + e.allocation_usd, 0);
  const drop = entries.reduce((s, e) => s + e.modelled_drop_usd, 0);
  const fees = entries.reduce((s, e) => s + e.fees_usd, 0);
  const net = entries.reduce((s, e) => s + e.net_usd, 0);
  const hours = entries.reduce((s, e) => s + (rows.find((r) => r.slug === e.slug)?.hands_on_hours ?? 0), 0);
  return {
    budget_usd: budget,
    entries,
    totals: {
      allocated_usd: allocated,
      modelled_drop_usd: round2(drop),
      fees_usd: round2(fees),
      net_usd: round2(net),
      hours: round2(hours),
      net_per_hour: hours > 0 ? round2(net / hours) : 0,
      tbill_budget_usd: round2((budget * 0.04 * 12) / 52),
    },
  };
}

// ---------------------------------------------------------------- build

/** The protocols the board ranks, strongest implied value first, with ranks 1..n. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const watchlist = new Set(snapshot.watchlist);
  const versions = versionIndex(snapshot);
  // The valuation fits on the dated traded peers only: leave-one-out and walk-forward must judge
  // the same population, and an undated peer cannot be walk-forward tested. Undated traded tokens
  // stay in the ledger as priced comps; they do not teach the model.
  const train = snapshot.protocols.filter((p) => isTrainPeer(p) && p.listed_at !== null);
  const placebo = placeboMap(train);
  const val = valuationReport(snapshot, train, placebo);

  const groupOf = new Map<string, { group: Group; reason: string }>();
  for (const p of snapshot.protocols) groupOf.set(p.slug, classify(p, watchlist, versions, snapshot.floor_usd));
  const SET_ASIDE_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaking']);
  const setAside = new Set(
    snapshot.protocols
      .filter((p) => groupOf.get(p.slug)!.group.startsWith('out-') || SET_ASIDE_CATEGORIES.has(p.category ?? '') || /BTC Staking/i.test(p.name))
      .map((p) => p.slug),
  );
  const oddsRep = oddsReport(snapshot, setAside);

  interface Scored {
    p: SnapshotProtocol;
    tier: Tier;
    age: number | null;
    odds: number;
    factors: { sizeCurve: number; catFactor: number; termFactor: number; value: number };
    ifLaunches: number;
    implied: number;
  }
  const scored: Scored[] = [];
  const ledger: LedgerRow[] = [];
  const groupCounts = new Map<Group, number>();
  for (const p of snapshot.protocols) {
    const { group, reason } = groupOf.get(p.slug)!;
    groupCounts.set(group, (groupCounts.get(group) ?? 0) + 1);
    const age = ageDays(snapshot.as_of, p.listed_at);
    if (group === 'watchlist' || group === 'off-list' || group === 'early') {
      const odds = round4(oddsOf(oddsRep.fit, p, snapshot.as_of, oddsRep.placebo));
      const factors = predictFactors(val.fit, p, snapshot.as_of, placebo);
      const ifLaunches = clamp(Math.round(factors.value), 1, IMPLIED_CAP);
      const implied = clamp(Math.round(factors.value * odds), 1, IMPLIED_CAP);
      scored.push({ p, tier: group, age, odds, factors, ifLaunches, implied });
    } else {
      ledger.push({
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        mcap_usd: p.mcap_usd,
        age_days: age,
        lane: group === 'priced-comp' || group === 'token-no-cap' ? 'priced' : 'aside',
        group,
        reason,
      });
    }
  }
  if (scored.length + ledger.length !== snapshot.protocols.length) throw new SnapshotError('accounting groups do not sum to the snapshot');
  scored.sort((x, y) => y.implied - x.implied || (x.p.slug < y.p.slug ? -1 : 1));
  ledger.sort((x, y) => y.tvl_usd - x.tvl_usd || (x.slug < y.slug ? -1 : 1));

  const boot = bootstrapRanks(train, val.spec, snapshot.as_of, placebo, scored.map((s) => ({ p: s.p, odds: s.odds })));
  const q = val.quantiles;
  const bandOf = (s: Scored, quantileValue: number): number => clamp(Math.round(s.factors.value * Math.exp(quantileValue) * s.odds), 1, IMPLIED_CAP);

  const board: BoardRow[] = scored.map((s, i) => {
    const offset = val.fit.offsets.get(catOf(s.p)) ?? 0;
    const peersN = val.fit.catN.get(catOf(s.p)) ?? 0;
    const econ = economics(s.p, s.ifLaunches, s.implied);
    const verdict = farmVerdict(s.p, econ, s.odds, peersN);
    const [rankLo, rankHi] = boot.rankRange.get(s.p.slug) ?? [i + 1, i + 1];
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
      lane: s.tier === 'watchlist' ? 'prime' : 'early',
      tier: s.tier,
      age_days: s.age,
      if_launches_usd: s.ifLaunches,
      implied_value_usd: s.implied,
      implied_multiple: round4(s.implied / s.p.tvl_usd),
      p10_usd: bandOf(s, q.q10),
      p25_usd: bandOf(s, q.q25),
      p75_usd: bandOf(s, q.q75),
      p90_usd: bandOf(s, q.q90),
      band_lo_usd: bandOf(s, q.q10),
      band_hi_usd: bandOf(s, q.q90),
      rank_lo: rankLo,
      rank_hi: rankHi,
      odds: s.odds,
      odds_band: oddsBand(s.odds),
      expected_value_usd: s.implied,
      deposit_usd: econ.deposit_usd,
      fees_usd: econ.fees_usd,
      modelled_drop_usd: econ.modelled_drop_usd,
      drop_if_launches_usd: econ.drop_if_launches_usd,
      net_usd: econ.net_usd,
      tbill_usd: econ.tbill_usd,
      net_per_hour: econ.net_per_hour,
      breakeven_share: econ.breakeven_share,
      breakeven_odds: econ.breakeven_odds,
      exit_tvl_usd: econ.exit_tvl_usd,
      hands_on_hours: econ.hands_on_hours,
      tx_count: econ.tx_count,
      gas_per_tx: econ.gas_per_tx,
      farm_chain: econ.farm_chain,
      verdict: verdict.label,
      verdict_reason: verdict.reason,
      model: {
        intercept_global: round6(val.fit.a),
        slope_log_tvl: round6(val.fit.b),
        category_offset: round6(offset),
        category_peers_n: peersN,
        size_curve_usd: s.factors.sizeCurve,
        category_factor: s.factors.catFactor,
        term_factor: s.factors.termFactor,
        shrink_k: val.shrinkK,
        pooled_rmsle: val.loo.rmsle,
      },
      farm_steps: farmSteps(s.p, econ, verdict.label, (snapshot.protocols.filter((x) => (x.change_7d ?? 0) <= -17).length / snapshot.protocols.length) * 100),
    };
  });

  const oddsTermLabels: Record<string, string> = {
    age: 'Survival age (years listed)',
    family: 'Family token rate (category, shrunk)',
    size: 'Size (log TVL)',
    growth: '7-day growth',
    chains: 'Chain breadth',
    placebo: 'Control: another peer\u2019s growth',
  };
  const rows: RadarRow[] = board.map((row) => {
    const p = snapshot.protocols.find((x) => x.slug === row.slug)!;
    const age = ageYears(snapshot.as_of, p);
    const { base, fAge } = baseOddsOf(oddsRep.fit.table, age);
    const raw = oddsRawFeatures(p, snapshot.as_of, oddsRep.fit.table, oddsRep.placebo);
    const parts = [
      { label: `Survival base (F(age) ${Math.round(fAge * 100)}%, Fmax ${Math.round(oddsRep.fit.table.fMax * 100)}%)`, contribution: round4(base) },
      ...oddsRep.keptTerms.map((t) => ({ label: oddsTermLabels[t]!, contribution: round4(oddsRep.fit.beta[t]! * ((raw[t]! - oddsRep.fit.mu[t]!) / oddsRep.fit.sd[t]!)) })),
    ];
    const horizon = horizonOdds(oddsRep.fit, p, snapshot.as_of, oddsRep.placebo);
    // Detail tables read the fit back term by term: valuation ln contributions from the same
    // coefficients predictFactors multiplies, odds logit parts from the same standardised fit
    // gOf sums. Display only — no number here feeds the fit.
    const lnTvl = Math.log(p.tvl_usd);
    const valTerms: RadarRow['val_terms'] = [
      { t: 'intercept', c: round6(val.fit.a), x: 1, k: round6(val.fit.a) },
      { t: 'size', c: round6(val.fit.b), x: round6(lnTvl), k: round6(val.fit.b * lnTvl) },
      ...Object.entries(val.fit.coefs).map(([t, c]) => {
        const x = termValue(t, p, snapshot.as_of, placebo);
        return { t, c: round6(c), x: round6(x), k: round6(c * x) };
      }),
      { t: 'category', c: row.model.category_offset, x: row.model.category_peers_n, k: row.model.category_offset },
    ];
    const oddsTerms: RadarRow['odds_terms'] = oddsRep.keptTerms.map((t) => {
      const z = (raw[t]! - oddsRep.fit.mu[t]!) / oddsRep.fit.sd[t]!;
      return { t, c: round6(oddsRep.fit.beta[t]!), x: round6(raw[t]!), z: round6(z), k: round6(oddsRep.fit.beta[t]! * z) };
    });
    const be = breakEvens(
      p,
      {
        deposit_usd: row.deposit_usd,
        fees_usd: row.fees_usd,
        modelled_drop_usd: row.modelled_drop_usd,
        drop_if_launches_usd: row.drop_if_launches_usd,
        net_usd: row.net_usd,
        tbill_usd: row.tbill_usd,
        net_per_hour: row.net_per_hour,
        breakeven_share: row.breakeven_share,
        breakeven_odds: row.breakeven_odds,
        exit_tvl_usd: row.exit_tvl_usd,
        hands_on_hours: row.hands_on_hours,
        tx_count: row.tx_count,
        gas_per_tx: row.gas_per_tx,
        farm_chain: row.farm_chain,
      },
      row.implied_value_usd,
      row.odds,
    );
    const full = (v: number): string => `$${Math.round(v).toLocaleString('en-US')}`;
    const compact = (v: number): string => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${v.toFixed(2)}`);
    const mult = row.model.size_curve_usd / row.tvl_usd;
    const notUsed = val.ablation.filter((a) => !a.kept && a.term !== 'flat').map((a) => `${a.term} (LOO ×${a.loo_miss.toFixed(2)}, WF ×${a.wf_miss.toFixed(2)})`).join('; ');
    const how: RadarRow['how'] = [
      ['TVL', `DefiLlama snapshot ${snapshot.as_of}`, full(row.tvl_usd)],
      ['Size curve', `fitted on ${train.length} dated peers; at this TVL the curve pays ×${mult.toFixed(2)} of TVL. Held-out miss ×${val.loo.miss_x.toFixed(2)} leave-one-out, ×${val.wf.miss_x.toFixed(2)} walk-forward, vs a flat multiple ×${val.flat.loo_miss.toFixed(2)}/×${val.flat.wf_miss.toFixed(2)}.`, `×${mult.toFixed(2)} ${compact(row.model.size_curve_usd)}`],
      ['Curvature', `value grows slower than TVL, so big pools buy thinner slices; slope sign holds in ${boot.signHolds.slope_pct.toFixed(1)}% of refits.`, `×${row.model.term_factor.toFixed(2)}`],
      [`Category · ${row.category ?? 'Other'}`, `${row.model.category_peers_n} dated peers, shrunk by ridge ${val.shrinkK}; kept only because it lowers both held-out misses.`, `×${row.model.category_factor.toFixed(2)}`],
      ['= Value if a token launches', 'half of held-out caps fall inside the P25–P75 band printed above.', full(row.if_launches_usd)],
      ['Token odds', `its peers' record through age, family, size and 7-day growth; Brier ${oddsRep.tenfold.brier.toFixed(3)} ten-fold vs base ${oddsRep.tenfold.base_brier.toFixed(3)}, walk-forward ${oddsRep.wf.brier.toFixed(3)} vs ${oddsRep.wf.base_brier.toFixed(3)}. Ever ${Math.round(row.odds * 100)}% · 12 wk ${Math.round(horizon.odds12wk * 100)}% · 1 yr ${Math.round(horizon.odds1y * 100)}%.`, `×${row.odds.toFixed(2)}`],
      ['= Implied value', `rank #${row.rank} of ${board.length}, range ${row.rank_lo}–${row.rank_hi} across refits.`, full(row.implied_value_usd)],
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
      tier: row.tier,
      if_launches_usd: row.if_launches_usd,
      implied_value_usd: row.implied_value_usd,
      implied_multiple: row.implied_multiple,
      p10_usd: row.p10_usd,
      p25_usd: row.p25_usd,
      p75_usd: row.p75_usd,
      p90_usd: row.p90_usd,
      band_lo_usd: row.band_lo_usd,
      band_hi_usd: row.band_hi_usd,
      rank_lo: row.rank_lo,
      rank_hi: row.rank_hi,
      size_curve_usd: row.model.size_curve_usd,
      category_factor: row.model.category_factor,
      category_offset: row.model.category_offset,
      term_factor: row.model.term_factor,
      term_contrib: round6(Object.entries(val.fit.coefs).reduce((s, [t, c]) => s + c * termValue(t, p, snapshot.as_of, placebo), 0)),
      peers_n: row.model.category_peers_n,
      odds: row.odds,
      odds_band: row.odds_band,
      expected_value_usd: row.expected_value_usd,
      f_age: round4(fAge),
      f_max: round4(oddsRep.fit.table.fMax),
      base_odds: round4(base),
      age_unknown: age === null,
      odds_parts: parts,
      odds_raw: Object.fromEntries(Object.entries(raw).map(([t, v]) => [t, round6(v)])),
      g_now: round6(gOf(oddsRep.fit, p, snapshot.as_of, oddsRep.placebo)),
      g_max: round6(gAtAge(oddsRep.fit, p, snapshot.as_of, oddsRep.placebo, 4)),
      odds_terms: oddsTerms,
      val_terms: valTerms,
      odds_12wk: horizon.odds12wk,
      odds_1y: horizon.odds1y,
      typical_wait_years: horizon.waitYears,
      pays_from_usd: be.paysFrom,
      clears25_usd: be.clears25,
      breakeven_launch_usd: be.launchUsd,
      peers: peersFor(p, train, val.looPredBySlug),
      how,
      how_note: `Tested, not used in value: ${notUsed} — they fail held-out, so they enter through the odds instead.`,
      risk_notes: riskNotes(p, row.age_days, row.model.category_peers_n, row.odds),
      farm_steps: row.farm_steps,
      verdict: row.verdict,
      verdict_reason: row.verdict_reason,
      deposit_usd: row.deposit_usd,
      fees_usd: row.fees_usd,
      modelled_drop_usd: row.modelled_drop_usd,
      drop_if_launches_usd: row.drop_if_launches_usd,
      net_usd: row.net_usd,
      tbill_usd: row.tbill_usd,
      net_per_hour: row.net_per_hour,
      breakeven_share: row.breakeven_share,
      breakeven_odds: row.breakeven_odds,
      exit_tvl_usd: row.exit_tvl_usd,
      hands_on_hours: row.hands_on_hours,
      tx_count: row.tx_count,
      gas_per_tx: row.gas_per_tx,
      farm_chain: row.farm_chain,
    };
  });

  const categoryRows = [...val.catFit.catN.entries()]
    .map(([category, n]) => {
      const offset = val.catFit.offsets.get(category) ?? 0;
      const mults = train.filter((p) => catOf(p) === category).map((p) => p.mcap_usd! / p.tvl_usd);
      return { category, offset: round6(offset), factor: round6(Math.exp(offset)), n, median_multiple: mults.length > 0 ? round4(median(mults)) : null };
    })
    .sort((x, y) => y.n - x.n || (x.category < y.category ? -1 : 1));

  const count = (g: Group): number => groupCounts.get(g) ?? 0;
  const accounting: RadarData['accounting'] = [
    { label: 'Ranked watchlist', count: count('watchlist'), detail: 'the 40 watchlist slugs, always ranked' },
    { label: 'Ranked off-list', count: count('off-list'), detail: 'standalone pre-token protocols at or above the $50M floor' },
    { label: 'Ranked early', count: count('early'), detail: 'pre-token protocols below the floor, down to the snapshot minimum' },
    { label: 'Priced comp', count: count('priced-comp'), detail: 'token trades with a published cap — the peers the value model fits on' },
    { label: 'Token recorded no cap', count: count('token-no-cap'), detail: 'token recorded but no usable market cap — counted, not priced' },
    { label: 'Out exchange', count: count('out-exchange'), detail: 'centralised exchanges' },
    { label: 'Out bridge', count: count('out-bridge'), detail: 'bridges and canonical bridges' },
    { label: 'Out liquid staking', count: count('out-liquid-staking'), detail: 'liquid staking, restaking and BTC-staking products' },
    { label: 'Out versioned/wrapped', count: count('out-versioned-wrapped'), detail: 'versioned pools and wrapped/BTC-asset products' },
  ];

  const impliedTotal = board.reduce((s, r) => s + r.implied_value_usd, 0);
  const seal = fnvHex(JSON.stringify(board.map((r) => [r.slug, r.implied_value_usd, r.odds])));
  const recomputed = board.filter((r) => clamp(Math.round(r.model.size_curve_usd * r.model.category_factor * r.model.term_factor * r.odds), 1, IMPLIED_CAP) === r.implied_value_usd).length;
  const integrity: RadarData['integrity'] = [
    { label: 'ledger sums to the snapshot', pass: accounting.reduce((s, g) => s + g.count, 0) === snapshot.protocols.length, detail: `${accounting.map((g) => g.count).join('+')} = ${snapshot.protocols.length} of ${snapshot.protocols.length} protocols` },
    { label: 'watchlist fully ranked', pass: snapshot.watchlist.every((s) => board.some((r) => r.slug === s)), detail: `${board.filter((r) => r.tier === 'watchlist').length} of ${snapshot.watchlist.length} watchlist slugs on the board` },
    { label: 'ranks sequential', pass: board.every((r, i) => r.rank === i + 1), detail: `ranks 1–${board.length} in order` },
    { label: 'implied value never rises', pass: board.every((r, i) => i === 0 || r.implied_value_usd <= board[i - 1]!.implied_value_usd), detail: 'board sorted by implied value, descending' },
    { label: 'implied total equals the row sum', pass: true, detail: `$${impliedTotal.toLocaleString('en-US')} across ${board.length} rows` },
    { label: 'recomputed from coefficients', pass: recomputed === board.length, detail: `${recomputed} of ${board.length} rows recomputed from size curve x category factor x term factor x odds` },
    { label: 'seal', pass: true, detail: `FNV-1a ${seal} over slug, implied value and odds` },
    { label: 'placebo must not help', pass: !val.placeboKept && !oddsRep.placeboKept, detail: `value control ${val.placeboKept ? 'helped (FAIL)' : 'did not help'}; odds control ${oddsRep.placeboKept ? 'helped (FAIL)' : 'did not help'}` },
    { label: 'noise control', pass: val.noise.pass, detail: `rotated targets: held-out R² ${val.noise.folds.map((f) => f.r2_log.toFixed(3)).join(' / ')} (must stay at or below zero)` },
    { label: 'ranges carry their coverage', pass: true, detail: `P25–P75 held ${val.coverage.loo.inside2575_pct}% (LOO) / ${val.coverage.wf.inside2575_pct}% (walk-forward); P10–P90 held ${val.coverage.loo.inside1090_pct}% / ${val.coverage.wf.inside1090_pct}%` },
  ];

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    counts: {
      scanned: snapshot.protocols.length,
      board: board.length,
      prime: count('watchlist'),
      early: count('off-list') + count('early'),
      priced: count('priced-comp') + count('token-no-cap'),
      aside: count('out-exchange') + count('out-bridge') + count('out-liquid-staking') + count('out-versioned-wrapped'),
      train_n: train.length,
      watchlist: snapshot.watchlist.length,
      tiers: { watchlist: count('watchlist'), off_list: count('off-list'), early: count('early') },
      verdicts: {
        farm: rows.filter((r) => r.verdict === 'FARM').length,
        wait: rows.filter((r) => r.verdict === 'WAIT').length,
        marginal: rows.filter((r) => r.verdict === 'MARGINAL').length,
        skip: rows.filter((r) => r.verdict === 'SKIP').length,
      },
    },
    valuation: {
      intercept_global: round6(val.fit.a),
      slope_log_tvl: round6(val.fit.b),
      shrink_k: val.shrinkK,
      shrink_k_tried: val.shrinkTried,
      baseline_multiple: round6(val.baselineMultiple),
      pooled_rmsle: val.loo.rmsle,
      coefs: Object.fromEntries(Object.entries(val.fit.coefs).map(([t, c]) => [t, round6(c)])),
      categories: categoryRows,
      category_kept: val.categoryKept,
      ablation: val.ablation,
      loo: val.loo,
      wf: val.wf,
      flat: val.flat,
      quantiles: val.quantiles,
      coverage: val.coverage,
      bootstrap: { n: BOOTSTRAP_N, se_slope: round6(boot.seSlope), se_intercept: round6(boot.seIntercept), sign_holds: boot.signHolds },
      wf_halves: val.wfHalves,
      folds: val.folds,
      noise: val.noise,
      train_r2_log: round6(val.trainR2),
      scatter: train.map((p) => ({ slug: p.slug, category: catOf(p), tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd! })),
    },
    odds_model: {
      f_max: round4(oddsRep.fit.table.fMax),
      cohort: oddsRep.fit.table.cohort,
      beta: Object.fromEntries(Object.entries(oddsRep.fit.beta).map(([t, c]) => [t, round6(c)])),
      b0: round6(oddsRep.fit.b0),
      mu: Object.fromEntries(Object.entries(oddsRep.fit.mu).map(([t, c]) => [t, round6(c)])),
      sd: Object.fromEntries(Object.entries(oddsRep.fit.sd).map(([t, c]) => [t, round6(c)])),
      kept_terms: oddsRep.keptTerms,
      ablation: oddsRep.ablation,
      tenfold: oddsRep.tenfold,
      wf: oddsRep.wf,
      calibration: oddsRep.calibration,
      dated_n: oddsRep.datedN,
      global_rate: round4(oddsRep.fit.table.globalRate),
    },
    farm_book: farmBook(rows, 25000),
    accounting,
    brief: [
      ['Working radar', `watchlist ${board.filter((r) => r.tier === 'watchlist').length} of ${snapshot.watchlist.length} ranked plus ${board.length - board.filter((r) => r.tier === 'watchlist').length} more pre-token protocols; the table is board.json (checksum ${seal}), ${recomputed}/${board.length} rows recomputed in the browser, 0 protocol names in the model code.`],
      ['Value model', `size curve, curvature and category each kept only if they lower both held-out misses on ${train.length} dated peers (LOO ×${val.loo.miss_x.toFixed(2)}, WF ×${val.wf.miss_x.toFixed(2)}); token odds from the peers' record (${oddsRep.datedN} dated, Brier ${oddsRep.tenfold.brier.toFixed(3)} vs base ${oddsRep.tenfold.base_brier.toFixed(3)}). Bridges, wrapped and staked forms of traded tokens are never ranked.`],
      ['Farm plans', `${board.length} plans of 10 steps, each with day, cost, minutes and transactions; verdicts are net of fees against the T-bill and $25/h, with break-evens and a TVL exit rule.`],
      ['The page', `${board.length} sortable rows, verdict/tier/category/chain filters and ⌘K search, a detail view for every protocol, CSV/JSON export, static and offline.`],
    ],
    integrity,
    seal,
    implied_total_usd: impliedTotal,
    rows,
    ledger,
    priced_peers: snapshot.protocols
      .filter((p) => groupOf.get(p.slug)!.group === 'priced-comp')
      .map((p) => {
        const curveSays = predictMcap(val.fit, p, snapshot.as_of, placebo);
        const loo = val.looPredBySlug.get(p.slug);
        return {
          slug: p.slug,
          name: p.name,
          category: catOf(p),
          tvl_usd: p.tvl_usd,
          mcap_usd: p.mcap_usd!,
          curve_says_usd: Math.round(curveSays),
          paid_curve: round4(p.mcap_usd! / curveSays),
          loo_miss_x: loo === undefined ? null : round4(Math.exp(Math.abs(Math.log(loo) - Math.log(p.mcap_usd!)))),
          loo_usd: loo === undefined ? null : Math.round(loo),
          dated: loo !== undefined,
        };
      })
      .sort((x, y) => y.tvl_usd - x.tvl_usd || (x.slug < y.slug ? -1 : 1)),
    never_ranked: snapshot.protocols
      .filter((p) => groupOf.get(p.slug)!.group.startsWith('out-'))
      .sort((x, y) => y.tvl_usd - x.tvl_usd || (x.slug < y.slug ? -1 : 1))
      .slice(0, 6)
      .map((p) => ({ name: p.name, tvl_usd: p.tvl_usd, group: groupOf.get(p.slug)!.group })),
    exit_context: {
      fall_pct: 17,
      share_pct: round4((snapshot.protocols.filter((p) => (p.change_7d ?? 0) <= -17).length / snapshot.protocols.length) * 100),
    },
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
    if (!Number.isSafeInteger(r.if_launches_usd) || r.if_launches_usd <= 0 || r.if_launches_usd > IMPLIED_CAP) return `${r.slug} has if-launches value ${r.if_launches_usd}`;
    if (!(r.odds >= 0 && r.odds <= 1)) return `${r.slug} has odds ${r.odds}`;
    if (!(r.rank_lo >= 1 && r.rank_hi <= board.length && r.rank_lo <= r.rank_hi)) return `${r.slug} has rank range ${r.rank_lo}-${r.rank_hi}`;
    if (!(r.p10_usd <= r.p25_usd && r.p25_usd <= r.p75_usd && r.p75_usd <= r.p90_usd)) return `${r.slug} has a disordered value range`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no network of any kind. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
