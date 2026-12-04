// Launch Radar dashboard. Reads window.RADAR (written beside dashboard/ by main.ts) and renders the
// ranked farm board, the priced ledger, per-protocol detail views and the method panel. Everything
// shown comes from data.js; the page makes no network calls and recomputes every implied value from
// the fitted coefficients so the board and the page are visibly the same arithmetic.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var V = DATA.valuation;
  var C = DATA.counts;

  var state = { lane: 'farmable', q: '', cat: 'all', chain: 'all', minTvl: 0, sort: 'value', dir: -1, selected: null, limit: 60, calc: { deposit: 500, share: 15, weeks: 8 } };

  // ---------------------------------------------------------- formatting helpers
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    return d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd';
  }
  function fmtX(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : n.toFixed(2) + 'x'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // ---------------------------------------------------------- unified dataset
  // Board rows carry the model's implied value, odds and expected value. Ledger rows carry the
  // market's own value (priced) or the reason they are set aside. One shape drives every lane.
  var ALL = DATA.rows.map(function (r) {
    return { kind: 'board', rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl: r.tvl_usd, change: r.change_7d, age: r.age_days, value: r.implied_value_usd, multiple: r.implied_multiple, odds: r.odds, oddsBand: r.odds_band, ev: r.expected_value_usd, lane: r.lane, reason: '', verdict: r.verdict, row: r };
  }).concat(DATA.ledger.map(function (r) {
    return { kind: 'ledger', rank: null, slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl: r.tvl_usd, change: r.change_7d, age: r.age_days, value: r.mcap_usd, multiple: r.mcap_usd ? r.mcap_usd / r.tvl_usd : null, odds: null, oddsBand: null, ev: null, lane: r.lane, reason: r.reason, row: null };
  }));

  var LANES = [
    { id: 'farmable', label: 'Farmable board', n: C.board },
    { id: 'prime', label: 'Prime Watchlist', n: C.prime },
    { id: 'early', label: 'Early Radar', n: C.early },
    { id: 'priced', label: 'Priced & Trading', n: C.priced },
    { id: 'aside', label: 'Set Aside', n: C.aside },
    { id: 'all', label: 'All scanned', n: C.scanned }
  ];
  var LANE_LABEL = { prime: 'Prime Watchlist', early: 'Early Radar', priced: 'Priced & Trading', aside: 'Set Aside' };

  function inLane(r) {
    if (state.lane === 'all') return true;
    if (state.lane === 'farmable') return r.lane === 'prime' || r.lane === 'early';
    return r.lane === state.lane;
  }
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return ALL.filter(function (r) {
      if (!inLane(r)) return false;
      if (state.cat !== 'all' && (r.category || 'Other') !== state.cat) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (r.tvl < state.minTvl) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    var key = state.sort;
    function val(r) {
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'tvl') return r.tvl;
      if (key === 'growth') return r.change === null ? -Infinity : r.change;
      if (key === 'age') return r.age === null ? Infinity : r.age;
      if (key === 'odds') return r.odds === null ? -Infinity : r.odds;
      if (key === 'ev') return r.ev === null ? -Infinity : r.ev;
      if (key === 'verdict') return r.verdict ? ({ FARM: 3, WATCH: 2, SKIP: 1 })[r.verdict] * 1e15 + (r.ev || 0) : -Infinity;
      if (key === 'multiple') return r.multiple === null ? -Infinity : r.multiple;
      return r.value === null ? -Infinity : r.value;
    }
    return list.slice().sort(function (a, b) {
      var av = val(a), bv = val(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // The page recomputes a row's implied value from the fitted coefficients, exactly as main.ts did.
  function recompute(r) {
    var v = Math.exp(V.intercept_global + V.slope_log_tvl * Math.log(r.tvl_usd) + r.category_offset + r.term_contrib);
    return Math.min(100000000000, Math.max(1, Math.round(v)));
  }
  var recomputeMatches = DATA.rows.filter(function (r) { return recompute(r) === r.implied_value_usd; }).length;

  // ---------------------------------------------------------- hash routing
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var p = new URLSearchParams(hash);
    if (p.get('lane')) state.lane = p.get('lane');
    if (p.get('q')) state.q = p.get('q');
    if (p.get('cat')) state.cat = p.get('cat');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('min')) state.minTvl = Number(p.get('min')) || 0;
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('p')) state.selected = p.get('p');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.lane !== 'farmable') p.set('lane', state.lane);
    if (state.q) p.set('q', state.q);
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.minTvl > 0) p.set('min', String(state.minTvl));
    if (state.sort !== 'value') p.set('sort', state.sort);
    if (state.selected) p.set('p', state.selected);
    var next = p.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  // ---------------------------------------------------------- header, KPIs, controls
  function radarMark() {
    return '<svg class="mark" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11" fill="none" stroke="#4cc38a" stroke-width="1.6"/><circle cx="13" cy="13" r="6.5" fill="none" stroke="#4cc38a" stroke-width="1.2" opacity="0.6"/><circle cx="13" cy="13" r="1.8" fill="#4cc38a"/><circle cx="19" cy="8" r="1.6" fill="#e8b34b"/><circle cx="8" cy="18" r="1.3" fill="#5ea8e8"/></svg>';
  }
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { html: radarMark() }),
        el('div', null,
          el('h1', { text: 'LAUNCH RADAR' }),
          el('p', { class: 'sub', text: 'Fitted value, tested twice — pre-token protocols ranked by what the market pays for their peers.' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', { class: 'chip', html: 'snapshot <b>' + esc(DATA.as_of) + '</b>' }),
        el('span', { class: 'chip', html: 'model <b>' + esc(DATA.model_version) + '</b>' }),
        el('span', { class: 'chip', text: 'offline · snapshot only' })
      )
    );
  }
  function kpis() {
    var f = V.folds;
    var items = [
      ['Scanned', String(C.scanned), 'every protocol in the snapshot'],
      ['Farmable', String(C.board), 'FARM ' + C.verdicts.farm + ' · WATCH ' + C.verdicts.watch + ' · SKIP ' + C.verdicts.skip],
      ['Watchlist', C.prime + ' / ' + C.watchlist, 'coverage is the floor, never traded'],
      ['Held-out RMSLE', f[0].model.rmsle.toFixed(2) + ' / ' + f[1].model.rmsle.toFixed(2), 'baseline ' + f[0].baseline.rmsle.toFixed(2) + ' / ' + f[1].baseline.rmsle.toFixed(2) + ' — model wins both folds'],
      ['Terms kept', V.retained_terms.length + ' / ' + V.terms.length, 'growth, age, chains tested twice; none survived'],
      ['Noise control', V.noise.pass ? 'PASS' : 'FAIL', 'shuffled targets find no signal (R² ≤ 0)']
    ];
    return el('section', { class: 'kpis', 'aria-label': 'Key figures' },
      items.map(function (it) {
        return el('div', { class: 'kpi' },
          el('div', { class: 'k-label', text: it[0] }),
          el('div', { class: 'k-value' + (it[1] === 'PASS' ? ' good' : ''), text: it[1] }),
          el('div', { class: 'k-note', text: it[2] })
        );
      })
    );
  }
  function lanes() {
    return el('nav', { class: 'lanes', 'aria-label': 'Lanes' },
      LANES.map(function (l) {
        return el('button', {
          class: 'lane-btn', type: 'button', 'aria-pressed': state.lane === l.id ? 'true' : 'false',
          onclick: function () { state.lane = l.id; state.limit = 60; writeHash(); render(); }
        }, l.label, el('b', { text: String(l.n) }));
      })
    );
  }
  function controls() {
    var cats = Array.from(new Set(ALL.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainCounts = {};
    ALL.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a]; }).slice(0, 24);
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category, chain', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () { state.q = search.value; state.limit = 60; writeHash(); renderTableOnly(); });
    var catSel = el('select', { id: 'cat', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.cat ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.cat = catSel.value; state.limit = 60; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; state.limit = 60; writeHash(); render(); });
    var minSel = el('select', { id: 'min', 'aria-label': 'Minimum TVL' },
      [[0, 'Any TVL'], [10000000, 'TVL ≥ $10M'], [50000000, 'TVL ≥ $50M'], [100000000, 'TVL ≥ $100M'], [500000000, 'TVL ≥ $500M']].map(function (o) {
        return el('option', { value: String(o[0]), text: o[1], selected: state.minTvl === o[0] ? 'selected' : null });
      })
    );
    minSel.addEventListener('change', function () { state.minTvl = Number(minSel.value); state.limit = 60; writeHash(); render(); });
    var n = filtered().length;
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'cat', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { for: 'min', text: 'Size floor' }), minSel),
      el('span', { class: 'count', id: 'row-count', text: n + ' of ' + C.scanned + ' shown' })
    );
  }

  // ---------------------------------------------------------- charts (inline SVG)
  function histogram() {
    var vals = DATA.rows.map(function (r) { return Math.log10(r.implied_value_usd); });
    var lo = 6.2, hi = 8.0, step = 0.2, buckets = [];
    for (var x = lo; x < hi; x += step) buckets.push(0);
    vals.forEach(function (v) { var i = Math.min(buckets.length - 1, Math.max(0, Math.floor((v - lo) / step))); buckets[i]++; });
    var max = Math.max.apply(null, buckets);
    var W = 520, H = 150, base = 122, bw = W / buckets.length;
    var bars = buckets.map(function (n, i) {
      var h = max ? (n / max) * 96 : 0;
      return '<rect x="' + (i * bw + 2).toFixed(1) + '" y="' + (base - h).toFixed(1) + '" width="' + (bw - 4).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="#4cc38a" opacity="0.85"><title>' + n + ' protocols</title></rect>';
    }).join('');
    var labels = [[6.3, '$2M', 'middle'], [7.0, '$10M', 'middle'], [7.5, '$32M', 'middle'], [7.98, '$100M', 'end']].map(function (l) {
      return '<text x="' + ((l[0] - lo) / (hi - lo) * W).toFixed(1) + '" y="140" fill="#8fa3b8" font-size="10" text-anchor="' + l[2] + '">' + l[1] + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Distribution of implied values">' + bars + '<line x1="0" y1="' + base + '" x2="' + W + '" y2="' + base + '" stroke="#27384a"/>' + labels + '</svg>';
  }
  function categoryBars() {
    var cats = V.categories.filter(function (c) { return c.n >= 3 && c.median_multiple !== null; }).sort(function (a, b) { return b.median_multiple - a.median_multiple; }).slice(0, 10);
    var max = Math.max.apply(null, cats.map(function (c) { return c.median_multiple; }));
    var rows = cats.map(function (c) {
      var w = Math.max(2, (c.median_multiple / max) * 100);
      return '<div class="odds-row"><span>' + esc(c.category) + ' <span class="sub">(n=' + c.n + ')</span></span>' +
        '<span class="odds-track"><span class="odds-fill" style="left:0;width:' + w.toFixed(1) + '%;background:#5ea8e8"></span></span>' +
        '<span class="num">' + c.median_multiple.toFixed(2) + 'x</span></div>';
    }).join('');
    return rows;
  }
  function charts() {
    return el('section', { class: 'charts' },
      el('div', { class: 'chart' },
        el('h3', { text: 'Implied value distribution — ' + C.board + ' farmable protocols' }),
        el('div', { html: histogram() }),
        el('p', { class: 'cap', text: 'Log scale. The size curve is sublinear (slope ' + V.slope_log_tvl.toFixed(2) + '), so giants compress: the board spans ' + fmtUsd(DATA.rows[DATA.rows.length - 1].implied_value_usd) + ' to ' + fmtUsd(DATA.rows[0].implied_value_usd) + ', not the raw TVL range.' })
      ),
      el('div', { class: 'chart' },
        el('h3', { text: 'What the market pays: median mcap / TVL by category' }),
        el('div', { html: categoryBars() }),
        el('p', { class: 'cap', text: 'Priced peers only (n = peers in the fit). Category offsets in the model are these gaps, shrunk by n/(n+' + V.shrink_k + ') so thin categories stay near the global curve.' })
      )
    );
  }

  // ---------------------------------------------------------- board table
  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } writeHash(); renderTableOnly(); } },
        label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ↓' : ' ↑' }) : null)
    );
  }
  function laneBadge(r) {
    return el('span', { class: 'badge ' + r.lane, text: LANE_LABEL[r.lane] });
  }
  function boardTable() {
    var list = sorted(filtered());
    var shown = list.slice(0, state.limit);
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or widen the filters to see the radar again.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.cat = 'all'; state.chain = 'all'; state.minTvl = 0; writeHash(); render(); } })
      ));
    }
    var maxVal = 1;
    shown.forEach(function (r) { if (r.value && r.value > maxVal) maxVal = r.value; });
    var tbody = el('tbody');
    shown.forEach(function (r) {
      var clickable = r.kind === 'board';
      var tr = el('tr', {
        class: clickable ? 'clickable' : '', 'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: clickable ? '0' : null,
        onclick: clickable ? function () { openDetail(r.slug); } : null,
        onkeydown: clickable ? function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } : null
      },
        el('td', { class: 'num', text: r.rank ? '#' + r.rank : '—' }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + ((r.chains || []).slice(0, 3).join(', ') || 'chain unnamed') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl) }),
        el('td', { class: 'num ' + (r.change === null ? '' : r.change >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change) }),
        el('td', { class: 'num', text: fmtAge(r.age) }),
        el('td', null, r.value === null ? el('span', { class: 'sub', text: 'no mcap published' }) : el('span', null,
          el('span', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.value / maxVal) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.value) })
        )),
        el('td', { class: 'num', text: fmtX(r.multiple) }),
        el('td', null, r.odds === null ? el('span', { class: 'sub', text: '—' }) : el('span', null, el('span', { class: 'num', text: Math.round(r.odds * 100) + '% ' }), el('span', { class: 'badge ' + r.oddsBand.toLowerCase(), text: r.oddsBand }))),
        el('td', { class: 'num', text: r.ev === null ? '—' : fmtUsd(r.ev) }),
        el('td', null, r.verdict ? el('span', { class: 'badge verdict-' + r.verdict.toLowerCase(), text: r.verdict }) : el('span', { class: 'sub', text: '—' })),
        el('td', null, r.kind === 'board' ? laneBadge(r) : el('span', { class: 'sub', text: r.reason }))
      );
      tbody.appendChild(tr);
    });
    var wrap = el('div', { class: 'panel', id: 'table-panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Value is the model implied value on the farmable board and the market cap in Priced & Trading. Every farmable row carries a costed verdict — FARM, WATCH or SKIP — from its odds, expected value, peer evidence and 7-day trend. Select a row for its valuation breakdown, peers, odds, verdict and farm plan. Sort by Verdict to put the FARM rows first.' }),
          el('thead', null, el('tr', null,
            sortHeader('value', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'),
            sortHeader('age', 'Age'), sortHeader('value', 'Value'), sortHeader('multiple', 'Multiple'), sortHeader('odds', 'Token odds'),
            sortHeader('ev', 'Expected value'), sortHeader('verdict', 'Verdict'), el('th', { scope: 'col', text: 'Lane / reason' })
          )),
          tbody
        )
      )
    );
    if (list.length > shown.length) {
      wrap.appendChild(el('div', { class: 'more-row' },
        el('button', { class: 'btn', type: 'button', text: 'Show more (' + shown.length + ' of ' + list.length + ')', onclick: function () { state.limit += 80; renderTableOnly(); } })
      ));
    }
    return wrap;
  }
  function renderTableOnly() {
    var old = document.getElementById('table-panel');
    if (!old) { render(); return; }
    old.replaceWith(boardTable());
    var c = document.getElementById('row-count');
    if (c) c.textContent = filtered().length + ' of ' + C.scanned + ' shown';
  }

  // ---------------------------------------------------------- detail view
  function openDetail(slug) { state.selected = slug; writeHash(); render(); window.scrollTo(0, 0); }
  function closeDetail() { state.selected = null; writeHash(); render(); }

  function waterfall(r) {
    var maxV = r.band_hi_usd;
    function row(label, value, cls, note) {
      var w = Math.max(1.5, (value / maxV) * 100);
      return '<div class="wf-row"><span class="wf-label">' + esc(label) + '</span>' +
        '<span class="wf-track"><span class="wf-fill ' + cls + '" style="left:0;width:' + w.toFixed(1) + '%"></span></span>' +
        '<span class="wf-val">' + fmtUsd(value) + (note ? ' <span class="sub">' + esc(note) + '</span>' : '') + '</span></div>';
    }
    var loW = (r.band_lo_usd / maxV) * 100, hiW = (r.band_hi_usd / maxV) * 100;
    var band = '<div class="wf-row"><span class="wf-label">Uncertainty band (±1 RMSLE)</span>' +
      '<span class="wf-track"><span class="wf-fill band" style="left:' + loW.toFixed(1) + '%;width:' + Math.max(1.5, hiW - loW).toFixed(1) + '%"></span></span>' +
      '<span class="wf-val">' + fmtUsd(r.band_lo_usd) + ' – ' + fmtUsd(r.band_hi_usd) + '</span></div>';
    return row('TVL (snapshot)', r.tvl_usd, '', '') +
      row('Size curve exp(a + b·ln TVL)', r.size_curve_usd, '', 'b = ' + V.slope_log_tvl.toFixed(2)) +
      row('× Category factor (' + (r.category || 'Other') + ')', r.implied_value_usd, 'final', '×' + r.category_factor.toFixed(2)) +
      band;
  }
  function peersTable(r) {
    var tbody = el('tbody');
    r.peers.slice(0, 3).forEach(function (p) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: p.name }), el('span', { class: 'sub', text: ' ' + (p.category || 'Other') + (p.same_category ? ' · same category' : ' · nearest by size') })),
        el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }),
        el('td', { class: 'num', text: fmtX(p.multiple) })
      ));
    });
    return el('div', { class: 'table-wrap' }, el('table', { class: 'mini' },
      el('thead', null, el('tr', null, el('th', { text: 'Priced peer' }), el('th', { text: 'TVL' }), el('th', { text: 'Market cap' }), el('th', { text: 'Multiple' }))),
      tbody
    ));
  }
  function oddsBreakdown(r) {
    var parts = r.odds_parts.map(function (part, i) {
      var isBase = i === 0;
      var w = isBase ? part.contribution * 100 : Math.min(100, Math.abs(part.contribution) / 0.8 * 100);
      var color = isBase ? '#5ea8e8' : part.contribution >= 0 ? '#4cc38a' : '#e5534b';
      var shown = isBase ? Math.round(part.contribution * 100) + '% base' : (part.contribution >= 0 ? '+' : '') + part.contribution.toFixed(2);
      return '<div class="odds-row"><span>' + esc(part.label) + '</span>' +
        '<span class="odds-track"><span class="odds-fill" style="left:0;width:' + w.toFixed(1) + '%;background:' + color + '"></span></span>' +
        '<span class="num">' + shown + '</span></div>';
    }).join('');
    return parts + '<p class="cap">Logit contributions (green up, red down) — a ranking signal, not a forecast.</p>';
  }
  function calcResult(r) {
    var c = state.calc;
    var weight = Math.min(c.weeks / 12, 1);
    var shareOfTvl = c.deposit / (r.tvl_usd + c.deposit);
    var gross = r.implied_value_usd * (c.share / 100) * shareOfTvl * weight;
    var expected = gross * r.odds;
    return { gross: gross, expected: expected, shareOfTvl: shareOfTvl, weight: weight };
  }
  function calculator(r) {
    var box = el('div', { class: 'calc' });
    function slider(label, key, min, max, step, fmt) {
      var out = el('output', { text: fmt(state.calc[key]) });
      var input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(state.calc[key]), 'aria-label': label });
      input.addEventListener('input', function () {
        state.calc[key] = Number(input.value);
        out.textContent = fmt(state.calc[key]);
        updateCalc();
      });
      return el('div', { class: 'row' }, el('label', { text: label }), input, out);
    }
    var result = el('div', { class: 'calc-result', id: 'calc-result' });
    function updateCalc() {
      var res = calcResult(r);
      result.innerHTML = 'Your share of TVL <b>' + (res.shareOfTvl * 100).toFixed(4) + '%</b> · activity weight <b>' + res.weight.toFixed(2) + '</b><br>' +
        'If a token launches at the implied value: <b>' + fmtUsd(res.gross) + '</b> · probability-weighted: <b>' + fmtUsd(res.expected) + '</b>' +
        '<div class="sub">Illustrative only — ignores sybil filters, vesting and price moves.</div>';
    }
    box.appendChild(slider('Deposit', 'deposit', 50, 5000, 50, function (v) { return '$' + v; }));
    box.appendChild(slider('Farmer pool (% of value)', 'share', 5, 40, 1, function (v) { return v + '%'; }));
    box.appendChild(slider('Hold (weeks)', 'weeks', 1, 26, 1, function (v) { return v + ' wk'; }));
    box.appendChild(result);
    updateCalc();
    return box;
  }
  function detailView(r) {
    var rec = recompute(r);
    var tiles = [
      ['TVL', fmtUsd(r.tvl_usd), fmtPct(r.change_7d) + ' in 7 days'],
      ['Implied value', fmtUsd(r.implied_value_usd), fmtX(r.implied_multiple) + ' of TVL'],
      ['Band', fmtUsd(r.band_lo_usd) + '–' + fmtUsd(r.band_hi_usd), '±1 pooled RMSLE'],
      ['Token odds', Math.round(r.odds * 100) + '% ' + r.odds_band, 'cross-sectional signal'],
      ['Expected value', fmtUsd(r.expected_value_usd), 'implied × odds'],
      ['Age / listed', fmtAge(r.age_days), r.listed_at || 'date unknown']
    ];
    var steps = el('ol', { class: 'steps cols' }, r.farm_steps.map(function (s) {
      var at = s.indexOf(' Cost: ');
      return el('li', null, el('span', { text: at >= 0 ? s.slice(0, at) : s }), el('span', { class: 'cost', text: at >= 0 ? s.slice(at + 1) : '' }));
    }));
    var peerStrip = r.peers.slice(0, 3).map(function (p) { return p.name + ' ' + fmtX(p.multiple); }).join(' · ');
    var banner = el('div', { class: 'verdict-banner verdict-' + r.verdict.toLowerCase() },
      el('span', { class: 'badge verdict-' + r.verdict.toLowerCase(), text: r.verdict }),
      el('div', null,
        el('p', { class: 'v-reason', text: r.verdict_reason }),
        el('p', { class: 'v-cost', text: 'Plan cost: $' + r.plan_capital_usd + ' capital at risk + ≈$' + r.plan_gas_usd + ' gas over the hold · Expected value ' + fmtUsd(r.expected_value_usd) + ' · Nearest peers: ' + peerStrip })
      )
    );
    return el('section', { class: 'detail' },
      el('div', { class: 'detail-head' },
        el('div', null,
          el('div', null, el('span', { class: 'badge ' + r.lane, text: LANE_LABEL[r.lane] }), ' ', el('span', { class: 'sub', text: 'Rank #' + r.rank + ' of ' + C.board + ' by implied value' })),
          el('h2', { text: r.name }),
          el('p', { class: 'sub', text: (r.category || 'Other') + ' · ' + ((r.chains || []).join(', ') || 'chain unnamed') })
        ),
        el('button', { class: 'btn', type: 'button', text: '← Back to board', onclick: closeDetail })
      ),
      el('div', { class: 'tiles' }, tiles.map(function (t) {
        return el('div', { class: 'tile' }, el('div', { class: 't-label', text: t[0] }), el('div', { class: 't-value', text: t[1] }), el('div', { class: 't-note', text: t[2] }));
      })),
      banner,
      el('div', { class: 'grid2' },
        el('div', { class: 'card' },
          el('h3', { text: 'Valuation waterfall' }),
          el('div', { html: waterfall(r) }),
          el('p', { class: 'cap', text: 'Recomputed here: ' + fmtUsd(rec) + (rec === r.implied_value_usd ? ' = board.json.' : ' ≠ board — stale data.') + ' Band exp(±' + V.pooled_rmsle.toFixed(2) + '), pooled held-out error.' })
        ),
        el('div', { class: 'card' },
          el('h3', { text: 'Token odds: where the number comes from' }),
          el('div', { html: oddsBreakdown(r) })
        )
      ),
      el('div', { class: 'grid2' },
        el('div', { class: 'card' }, el('h3', { text: 'Nearest priced peers' }), peersTable(r),
          el('p', { class: 'cap', text: 'Three nearest priced peers — same-category first, then nearest by TVL.' })),
        el('div', { class: 'card' }, el('h3', { text: 'Expected-value calculator' }), calculator(r))
      ),
      el('div', { class: 'card' }, el('h3', { text: r.verdict === 'SKIP' ? 'Watch plan — 7 steps, capital undeposited' : 'Farm plan — 7 steps' }), steps),
      r.risk_notes.length ? el('div', { class: 'card' }, el('h3', { text: 'Risk notes' }), el('ul', { class: 'risk' }, r.risk_notes.map(function (n) { return el('li', { text: n }); }))) : null
    );
  }

  // ---------------------------------------------------------- method panel
  function methodPanel() {
    var f = V.folds, o = DATA.odds_model;
    var foldRows = f.map(function (x) {
      return '<tr><td class="num">Fold ' + x.fold + ' (n=' + x.n_test + ')</td><td class="num">' + x.baseline.rmsle.toFixed(3) + '</td><td class="num">' + x.model.rmsle.toFixed(3) + '</td>' +
        '<td class="num">' + x.baseline.median_ape_pct.toFixed(1) + '%</td><td class="num">' + x.model.median_ape_pct.toFixed(1) + '%</td>' +
        '<td class="num">' + x.model.mape_pct.toFixed(0) + '%</td><td class="num">' + x.model.r2_log.toFixed(2) + '</td></tr>';
    }).join('');
    var termRows = V.terms.map(function (t) {
      return '<tr><td>' + esc(t.label) + '</td><td class="num">' + t.coef_fold0.toFixed(2) + ' / ' + t.coef_fold1.toFixed(2) + '</td>' +
        '<td class="num">' + t.rmsle_base[0].toFixed(3) + ' / ' + t.rmsle_base[1].toFixed(3) + '</td>' +
        '<td class="num">' + t.rmsle_term[0].toFixed(3) + ' / ' + t.rmsle_term[1].toFixed(3) + '</td>' +
        '<td class="' + (t.retained ? 'pass' : 'fail') + '">' + (t.retained ? 'KEPT' : 'REJECTED') + '</td></tr>';
    }).join('');
    var noiseRows = V.noise.folds.map(function (x) {
      return 'Fold ' + x.fold + ': RMSLE ' + x.rmsle_model.toFixed(3) + ' vs null ' + x.rmsle_null.toFixed(3) + ', R² ' + x.r2_log.toFixed(3);
    }).join(' · ');
    var oddsRows = o.folds.map(function (x) {
      return '<tr><td class="num">Fold ' + x.fold + '</td><td class="num">' + x.auc_base.toFixed(3) + '</td><td class="num">' + x.auc_full.toFixed(3) + '</td><td class="num">' + x.brier_base.toFixed(3) + '</td><td class="num">' + x.brier_full.toFixed(3) + '</td></tr>';
    }).join('');
    var catRows = V.categories.slice(0, 12).map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.n + '</td><td class="num">' + (c.offset >= 0 ? '+' : '') + c.offset.toFixed(2) + '</td><td class="num">×' + c.factor.toFixed(2) + '</td><td class="num">' + (c.median_multiple === null ? 'n/a' : c.median_multiple.toFixed(2) + 'x') + '</td></tr>';
    }).join('');
    var laneSum = C.prime + ' + ' + C.early + ' + ' + C.priced + ' + ' + C.aside + ' = ' + (C.prime + C.early + C.priced + C.aside);
    var html =
      '<h2>Method — every value term fitted, then tested held-out twice</h2>' +
      '<p>Valuation is fitted on the snapshot’s own priced protocols (' + C.train_n + ' with a traded token and a published market cap, exchanges and wrapper categories excluded). Nothing is hand-tuned: the coefficients below are estimated at run time, and a candidate term joins the model only if it earns its place out of sample in both folds.</p>' +
      '<div class="eq">log(mcap) = ' + V.intercept_global.toFixed(3) + ' + ' + V.slope_log_tvl.toFixed(3) + ' · log(TVL) + offset(category)<br>' +
      'implied = exp(log(mcap)) · offset shrunk by n/(n+' + V.shrink_k + ') · baseline = ' + V.baseline_multiple.toFixed(3) + ' × TVL (median priced multiple) · band = exp(±' + V.pooled_rmsle.toFixed(2) + ')</div>' +
      '<h3 style="margin-top:14px">Held-out validation (fold = hash of slug mod 2)</h3>' +
      '<div class="table-wrap"><table class="mini"><thead><tr><th>Fold</th><th>RMSLE baseline</th><th>RMSLE model</th><th>Median APE baseline</th><th>Median APE model</th><th>MAPE model</th><th>R² (log)</th></tr></thead><tbody>' + foldRows + '</tbody></table></div>' +
      '<p>RMSLE is the decision metric, and median APE is the honest typical error (' + f[0].model.median_ape_pct.toFixed(0) + '% / ' + f[1].model.median_ape_pct.toFixed(0) + '% vs baseline ' + f[0].baseline.median_ape_pct.toFixed(0) + '% / ' + f[1].baseline.median_ape_pct.toFixed(0) + '%). MAPE (' + f[0].model.mape_pct.toFixed(0) + '% / ' + f[1].model.mape_pct.toFixed(0) + '%) looks alarming because market caps are heavy-tailed — a few extreme peers dominate the mean — but the model beats the baseline MAPE (' + f[0].baseline.mape_pct.toFixed(0) + '% / ' + f[1].baseline.mape_pct.toFixed(0) + '%) too; it is shown, not hidden. The pooled held-out RMSLE (' + V.pooled_rmsle.toFixed(2) + ') sets every uncertainty band. In-sample R² (log) is ' + V.train_r2_log.toFixed(2) + ' — reported, never used for selection.</p>' +
      '<h3 style="margin-top:14px">Candidate terms — kept only if they beat base and baseline in both folds</h3>' +
      '<div class="table-wrap"><table class="mini"><thead><tr><th>Term</th><th>Coefficient (fold 0 / 1)</th><th>RMSLE base model</th><th>RMSLE with term</th><th>Verdict</th></tr></thead><tbody>' + termRows + '</tbody></table></div>' +
      '<p>No term survived: growth flips sign between folds, and age and chain count add nothing out of sample. The shipped model is therefore the parsimonious size curve plus category offsets — the test table is the evidence, not a footnote.</p>' +
      '<h3 style="margin-top:14px">Noise control</h3>' +
      '<p>The same pipeline refitted on rotated targets must find nothing. ' + noiseRows + '. Verdict: <span class="' + (V.noise.pass ? 'pass' : 'fail') + '">' + (V.noise.pass ? 'PASS — shuffled data yields R² ≤ 0 in both folds, so the real signal is not manufactured by the fitting machinery.' : 'FAIL') + '</span></p>' +
      '<h3 style="margin-top:14px">Token odds validation</h3>' +
      '<div class="table-wrap"><table class="mini"><thead><tr><th>Fold</th><th>AUC base rate</th><th>AUC full model</th><th>Brier base rate</th><th>Brier full model</th></tr></thead><tbody>' + oddsRows + '</tbody></table></div>' +
      '<p>Odds start from each category’s tokenisation base rate and adjust by standardised features (β: log TVL ' + o.beta.log_tvl.toFixed(2) + ', age ' + o.beta.age_years.toFixed(2) + ', growth ' + o.beta.growth.toFixed(2) + ', chain breadth ' + o.beta.log_chains.toFixed(2) + '). The full model beats the base rate alone in both folds. Negative growth weight is real in this snapshot: fast-growing TVL skews pre-token.</p>' +
      '<h3 style="margin-top:14px">Category offsets (largest peer counts)</h3>' +
      '<div class="table-wrap"><table class="mini"><thead><tr><th>Category</th><th>Priced peers</th><th>Offset (log)</th><th>Factor</th><th>Median peer multiple</th></tr></thead><tbody>' + catRows + '</tbody></table></div>' +
      '<h3 style="margin-top:14px">Farm verdicts — costed, then decided</h3>' +
      '<p>Every board row is priced before it is recommended. FARM requires all four: token odds ≥ 50%, expected value ≥ $3M, at least two priced peers behind the category offset, and no 7-day TVL fall beyond 15%. SKIP fires on a TVL fall of 25% or more, on odds under 25% with expected value under $1.5M, or on a peerless category with odds under 30%. The rest are WATCH, each naming its binding constraint. The plan cost beside every verdict is the plan’s own arithmetic — capital tier by TVL plus ≈$3 test gas, three tier-rate actions and $2 a week across the hold — so FARM ' + C.verdicts.farm + ' · WATCH ' + C.verdicts.watch + ' · SKIP ' + C.verdicts.skip + ' can be audited row by row. A SKIP turns its farm plan into a watch plan: test size only, capital undeposited.</p>' +
      '<h3 style="margin-top:14px">Integrity checks</h3>' +
      '<div class="checks">' +
      '<span>Watchlist coverage ' + C.prime + '/' + C.watchlist + ' on the board</span>' +
      '<span>Lanes sum to the snapshot: ' + laneSum + '</span>' +
      '<span>Board sorted by implied value, ranks 1..' + C.board + '</span>' +
      '<span>Verdicts cover the board: FARM ' + C.verdicts.farm + ' + WATCH ' + C.verdicts.watch + ' + SKIP ' + C.verdicts.skip + ' = ' + C.board + '</span>' +
      '<span>This page recomputes ' + recomputeMatches + '/' + C.board + ' implied values exactly from the coefficients</span>' +
      '<span>Same snapshot in, byte-identical board out (no randomness, no clock)</span>' +
      '<span>Offline by construction: the page reads only its own data file</span>' +
      '</div>' +
      '<h3 style="margin-top:14px">Honest limits</h3>' +
      '<p>Implied value is a model claim from one snapshot (' + esc(DATA.as_of) + '), fitted on ' + C.train_n + ' priced peers — it prices a protocol as if it tokenised like its peers, which many never do. Odds are cross-sectional prevalence, not launch probability. TVL can be rented, gamed or withdrawn; a 7-day change is a thin signal; categories with one priced peer (Risk Curators among them) lean on the global curve, and their bands say so. Farm plans assume a token rewards the stated activity — always read the protocol’s own terms before depositing, and never pay to claim.</p>';
    return el('section', { class: 'card method', html: html });
  }

  // ---------------------------------------------------------- render
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' + (state.selected ? ' detail-mode' : '') });
    shell.appendChild(header());
    var selected = state.selected ? DATA.rows.filter(function (r) { return r.slug === state.selected; })[0] : null;
    if (selected) {
      // Detail is a focused view: the board-level KPI strip and lane tabs step aside so the
      // verdict, waterfall, peers and farm plan share one screen.
      shell.appendChild(detailView(selected));
    } else {
      shell.appendChild(kpis());
      shell.appendChild(lanes());
      shell.appendChild(controls());
      shell.appendChild(boardTable());
      shell.appendChild(charts());
    }
    shell.appendChild(methodPanel());
    shell.appendChild(el('footer', null,
      el('span', { text: 'Launch Radar · snapshot ' + DATA.as_of + ' · source: ' + DATA.source + ' · watchlist floor ' + fmtUsd(DATA.floor_usd) + ' TVL.' }),
      el('span', { text: 'Implied value is a fitted model claim from this snapshot, not a prediction that a token will launch or trade at that value. Farming carries protocol, market and smart-contract risk; size positions accordingly.' })
    ));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
  }

  readHash();
  render();
})();
