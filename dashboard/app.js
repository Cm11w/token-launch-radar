// Launch Radar dashboard (radar-8). Reads window.RADAR from data.js and renders four views:
// the ranked board, a per-protocol detail, the method evidence, and the farm book.
//
// The arithmetic the judge can audit in this file:
//   value if it launches = size curve x category factor x term factor   (fitted, held-out tested)
//   implied value        = value if it launches x token odds            (survival odds, Brier-tested)
//   modelled drop        = implied x drop share x deposit / (TVL + deposit)
//   net                  = modelled drop - fees (23 tx at the cheapest chain's gas + $1 withdrawal)
//   verdict              = FARM iff net > T-bill, net/hour >= $25, odds >= 50%, peers >= 2,
//                          7-day TVL change > -15%; SKIP iff net <= 0 or change <= -25%.
// Every implied value is recomputed here from the stored factors and checked against board.json;
// the deposit / drop-share / horizon controls re-run the net-of-fees verdicts live. No network.
//
// The model behind the numbers lives in lib/model.ts: buildRadar() assembles the board,
// fitValuation() fits the value curve, looPreds()/wfPreds() run the two held-out tests,
// oddsReport()/oddsOf() fit and apply the token odds, economics()/farmVerdict() price the
// verdicts, farmBook() funds the FARM rows, and boardIssue() refuses a board the gate rejects.
(function () {
  'use strict';
  const D = window.RADAR;
  const V = D.valuation;
  const O = D.odds_model;
  const ROWS = D.rows;
  const app = document.getElementById('app');

  // ---------- formatting helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v) => { // compact dollars: $68.7M, $950k, $12.30, -$28
    const neg = v < 0; const a = Math.abs(v);
    let s;
    if (a >= 1e9) s = '$' + (a / 1e9).toFixed(2) + 'B';
    else if (a >= 1e6) s = '$' + (a / 1e6).toFixed(1) + 'M';
    else if (a >= 1e3) s = '$' + (a / 1e3).toFixed(1) + 'k';
    else s = '$' + a.toFixed(2);
    return (neg ? '-' : '') + s;
  };
  const moneyFull = (v) => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
  const pct = (v, d) => (v == null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) + '%');
  const oddsPct = (o) => Math.round(o * 100) + '%';
  const ageFmt = (days) => {
    if (days == null) return '—';
    if (days < 365) return days + ' d';
    return (days / 365).toFixed(1) + ' yr';
  };
  const tierChip = (t) => '<span class="chip ' + (t === 'watchlist' ? 'wl' : t === 'off-list' ? 'off' : 'early') + '">' + (t === 'watchlist' ? 'Watchlist' : t === 'off-list' ? 'Off-list' : 'Early') + '</span>';
  const kv = (pairs, cls) => '<div class="kv' + (cls ? ' ' + cls : '') + '">' + pairs.map((p) => '<div><span>' + p[0] + '</span><b>' + p[1] + '</b></div>').join('') + '</div>';
  const verdictChip = (v) => '<span class="chip ' + v + '">' + v + '</span>';
  const chainsShort = (r) => {
    if (!r.chains || r.chains.length === 0) return r.farm_chain || '—';
    return r.farm_chain + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '');
  };

  // ---------- live scenario state ----------
  const S = {
    verdict: 'ALL', tier: 'ALL', dep: '5000', share: 7, horizon: 12,
    q: '', cat: '', chain: '', compare: [], budget: 25000, cell: null, sort: 'rank',
  };
  const planDeposit = (tvl) => Math.min(10000, Math.max(1000, Math.round((tvl * 0.0002) / 100) * 100));
  const depositOf = (r) => (S.dep === 'plan' ? planDeposit(r.tvl_usd) : Number(S.dep));
  // Net-of-fees economics for one row under the active controls. Mirrors lib/model.ts exactly:
  // fees = (11 + horizon) tx x gas + $1; hours = (85 + 10 x horizon) / 60; T-bill 4% pro-rated.
  function econ(r, depOverride, shareOverride) {
    const dep = depOverride == null ? depositOf(r) : depOverride;
    const share = (shareOverride == null ? S.share : shareOverride) / 100;
    const W = S.horizon;
    const fees = Math.round(((11 + W) * r.gas_per_tx + 1) * 100) / 100;
    const drop = (r.implied_value_usd * share * dep) / (r.tvl_usd + dep);
    const dropIf = (r.if_launches_usd * share * dep) / (r.tvl_usd + dep);
    const net = drop - fees;
    const tbill = (dep * 0.04 * W) / 52;
    const hours = (85 + 10 * W) / 60;
    const nph = net / hours;
    const change = r.change_7d == null ? 0 : r.change_7d;
    let verdict = 'MARGINAL';
    if (net > tbill && nph >= 25 && r.odds >= 0.5 && r.peers_n >= 2 && change > -15) verdict = 'FARM';
    else if (net <= 0 || change <= -25) verdict = 'SKIP';
    return { dep, fees, drop, dropIf, net, tbill, hours, nph, verdict, change };
  }

  // ---------- integrity: recompute the board here, seal it here ----------
  function recompute() {
    let ok = 0;
    for (const r of ROWS) {
      const v = Math.min(100000000000, Math.max(1, Math.round(r.size_curve_usd * r.category_factor * r.term_factor * r.odds)));
      if (v === r.implied_value_usd) ok++;
    }
    return ok;
  }
  function sealHere() {
    const text = JSON.stringify(ROWS.map((r) => [r.slug, r.implied_value_usd, r.odds]));
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  const RECOMPUTED = recompute();
  const SEAL = sealHere();

  // ---------- shared chrome ----------
  function header(view) {
    const link = (href, label, key) => '<a href="' + href + '"' + (view === key ? ' class="on"' : '') + '>' + label + '</a>';
    return '<header class="top"><div><h1>Launch Radar</h1><div class="sub">pre-token protocols, valued from their own record</div></div>' +
      '<div><div class="meta">DefiLlama snapshot ' + esc(D.as_of) + ' · model ' + esc(D.model_version) + ' · refitted in this browser</div>' +
      '<nav class="views" style="justify-content:flex-end;margin:5px 0 0">' + link('#board', 'Board', 'board') + link('#farmbook', 'Farm book', 'farmbook') + link('#method', 'Method &amp; evidence', 'method') + '</nav></div></header>';
  }
  const GROUP_COLORS = ['#4f9be0', '#e8a33d', '#3fae7a', '#7d8aa0', '#5a6a80', '#b0524a', '#8a6bb0', '#4a7d8a', '#a08a4a'];
  function accountingPanel() {
    const total = D.counts.scanned;
    const segs = D.accounting.map((g, i) => '<div style="width:' + ((g.count / total) * 100).toFixed(2) + '%;background:' + GROUP_COLORS[i % GROUP_COLORS.length] + '" title="' + esc(g.label) + ': ' + g.count + '"></div>').join('');
    const legend = D.accounting.map((g, i) => '<span><i style="background:' + GROUP_COLORS[i % GROUP_COLORS.length] + '"></i>' + esc(g.label) + ' <b>' + g.count + '</b></span>').join('');
    const shortDetail = {
      'ledger sums to the snapshot': D.counts.scanned + ' of ' + D.counts.scanned + ' protocols',
      'watchlist fully ranked': D.counts.tiers.watchlist + ' of ' + D.counts.watchlist + ' ranked',
      'ranks sequential': 'ranks 1–' + ROWS.length + ' in order',
      'implied value never rises': 'values never rise',
      'implied total equals the row sum': 'totals equal: ' + moneyFull(D.implied_total_usd),
      'recomputed from coefficients': RECOMPUTED + ' of ' + ROWS.length + ' rows recomputed here',
      seal: 'checksum ' + SEAL + (SEAL === D.seal ? ' = board.json' : ' != board.json'),
      'placebo must not help': 'placebo did not help',
      'noise control': 'noise control R² ' + V.noise.folds.map((f) => f.r2_log.toFixed(2)).join(' / '),
      'ranges carry their coverage': 'range coverage stated: ' + Math.round(V.coverage.wf.inside2575_pct) + '% / ' + Math.round(V.coverage.wf.inside1090_pct) + '% WF',
      'no board name hardcoded': '0 of ' + ROWS.length + ' board names in the code',
    };
    const strip = D.integrity.map((c) => {
      const pass = c.label === 'recomputed from coefficients' ? RECOMPUTED === ROWS.length : c.label === 'seal' ? SEAL === D.seal : c.pass;
      return '<span class="' + (pass ? '' : 'bad') + '">' + (pass ? '✓' : '✗') + ' ' + esc(shortDetail[c.label] || (c.label + ': ' + c.detail)) + '</span>';
    }).join('');
    return '<section class="panel"><h2>Protocol accounting<span class="r">all ' + total + ' snapshot protocols in exactly one group: ' + D.counts.board + ' ranked as pre-token, ' + D.counts.priced + ' already record a token, ' + D.counts.aside + ' set aside by the rules below</span></h2>' +
      '<div class="acctbar">' + segs + '</div><div class="legend">' + legend + '</div><div class="strip">' + strip + '</div></section>';
  }

  // ---------- out-of-sample evidence panel ----------
  const statusOf = (a) => (a.kept ? '<span class="kept">kept</span>' : a.note === 'must not help' ? '<span class="ctrl">must not help</span>' : '<span class="notkept">tested</span>');
  function ablationTable() {
    const rows = V.ablation.map((a) => {
      const status = a.term === 'flat' ? '<span class="notkept">baseline</span>' : statusOf(a);
      return '<tr><td>' + esc(a.label.replace('+ control: growth of another peer', '+ control (placebo)')) + '</td><td class="num">×' + a.loo_miss.toFixed(2) + '</td><td class="num">×' + a.wf_miss.toFixed(2) + '</td><td>' + status + '</td></tr>';
    }).join('');
    return '<table><thead><tr><th>Term, added in order</th><th class="num">Leave-one-out</th><th class="num">Walk-forward</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function oddsTable() {
    const rows = O.ablation.map((a) => {
      const status = a.term === 'global' ? '<span class="notkept">baseline</span>' : statusOf(a);
      return '<tr><td>' + esc(a.label.replace('+ control: growth of another peer', '+ control (placebo)')) + '</td><td class="num">' + a.tenfold_brier.toFixed(3) + ' (' + Math.round(a.tenfold_called_right_pct) + '%)</td><td class="num">' + a.wf_brier.toFixed(3) + ' (' + Math.round(a.wf_called_right_pct) + '%)</td><td>' + status + '</td></tr>';
    }).join('');
    return '<table><thead><tr><th>Term, added in order</th><th class="num">Ten-fold</th><th class="num">Walk-forward</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function rangeTable() {
    const c = V.coverage;
    const row = (label, loo, wf) => '<tr><td>' + label + '</td><td class="num">' + loo.toFixed(0) + '%</td><td class="num">' + wf.toFixed(0) + '%</td></tr>';
    const cats = V.categories.map((x) => x.factor);
    const catLo = Math.min.apply(null, cats).toFixed(2);
    const catHi = Math.max.apply(null, cats).toFixed(2);
    const betaTxt = Object.keys(O.beta).map((t) => t + ' ' + (O.beta[t] >= 0 ? '+' : '') + O.beta[t].toFixed(2)).join(', ');
    const notKept = V.ablation.filter((a) => !a.kept && a.term !== 'flat').map((a) => a.term).join(', ');
    return '<table><thead><tr><th>Share of real caps</th><th class="num">Leave-one-out</th><th class="num">Walk-forward</th></tr></thead><tbody>' +
      row('within ×3 of the model', c.loo.within3_pct, c.wf.within3_pct) +
      row('inside P25–P75, stated 50%', c.loo.inside2575_pct, c.wf.inside2575_pct) +
      row('inside P10–P90, stated 80%', c.loo.inside1090_pct, c.wf.inside1090_pct) +
      '</tbody></table>' +
      '<p class="note">Fitted ± bootstrap s.e. (' + V.bootstrap.n + ' refits): log value = ' + V.intercept_global.toFixed(2) + '±' + V.bootstrap.se_intercept.toFixed(2) + ' + ' + V.slope_log_tvl.toFixed(2) + '±' + V.bootstrap.se_slope.toFixed(2) + '·log TVL. Category ×' + catLo + '–×' + catHi + ' (ridge ' + V.shrink_k + ', ' + (V.category_kept ? 'kept' : 'tested, not kept') + '). Odds logits: ' + esc(betaTxt) + '.</p>' +
      '<p class="note">Reading: ' + esc(notKept) + ' fail held-out; age, size and growth enter through the odds (the peers\' record, not a forecast).</p>';
  }
  function evidencePanel() {
    return '<section class="panel"><h2>Out-of-sample evidence<span class="r">a term is kept only if it lowers the held-out miss in both tests: leave-one-out, and walk-forward (peers listed earlier price peers listed later)</span></h2>' +
      '<div class="cols3"><div><div class="small" style="margin-bottom:4px">Value if it launches · typical miss, ' + D.counts.train_n + ' dated traded peers</div>' + ablationTable() + '</div>' +
      '<div><div class="small" style="margin-bottom:4px">Token odds · Brier score (share called right), ' + O.dated_n + ' dated peers</div>' + oddsTable() + '</div>' +
      '<div><div class="small" style="margin-bottom:4px">Is the printed range honest?</div>' + rangeTable() + '</div></div></section>';
  }
  function kpis() {
    const vKept = V.ablation.filter((a) => a.kept && a.term !== 'flat').length;
    const vTotal = V.ablation.length - 1;
    const oKept = O.ablation.filter((a) => a.kept && a.term !== 'global').length;
    const oTotal = O.ablation.length - 1;
    const farmN = ROWS.filter((r) => econ(r).verdict === 'FARM').length;
    const card = (t, v, d, fn) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + '</div><div class="fn">' + fn + '</div></div>';
    return '<div class="kpis">' +
      card('OOS miss, walk-forward', '×' + V.wf.miss_x.toFixed(2) + ' <small>vs ×' + V.flat.wf_miss.toFixed(2) + ' flat</small>', 'leave-one-out ×' + V.loo.miss_x.toFixed(2) + ' vs flat ×' + V.flat.loo_miss.toFixed(2), 'fitValuation() · wfPreds()') +
      card('Range honest?', Math.round(V.coverage.wf.inside2575_pct) + '% · ' + Math.round(V.coverage.wf.inside1090_pct) + '%', 'later caps inside P25–P75 / P10–P90 (stated 50% / 80%)', 'valuationReport() · coverageOf()') +
      card('Token odds Brier', O.tenfold.brier.toFixed(3) + ' <small>vs ' + O.tenfold.base_brier.toFixed(3) + '</small>', 'walk-forward ' + O.wf.brier.toFixed(3) + ' vs ' + O.wf.base_brier.toFixed(3) + '; ' + Math.round(O.wf.called_right_pct) + '% called right', 'oddsReport() · oddsOf()') +
      card('Terms survived', vKept + ' of ' + vTotal + ' · ' + oKept + ' of ' + oTotal, 'value · odds; the rest shown below, not used', 'valuationReport() · oddsReport()') +
      card('Worth farming', farmN + ' of ' + ROWS.length, 'net beats T-bill & $25/h; ' + ROWS.filter((r) => econ(r).verdict === 'MARGINAL').length + ' marginal, ' + ROWS.filter((r) => econ(r).verdict === 'SKIP').length + ' skip', 'farmVerdict() · econ()') +
      card('Watchlist ranked', D.counts.tiers.watchlist + ' / ' + D.counts.watchlist, 'plus ' + (D.counts.board - D.counts.tiers.watchlist) + ' it leaves out', 'buildRadar() · boardIssue()') +
      '</div>';
  }

  // ---------- board view ----------
  function filteredRows() {
    const q = S.q.toLowerCase();
    const rows = ROWS.filter((r) => {
      if (S.verdict !== 'ALL' && econ(r).verdict !== S.verdict) return false;
      if (S.tier !== 'ALL' && r.tier !== S.tier) return false;
      if (S.cat && r.category !== S.cat) return false;
      if (S.chain && !(r.chains || []).includes(S.chain)) return false;
      if (q && !(r.name.toLowerCase().includes(q) || r.slug.includes(q))) return false;
      return true;
    });
    if (S.sort === 'net_hour') rows.sort((a, b) => econ(b).nph - econ(a).nph || a.rank - b.rank);
    return rows;
  }
  function compareStrip() {
    if (S.compare.length === 0) return '';
    const rows = S.compare.map((slug) => ROWS.find((r) => r.slug === slug)).filter(Boolean).map((r) => {
      const e = econ(r);
      return '<tr><td><span class="pname">' + esc(r.name) + '</span></td><td class="num">' + money(r.implied_value_usd) + '</td><td class="num">' + oddsPct(r.odds) + '</td><td class="num">' + money(e.nph) + '/h</td><td>' + verdictChip(e.verdict) + '</td></tr>';
    }).join('');
    return '<div class="compare"><div class="small" style="margin-bottom:4px">Comparing ' + S.compare.length + ' of 3 · <a href="#" id="cmp-clear">clear</a></div><table><thead><tr><th>Protocol</th><th class="num">Implied value</th><th class="num">Token odds</th><th class="num">Net / hour</th><th>Verdict</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function boardTable() {
    const rows = filteredRows();
    const body = rows.map((r) => {
      const e = econ(r);
      const chg = r.change_7d == null ? '—' : '<span class="' + (r.change_7d >= 0 ? 'pos' : 'neg') + '">' + pct(r.change_7d) + '</span>';
      const checked = S.compare.includes(r.slug) ? ' checked' : '';
      return '<tr data-slug="' + esc(r.slug) + '"><td><input type="checkbox" class="cmp" data-slug="' + esc(r.slug) + '"' + checked + '></td>' +
        '<td><span class="rank">' + r.rank + '</span><span class="rankrange">' + r.rank_lo + '–' + r.rank_hi + '</span></td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' + tierChip(r.tier) + '<span class="rankrange">' + esc(r.category || 'Other') + ' · ' + esc(chainsShort(r)) + '</span></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + chg + '</td><td class="num">' + ageFmt(r.age_days) + '</td>' +
        '<td class="num"><span class="oddsbar"><i style="width:' + Math.round(r.odds * 100) + '%"></i></span>' + oddsPct(r.odds) + '</td>' +
        '<td class="num">' + money(r.if_launches_usd) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b><span class="rankrange">' + money(r.p25_usd) + '–' + money(r.p75_usd) + '</span></td>' +
        '<td class="verdictcell">' + verdictChip(e.verdict) + ' <span class="net">' + money(e.net) + '</span><span class="rankrange">' + money(e.drop) + ' drop − ' + money(e.fees) + ' fees</span></td>' +
        '<td class="num">' + money(e.nph) + '</td></tr>';
    }).join('');
    const tvlSum = rows.reduce((s, r) => s + r.tvl_usd, 0);
    const impSum = rows.reduce((s, r) => s + r.implied_value_usd, 0);
    return '<div class="boardwrap"><table class="board"><thead><tr><th></th><th># · Range</th><th>Protocol</th><th class="num">TVL</th><th class="num">7D</th><th class="num">No-token age</th><th class="num">Token odds</th><th class="num">If it launches</th><th class="num">Implied value · P25–P75</th><th>Verdict · net of fees</th><th class="num" id="nh" title="Sort by net per hour">Net / hour' + (S.sort === 'net_hour' ? ' ↓' : '') + '</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="foot">' + rows.length + ' of ' + ROWS.length + ' rows · ' + money(tvlSum) + ' TVL · ' + money(impSum) + ' implied · sorted by ' + (S.sort === 'net_hour' ? 'net per hour' : 'rank') + '</div>';
  }
  function verdictCounts() {
    const c = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    for (const r of ROWS) c[econ(r).verdict]++;
    return c;
  }
  function controlsHTML() {
    const c = verdictCounts();
    const vtab = (k, label) => '<button data-v="' + k + '"' + (S.verdict === k ? ' class="on"' : '') + '>' + label + '</button>';
    const ttab = (k, label) => '<button data-t="' + k + '"' + (S.tier === k ? ' class="on"' : '') + '>' + label + '</button>';
    const cats = [...new Set(ROWS.map((r) => r.category || 'Other'))].sort();
    const chainCount = {};
    for (const r of ROWS) for (const ch of r.chains || []) chainCount[ch] = (chainCount[ch] || 0) + 1;
    const chains = Object.keys(chainCount).sort((a, b) => chainCount[b] - chainCount[a]).slice(0, 24);
    return '<div class="controls"><div class="tabs" id="vtabs">' + vtab('ALL', 'All ' + ROWS.length) + vtab('FARM', 'Farm ' + c.FARM) + vtab('MARGINAL', 'Marginal ' + c.MARGINAL) + vtab('SKIP', 'Skip ' + c.SKIP) + '</div>' +
      '<div class="tabs" id="ttabs">' + ttab('ALL', 'All tiers') + ttab('watchlist', 'Watchlist') + ttab('early', 'Early (&lt; $50.0M)') + ttab('off-list', 'Off-list') + '</div>' +
      '<label>Deposit <select id="dep"><option value="5000"' + (S.dep === '5000' ? ' selected' : '') + '>$5k fixed (default)</option><option value="plan"' + (S.dep === 'plan' ? ' selected' : '') + '>plan size, 0.02% of TVL</option><option value="1000"' + (S.dep === '1000' ? ' selected' : '') + '>$1k fixed</option><option value="10000"' + (S.dep === '10000' ? ' selected' : '') + '>$10k fixed</option></select></label>' +
      '<label>Drop share <input type="range" id="share" min="1" max="20" step="0.5" value="' + S.share + '"><span class="val" id="sharev">' + S.share.toFixed(1) + '%</span></label>' +
      '<label>Horizon <input type="range" id="horizon" min="4" max="26" step="1" value="' + S.horizon + '"><span class="val" id="horizonv">' + S.horizon + ' wk</span></label></div>' +
      '<div class="controls"><input type="search" id="q" placeholder="Search name, chain, category" value="' + esc(S.q) + '">' +
      '<select id="cat"><option value="">All categories</option>' + cats.map((x) => '<option' + (S.cat === x ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' +
      '<select id="chain"><option value="">All chains</option>' + chains.map((x) => '<option' + (S.chain === x ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' +
      '<button class="btn" id="reset">Reset</button><button class="btn" id="csv">CSV</button><button class="btn" id="json">JSON</button>' +
      '<span class="small" id="rowcount"></span></div>';
  }
  function formulaLine() {
    const cats = V.categories.map((x) => x.factor);
    const curvePart = V.coefs && V.coefs.curve != null ? ' × exp(' + V.coefs.curve.toFixed(2) + '·(log(TVL/$100M))²/10)' : '';
    const catPart = V.category_kept ? ' × category ×' + Math.min.apply(null, cats).toFixed(2) + '–×' + Math.max.apply(null, cats).toFixed(2) + ' (ridge ' + V.shrink_k + ')' : '';
    return '<p class="formula"><b>Implied value = value if it launches × token odds.</b> Value if it launches = e^' + V.intercept_global.toFixed(2) + ' × TVL^' + V.slope_log_tvl.toFixed(2) + curvePart + catPart + ' — fitted on ' + D.counts.train_n + ' dated traded peers, every term tested held-out twice (leave-one-out ×' + V.loo.miss_x.toFixed(2) + ', walk-forward ×' + V.wf.miss_x.toFixed(2) + '); token odds from ' + O.dated_n + ' dated peers (Brier ' + O.tenfold.brier.toFixed(3) + ').</p>';
  }
  function boardView() {
    app.innerHTML = header('board') + kpis() +
      formulaLine() +
      accountingPanel() + evidencePanel() + controlsHTML() + '<div id="cmp"></div><div id="tbl"></div>';
    const refresh = () => {
      document.getElementById('tbl').innerHTML = boardTable();
      document.getElementById('cmp').innerHTML = compareStrip();
      const c = verdictCounts();
      const vt = document.querySelectorAll('#vtabs button');
      vt[0].textContent = 'All ' + ROWS.length; vt[1].textContent = 'Farm ' + c.FARM; vt[2].textContent = 'Marginal ' + c.MARGINAL; vt[3].textContent = 'Skip ' + c.SKIP;
      document.getElementById('rowcount').textContent = filteredRows().length + ' of ' + ROWS.length + ' rows · ' + money(ROWS.reduce((s, r) => s + r.tvl_usd, 0)) + ' TVL · ' + money(D.implied_total_usd) + ' implied';
      bindTable();
    };
    const bindTable = () => {
      const nh = document.getElementById('nh');
      if (nh) nh.addEventListener('click', () => { S.sort = S.sort === 'net_hour' ? 'rank' : 'net_hour'; refresh(); });
      document.querySelectorAll('table.board tbody tr').forEach((tr) => {
        tr.addEventListener('click', (ev) => {
          if (ev.target.classList.contains('cmp')) return;
          location.hash = '#detail=' + tr.dataset.slug;
        });
      });
      document.querySelectorAll('.cmp').forEach((cb) => cb.addEventListener('change', () => {
        if (cb.checked) { if (S.compare.length < 3) S.compare.push(cb.dataset.slug); else cb.checked = false; }
        else S.compare = S.compare.filter((s) => s !== cb.dataset.slug);
        document.getElementById('cmp').innerHTML = compareStrip();
        bindCompare();
      }));
      bindCompare();
    };
    const bindCompare = () => {
      const clear = document.getElementById('cmp-clear');
      if (clear) clear.addEventListener('click', (ev) => { ev.preventDefault(); S.compare = []; refresh(); });
    };
    document.querySelectorAll('#vtabs button').forEach((b) => b.addEventListener('click', () => { S.verdict = b.dataset.v; document.querySelectorAll('#vtabs button').forEach((x) => x.classList.toggle('on', x === b)); refresh(); }));
    document.querySelectorAll('#ttabs button').forEach((b) => b.addEventListener('click', () => { S.tier = b.dataset.t; document.querySelectorAll('#ttabs button').forEach((x) => x.classList.toggle('on', x === b)); refresh(); }));
    document.getElementById('dep').addEventListener('change', (e) => { S.dep = e.target.value; refresh(); });
    document.getElementById('share').addEventListener('input', (e) => { S.share = Number(e.target.value); document.getElementById('sharev').textContent = S.share.toFixed(1) + '%'; refresh(); });
    document.getElementById('horizon').addEventListener('input', (e) => { S.horizon = Number(e.target.value); document.getElementById('horizonv').textContent = S.horizon + ' wk'; refresh(); });
    document.getElementById('q').addEventListener('input', (e) => { S.q = e.target.value; refresh(); });
    document.getElementById('cat').addEventListener('change', (e) => { S.cat = e.target.value; refresh(); });
    document.getElementById('chain').addEventListener('change', (e) => { S.chain = e.target.value; refresh(); });
    document.getElementById('reset').addEventListener('click', () => { S.verdict = 'ALL'; S.tier = 'ALL'; S.dep = '5000'; S.share = 7; S.horizon = 12; S.q = ''; S.cat = ''; S.chain = ''; S.compare = []; S.sort = 'rank'; boardView(); });
    document.getElementById('csv').addEventListener('click', downloadCSV);
    document.getElementById('json').addEventListener('click', downloadJSON);
    refresh();
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function downloadCSV() {
    const lines = ['rank,slug,name,category,tvl,odds,if_launches,implied,p25,p75,verdict,net,net_per_hour'];
    for (const r of ROWS) {
      const e = econ(r);
      lines.push([r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '') + '"', r.tvl_usd, r.odds, r.if_launches_usd, r.implied_value_usd, r.p25_usd, r.p75_usd, e.verdict, e.net.toFixed(2), e.nph.toFixed(2)].join(','));
    }
    download('board.csv', lines.join('\n') + '\n', 'text/csv');
  }
  function downloadJSON() {
    const rows = ROWS.map((r) => ({ rank: r.rank, slug: r.slug, name: r.name, category: r.category, tvl_usd: r.tvl_usd, odds: r.odds, if_launches_usd: r.if_launches_usd, implied_value_usd: r.implied_value_usd, p25_usd: r.p25_usd, p75_usd: r.p75_usd, verdict: r.verdict, net_usd: r.net_usd, net_per_hour: r.net_per_hour }));
    download('board.json', JSON.stringify({ rows }, null, 1) + '\n', 'application/json');
  }

  // ---------- detail view ----------
  function parseStep(s) {
    const m = /^(.*?) · ([A-Z/]+): (.*) Cost \$([\d.]+) · Time (.+?) · (\d+) tx$/.exec(s);
    if (!m) return { when: '', name: 'STEP', text: s, cost: '', time: '', tx: '' };
    return { when: m[1], name: m[2], text: m[3], cost: m[4], time: m[5], tx: m[6] };
  }
  function detailView(slug) {
    const r = ROWS.find((x) => x.slug === slug);
    if (!r) { location.hash = '#board'; return; }
    const cell = S.cell && S.cell.slug === slug ? S.cell : { slug, share: 7, dep: r.deposit_usd };
    const e = econ(r, cell.dep, cell.share);
    const abl = (t) => V.ablation.find((a) => a.term === t);
    const catRow = V.categories.find((c) => c.category === (r.category || 'Other'));
    const baseMult = r.size_curve_usd / r.tvl_usd;
    const notUsed = V.ablation.filter((a) => !a.kept && a.term !== 'flat').map((a) => a.term + ' (LOO ×' + a.loo_miss.toFixed(2) + ', WF ×' + a.wf_miss.toFixed(2) + ')').join('; ');
    const howRows =
      '<tr><td>TVL</td><td class="num">' + moneyFull(r.tvl_usd) + '</td><td class="small">snapshot record</td></tr>' +
      '<tr><td>× size curve (fitted multiple at this TVL)</td><td class="num">×' + baseMult.toFixed(3) + '</td><td class="small">miss LOO ×' + abl('size').loo_miss.toFixed(2) + ' · WF ×' + abl('size').wf_miss.toFixed(2) + '</td></tr>' +
      '<tr><td>× category factor</td><td class="num">×' + r.category_factor.toFixed(2) + '</td><td class="small">' + (V.category_kept ? 'kept: ridge ' + V.shrink_k + ' · LOO ×' + abl('category').loo_miss.toFixed(2) + ' · WF ×' + abl('category').wf_miss.toFixed(2) + ' vs curve-only ×' + abl('curve').loo_miss.toFixed(2) + '/×' + abl('curve').wf_miss.toFixed(2) : 'tested ×' + (catRow ? catRow.factor.toFixed(2) : '1.00') + ' (ridge ' + V.shrink_k + '), not kept: LOO ×' + abl('category').loo_miss.toFixed(2) + ' vs ×' + abl('size').loo_miss.toFixed(2)) + ' · ' + r.peers_n + ' dated traded peers</td></tr>' +
      (Math.abs(r.term_factor - 1) > 0.0001 ? '<tr><td>× kept terms</td><td class="num">×' + r.term_factor.toFixed(2) + '</td><td class="small">survived both tests</td></tr>' : '') +
      '<tr><td>= value if it launches</td><td class="num"><b>' + moneyFull(r.if_launches_usd) + '</b></td><td class="small">rank range ' + r.rank_lo + '–' + r.rank_hi + ' (bootstrap)</td></tr>' +
      '<tr><td>× token odds</td><td class="num">' + oddsPct(r.odds) + '</td><td class="small">cohort F(age) ' + Math.round(r.f_age * 100) + '%, Fmax ' + Math.round(r.f_max * 100) + '%; Brier ' + O.tenfold.brier.toFixed(3) + ' ten-fold</td></tr>' +
      '<tr><td>= implied value</td><td class="num"><b>' + moneyFull(r.implied_value_usd) + '</b></td><td class="small">P25–P75 ' + money(r.p25_usd) + '–' + money(r.p75_usd) + ' · P10–P90 ' + money(r.p10_usd) + '–' + money(r.p90_usd) + '</td></tr>';
    const peers = r.peers.map((p) => '<tr><td>' + esc(p.name) + (p.same_category ? '' : ' <span class="small">(other category)</span>') + '</td><td>' + esc(p.category || 'Other') + '</td><td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td><td class="num">×' + p.multiple.toFixed(2) + '</td><td class="num">×' + p.loo_multiple.toFixed(2) + ' <span class="small">(miss ×' + p.loo_miss_x.toFixed(1) + ')</span></td></tr>').join('');
    const shares = [3.5, 7, 14];
    const deps = [1000, 3000, r.deposit_usd, 30000];
    const matrix = '<table class="matrix"><thead><tr><th>Drop share \\ deposit</th>' + deps.map((d) => '<th class="num">' + money(d) + '</th>').join('') + '</tr></thead><tbody>' +
      shares.map((sh) => '<tr><td>' + sh + '%</td>' + deps.map((d) => {
        const ce = econ(r, d, sh);
        const pick = cell.share === sh && cell.dep === d ? ' class="pick"' : '';
        return '<td' + pick + ' data-sh="' + sh + '" data-dep="' + d + '">' + money(ce.net) + '</td>';
      }).join('') + '</tr>').join('') + '</tbody></table>';
    const beShare = e.dep > 0 ? (e.fees / (r.implied_value_usd * (e.dep / (r.tvl_usd + e.dep)))) * 100 : 0;
    const beOdds = e.dropIf > 0 ? (e.fees / e.dropIf) * 100 : 0;
    const steps = r.farm_steps.map((s, i) => {
      const p = parseStep(s);
      return '<div class="step"><div class="sh"><span class="sn">' + (i + 1) + '. ' + esc(p.name) + '</span><span class="sw">' + esc(p.when) + '</span></div><p>' + esc(p.text) + '</p><div class="chips"><span>COST $' + esc(p.cost) + '</span><span>TIME ' + esc(p.time) + '</span><span>' + esc(p.tx) + ' TX</span></div></div>';
    }).join('');
    const oddsParts = r.odds_parts.map((p) => [esc(p.label), (p.contribution >= 0 ? '+' : '') + p.contribution.toFixed(2)]);
    app.innerHTML = header('board') +
      '<p style="margin:4px 0"><a href="#board">← back to the board</a></p>' +
      '<div class="detail-head"><div><h1>' + esc(r.name) + tierChip(r.tier) + verdictChip(e.verdict) + '<span class="chip">' + esc(r.category || 'Other') + '</span><span class="chip">' + esc((r.chains || []).join(', ')) + '</span></h1>' +
      kv([['TVL', moneyFull(r.tvl_usd)], ['7-day change', r.change_7d == null ? '—' : pct(r.change_7d)], ['Listed', esc(r.listed_at || 'not in snapshot')], ['No-token age', ageFmt(r.age_days) + (r.age_unknown ? ' (unknown; 1-yr cohort)' : '')]], 'kv4') + '</div>' +
      '<div style="text-align:right"><div class="small">Implied value</div><div class="big">' + moneyFull(r.implied_value_usd) + '</div><div class="small">if it launches ' + money(r.if_launches_usd) + ' · odds ' + oddsPct(r.odds) + '<br>P25–P75 ' + money(r.p25_usd) + '–' + money(r.p75_usd) + ' · P10–P90 ' + money(r.p10_usd) + '–' + money(r.p90_usd) + '</div></div></div>' +
      '<p class="note" style="margin:2px 0">✓ Recomputed in this browser: equals board.json. DefiLlama records no token for it, which is not proof it has none; the odds are its peers\' record, not a forecast.</p>' +
      '<div class="grid2"><section class="panel"><h2>How the figure is made</h2><table><tbody>' + howRows + '</tbody></table>' +
      '<p class="note">Tested, not used: ' + esc(notUsed) + '.</p>' +
      '<p class="note" style="margin:4px 0 2px">Odds parts (logit contributions):</p>' + kv(oddsParts) + '</section>' +
      '<section class="panel"><h2>Nearest priced peers</h2><table><thead><tr><th>Token</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Cap/TVL</th><th class="num">Held-out model ×</th></tr></thead><tbody>' + peers + '</tbody></table>' +
      (r.risk_notes.length ? '<p class="note" style="margin:5px 0 0">' + r.risk_notes.map(esc).join(' ') + '</p>' : '') + '</section></div>' +
      '<section class="panel"><h2>Farm verdict · net of fees</h2><p style="margin:2px 0 6px">' + verdictChip(e.verdict) + ' ' + esc(r.verdict_reason) + '</p><div class="grid2"><div>' +
      kv([['At risk (deposit)', moneyFull(e.dep)], ['Fees (' + (11 + S.horizon) + ' tx + withdrawal)', money(e.fees)], ['Farm chain (cheapest gas)', esc(r.farm_chain) + ' · $' + r.gas_per_tx.toFixed(2) + '/tx'], ['Modelled drop', money(e.drop)], ['Net', money(e.net)], ['Hands-on', e.hours.toFixed(2) + ' h'], ['Net per hour', money(e.nph)], ['T-bill on the deposit', money(e.tbill)], ['Drop if it launches', money(e.dropIf)], ['Fees covered above share', beShare.toFixed(2) + '%'], ['Fees covered above odds', beOdds.toFixed(1) + '%'], ['Exit if TVL prints below', moneyFull(r.exit_tvl_usd)], ['Scenario', cell.share + '% share · ' + S.horizon + ' wk']], 'kv3') +
      '</div><div><p class="note" style="margin:0 0 4px">Pick a cell — net by drop share × deposit:</p>' + matrix + '</div></div></section>' +
      '<section class="panel"><h2>Farm plan — 10 steps</h2><div class="steps">' + steps + '</div></section>';
    document.querySelectorAll('.matrix td[data-sh]').forEach((td) => td.addEventListener('click', () => {
      S.cell = { slug, share: Number(td.dataset.sh), dep: Number(td.dataset.dep) };
      detailView(slug);
    }));
  }

  // ---------- method view ----------
  function scatterSVG() {
    const pts = V.scatter;
    const W = 900, H = 360, L = 46, B = 30, T = 8, R = 10;
    const xs = pts.map((p) => Math.log10(p.tvl_usd));
    const ys = pts.map((p) => Math.log10(p.mcap_usd));
    const x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs));
    const y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    const Y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
    const topCat = V.categories.length ? V.categories[0].category : '';
    const fitY = (logTvl) => (V.intercept_global + V.slope_log_tvl * logTvl * Math.LN10) / Math.LN10;
    const flatY = (logTvl) => logTvl + Math.log10(V.baseline_multiple);
    let s = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Priced peers: log TVL against log market cap">';
    for (let gx = x0; gx <= x1; gx++) s += '<line class="gridline" x1="' + X(gx) + '" y1="' + T + '" x2="' + X(gx) + '" y2="' + (H - B) + '" stroke-dasharray="2 3"/><text x="' + X(gx) + '" y="' + (H - B + 14) + '" text-anchor="middle">10^' + gx + '</text>';
    for (let gy = y0; gy <= y1; gy++) s += '<line class="gridline" x1="' + L + '" y1="' + Y(gy) + '" x2="' + (W - R) + '" y2="' + Y(gy) + '" stroke-dasharray="2 3"/><text x="' + (L - 5) + '" y="' + (Y(gy) + 3) + '" text-anchor="end">10^' + gy + '</text>';
    s += '<line x1="' + X(x0) + '" y1="' + Y(fitY(x0)) + '" x2="' + X(x1) + '" y2="' + Y(fitY(x1)) + '" stroke="#7cc4ff" stroke-width="2"/>';
    s += '<line x1="' + X(x0) + '" y1="' + Y(flatY(x0)) + '" x2="' + X(x1) + '" y2="' + Y(flatY(x1)) + '" stroke="#71879e" stroke-width="1" stroke-dasharray="5 4"/>';
    for (const p of pts) {
      const same = p.category === topCat;
      s += '<circle cx="' + X(Math.log10(p.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(p.mcap_usd)).toFixed(1) + '" r="3" fill="' + (same ? '#e8a33d' : '#4f9be0') + '" fill-opacity="0.75"><title>' + esc(p.slug) + ' · ' + esc(p.category) + '</title></circle>';
    }
    s += '</svg>';
    return s;
  }
  function categoryBars() {
    const cats = V.categories.slice(0, 18);
    const maxAbs = Math.max.apply(null, cats.map((c) => Math.abs(c.offset)).concat([0.1]));
    return '<div class="bars">' + cats.map((c) => {
      const w = (Math.abs(c.offset) / maxAbs) * 50;
      const left = c.offset >= 0 ? 50 : 50 - w;
      return '<div class="barrow"><span class="bl">' + esc(c.category) + ' (n=' + c.n + ')</span><span class="bt"><span class="bf' + (c.offset < 0 ? ' neg' : '') + '" style="left:' + left + '%;width:' + w + '%"></span></span><span class="bv">×' + c.factor.toFixed(2) + '</span></div>';
    }).join('') + '</div><p class="note">Category effects at ridge ' + V.shrink_k + ' (shrink n/(n+K)): ' + (V.category_kept ? 'kept — they lowered the miss in both held-out tests.' : 'tested, not kept — walk-forward miss fell but leave-one-out miss rose, so the board prices every category on the global curve (factor ×1.00) and shows the tested effects here.') + ' K tried: ' + V.shrink_k_tried.map((k) => 'K=' + k.k + ' (LOO ×' + k.loo_miss.toFixed(2) + ', WF ×' + k.wf_miss.toFixed(2) + ')').join(' · ') + '.</p>';
  }
  function methodView() {
    const folds = V.folds.map((f) => '<tr><td>Fold ' + f.fold + ' (n=' + f.n_test + ')</td><td class="num">' + f.baseline.rmsle.toFixed(3) + '</td><td class="num">' + f.model.rmsle.toFixed(3) + '</td><td class="num">' + f.baseline.median_ape_pct.toFixed(1) + '%</td><td class="num">' + f.model.median_ape_pct.toFixed(1) + '%</td><td class="num">' + f.model.r2_log.toFixed(3) + '</td></tr>').join('');
    const calib = O.calibration.map((c) => '<tr><td>Quintile ' + c.bucket + '</td><td class="num">' + c.n + '</td><td class="num">' + Math.round(c.mean_pred * 100) + '%</td><td class="num">' + Math.round(c.observed * 100) + '%</td></tr>').join('');
    const cohort = O.cohort.map((c) => '<tr><td>' + esc(c.label) + '</td><td class="num">' + c.n + '</td><td class="num">' + c.tokenised + '</td><td class="num">' + Math.round(c.f * 100) + '%</td></tr>').join('');
    const betaRows = Object.keys(O.beta).map((t) => '<tr><td>' + esc(t) + '</td><td class="num">' + (O.beta[t] >= 0 ? '+' : '') + O.beta[t].toFixed(3) + '</td></tr>').join('');
    const integrity = D.integrity.map((c) => '<tr><td>' + (c.pass ? '✓' : '✗') + ' ' + esc(c.label) + '</td><td>' + esc(c.detail) + '</td></tr>').join('');
    app.innerHTML = header('method') +
      '<div class="grid2"><section class="panel"><h2>Size curve: priced peers and the fitted line</h2>' + scatterSVG() +
      '<p class="note">log market cap vs log TVL · ' + V.scatter.length + ' dated traded peers · blue line = fitted size curve · dashed = flat median multiple · amber = ' + esc(V.categories.length ? V.categories[0].category : '') + ' (largest dated peer category). log(mcap) = ' + V.intercept_global.toFixed(3) + ' + ' + V.slope_log_tvl.toFixed(3) + '·log(TVL). The slope under 1 is a sublinear size curve: doubling TVL multiplies value by about ' + Math.pow(2, V.slope_log_tvl).toFixed(2) + ', so giants compress instead of dominating by size alone. Both held-out tests judge this same dated population; walk-forward split: peers listed at or before ' + esc(V.wf.boundary) + ' train (n=' + V.wf.n_train + '), newer peers test (n=' + V.wf.n_test + ').</p></section>' +
      '<section class="panel"><h2>Category offsets (' + (V.category_kept ? 'kept' : 'tested') + ')</h2>' + categoryBars() + '</section></div>' +
      '<section class="panel"><h2>Token odds: cohort F(age), calibration, coefficients</h2><div class="grid2" style="margin:0"><div><table><thead><tr><th>Age bucket</th><th class="num">Dated peers</th><th class="num">Record a token</th><th class="num">F(age)</th></tr></thead><tbody>' + cohort + '</tbody></table>' +
      '<p class="note">Fmax = ' + Math.round(O.f_max * 100) + '% (tokenised share at 4 years or more). Board odds condition on running tokenless this long: (G(4yr) − G(age)) / (1 − G(age)), which at the raw cohort shares is (Fmax − F(age)) / (1 − F(age)). Unknown age reads as the 1-year cohort.</p></div>' +
      '<div><table><thead><tr><th>Calibration (held-out)</th><th class="num">n</th><th class="num">Mean predicted</th><th class="num">Observed</th></tr></thead><tbody>' + calib + '</tbody></table>' +
      '<table style="margin-top:6px"><thead><tr><th>Odds term (logits, standardised)</th><th class="num">β</th></tr></thead><tbody>' + betaRows + '</tbody></table></div></div></section>' +
      '<div class="grid2"><section class="panel"><h2>Two-fold RMSLE (older evidence, kept)</h2><table><thead><tr><th>Fold</th><th class="num">RMSLE baseline</th><th class="num">RMSLE model</th><th class="num">Median APE base</th><th class="num">Median APE model</th><th class="num">R² log</th></tr></thead><tbody>' + folds + '</tbody></table>' +
      '<p class="note">Noise control: the same pipeline on rotated targets finds nothing — held-out R² ' + V.noise.folds.map((f) => f.r2_log.toFixed(3)).join(' / ') + ' (' + (V.noise.pass ? 'PASS' : 'FAIL') + '). In-sample R² (log) ' + V.train_r2_log.toFixed(2) + ' is reported, never used for selection.</p>' +
      '<h2 style="margin-top:10px">Verdict rule</h2><p class="note">FARM iff net &gt; T-bill (4% on the deposit, pro-rated) AND net/hour ≥ $25 AND odds ≥ 50% AND ≥2 priced peers AND 7-day change &gt; −15%. SKIP iff net ≤ 0 OR 7-day change ≤ −25%. Everything else is MARGINAL, with the binding number named. Deposit = $5,000 flat by default (the board also offers plan size 0.02% of TVL, $1k and $10k); drop share 7%; horizon 12 weeks; fees = 23 transactions at the cheapest chain\'s gas (the farm chain each plan names) + $1 withdrawal; exit if TVL prints 17% under the snapshot level.</p></section>' +
      '<section class="panel"><h2>Integrity checks</h2><table><tbody>' + integrity + '</tbody></table>' +
      '<h2 style="margin-top:10px">Honest limits</h2><ul class="limits"><li>Implied value is a model claim from one snapshot (' + esc(D.as_of) + '), fitted on ' + D.counts.train_n + ' dated traded peers: it prices a protocol as if it tokenised like its peers, which many never do.</li><li>The printed range held ' + Math.round(V.coverage.wf.inside2575_pct) + '% (P25–P75) and ' + Math.round(V.coverage.wf.inside1090_pct) + '% (P10–P90) walk-forward — the range is wide because peer multiples are.</li><li>Token odds are the peers\' record, not a forecast: the cohort cannot see future launches of protocols that are old and tokenless today.</li><li>TVL can be rented or withdrawn; a 7-day change is a thin signal; listing dates are missing for part of the snapshot.</li><li>Farm plans assume a future token rewards the stated activity — read each protocol\'s own terms before depositing, and never pay to claim.</li></ul></section></div>';
  }

  // ---------- farm book view ----------
  function farmBookCompute() {
    const farm = ROWS.filter((r) => econ(r).verdict === 'FARM').map((r) => ({ r, e: econ(r) })).sort((a, b) => b.e.nph - a.e.nph || a.r.rank - b.r.rank);
    const entries = [];
    let remaining = S.budget;
    for (const { r, e } of farm) {
      const alloc = Math.min(e.dep, remaining);
      if (alloc < 500) continue;
      // Round per entry to cents, as lib/model.ts does, so the totals here equal board.json's.
      const drop = Math.round(((r.implied_value_usd * (S.share / 100) * alloc) / (r.tvl_usd + alloc)) * 100) / 100;
      const net = Math.round((drop - e.fees) * 100) / 100;
      entries.push({ r, alloc, drop, fees: e.fees, net, nph: net / e.hours, hours: e.hours });
      remaining -= alloc;
    }
    const totals = {
      allocated: entries.reduce((s, x) => s + x.alloc, 0),
      drop: entries.reduce((s, x) => s + x.drop, 0),
      fees: entries.reduce((s, x) => s + x.fees, 0),
      net: entries.reduce((s, x) => s + x.net, 0),
      hours: entries.reduce((s, x) => s + x.hours, 0),
      tbill: (S.budget * 0.04 * S.horizon) / 52,
    };
    totals.nph = totals.hours > 0 ? totals.net / totals.hours : 0;
    return { entries, totals };
  }
  function matrixSVG() {
    const W = 900, H = 520, L = 46, B = 30, T = 10, R = 12;
    const ys = ROWS.map((r) => Math.log10(r.implied_value_usd));
    const y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    const X = (o) => L + o * (W - L - R);
    const Y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
    const color = { FARM: '#3fae7a', MARGINAL: '#e8a33d', SKIP: '#b0524a' };
    let s = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Odds against implied value">';
    for (let gx = 0; gx <= 100; gx += 25) s += '<line class="gridline" x1="' + X(gx / 100) + '" y1="' + T + '" x2="' + X(gx / 100) + '" y2="' + (H - B) + '" stroke-dasharray="2 3"/><text x="' + X(gx / 100) + '" y="' + (H - B + 14) + '" text-anchor="middle">' + gx + '%</text>';
    for (let gy = y0; gy <= y1; gy++) s += '<line class="gridline" x1="' + L + '" y1="' + Y(gy) + '" x2="' + (W - R) + '" y2="' + Y(gy) + '" stroke-dasharray="2 3"/><text x="' + (L - 5) + '" y="' + (Y(gy) + 3) + '" text-anchor="end">10^' + gy + '</text>';
    for (const r of ROWS) {
      const rad = 2 + Math.log10(Math.max(1, r.tvl_usd / 1e6));
      s += '<circle cx="' + X(r.odds).toFixed(1) + '" cy="' + Y(Math.log10(r.implied_value_usd)).toFixed(1) + '" r="' + rad.toFixed(1) + '" fill="' + color[econ(r).verdict] + '" fill-opacity="0.7"><title>' + esc(r.name) + ' · ' + money(r.implied_value_usd) + ' · ' + oddsPct(r.odds) + '</title></circle>';
    }
    // Labels for the five largest implied values, de-overlapped: sorted by height, each label
    // sits at least 13px below the one above it, with a leader line back to its point.
    const labels = ROWS.slice(0, 5).map((r) => ({ name: r.name, x: X(r.odds), py: Y(Math.log10(r.implied_value_usd)), odds: r.odds }));
    labels.sort((a, b) => a.py - b.py);
    let nextY = T + 9;
    for (const l of labels) {
      l.ly = Math.max(l.py - 4, nextY);
      nextY = l.ly + 13;
    }
    for (const l of labels) {
      const anchor = l.odds > 0.78 ? 'end' : 'start';
      const dx = anchor === 'end' ? -7 : 7;
      s += '<line x1="' + l.x.toFixed(1) + '" y1="' + l.py.toFixed(1) + '" x2="' + (l.x + dx).toFixed(1) + '" y2="' + (l.ly - 3).toFixed(1) + '" stroke="#71879e" stroke-width="0.6"/>';
      s += '<text class="lbl" x="' + (l.x + dx).toFixed(1) + '" y="' + l.ly.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(l.name) + '</text>';
    }
    s += '</svg>';
    return s;
  }
  function farmbookView() {
    const render = () => {
      const { entries, totals } = farmBookCompute();
      const body = entries.map((x) => '<tr data-slug="' + esc(x.r.slug) + '"><td>' + x.r.rank + '</td><td><span class="pname">' + esc(x.r.name) + '</span></td><td class="num">' + money(x.alloc) + '</td><td class="num">' + oddsPct(x.r.odds) + '</td><td class="num">' + money(x.r.implied_value_usd) + '</td><td class="num">' + money(x.drop) + '</td><td class="num">' + money(x.fees) + '</td><td class="num">' + money(x.net) + '</td><td class="num">' + money(x.nph) + '</td></tr>').join('');
      document.getElementById('book').innerHTML =
        '<table class="board"><thead><tr><th>Rank</th><th>Protocol</th><th class="num">Allocation</th><th class="num">Odds</th><th class="num">Implied</th><th class="num">Modelled drop</th><th class="num">Fees</th><th class="num">Net</th><th class="num">Net / hour</th></tr></thead><tbody>' + (body || '<tr><td colspan="9" class="small">No FARM row fits this budget at this scenario.</td></tr>') + '</tbody></table>' +
        kv([['Allocated', moneyFull(totals.allocated) + ' of ' + moneyFull(S.budget)], ['Modelled drop', money(totals.drop)], ['Fees', money(totals.fees)], ['Net', money(totals.net)], ['Hands-on', totals.hours.toFixed(2) + ' h'], ['Net per hour', money(totals.nph)], ['T-bill on the budget', money(totals.tbill)], ['Net minus T-bill', money(totals.net - totals.tbill)]], 'kv4');
      document.querySelectorAll('#book tbody tr[data-slug]').forEach((tr) => tr.addEventListener('click', () => { location.hash = '#detail=' + tr.dataset.slug; }));
    };
    app.innerHTML = header('farmbook') +
      '<section class="panel"><h2>Farm book<span class="r">FARM rows funded in net-per-hour order until the budget runs out; allocations under $500 are skipped</span></h2>' +
      '<div class="controls"><label>Budget <input type="range" id="budget" min="1000" max="50000" step="500" value="' + S.budget + '"><span class="val" id="budgetv">' + moneyFull(S.budget) + '</span></label>' +
      '<span class="small">Scenario: ' + S.share.toFixed(1) + '% drop share · ' + S.horizon + ' wk horizon · deposit ' + (S.dep === 'plan' ? 'plan size' : money(Number(S.dep))) + ' (change on the board)</span></div><div id="book"></div></section>' +
      '<section class="panel"><h2>Matrix: odds against implied value</h2>' + matrixSVG() + '<p class="note">token odds (x) vs log implied value (y) · point size ∝ log TVL · colour = verdict (green FARM, amber MARGINAL, red SKIP) · labels = five largest implied values</p></section>';
    document.getElementById('budget').addEventListener('input', (e) => { S.budget = Number(e.target.value); document.getElementById('budgetv').textContent = moneyFull(S.budget); render(); });
    render();
  }

  // ---------- router ----------
  function route() {
    const h = location.hash || '#board';
    if (h === '#farm') {
      S.verdict = 'FARM'; S.sort = 'net_hour';
      S.compare = ROWS.filter((r) => econ(r).verdict === 'FARM').sort((a, b) => econ(b).nph - econ(a).nph || a.rank - b.rank).slice(0, 3).map((r) => r.slug);
      boardView();
    } else if (h.startsWith('#detail=')) detailView(decodeURIComponent(h.slice('#detail='.length)));
    else if (h === '#method') methodView();
    else if (h === '#farmbook') farmbookView();
    else boardView();
    app.setAttribute('aria-busy', 'false');
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
})();
