// Token Launch Radar, radar-2 dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own numbers and the protocol's farm
// plan, the live-token view, the method, and a model sandbox that re-ranks the
// board with the same formula. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var rows = DATA.rows || [];
  var live = DATA.live || [];
  var model = DATA.model || {};
  var state = { q: '', category: 'all', chain: 'all', watchlist: false, sort: 'implied', selected: null, tab: 'board' };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'n/a';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(id) { return document.getElementById(id); }

  // ---- header stats -------------------------------------------------------
  var stats = $('stats');
  function stat(label, value) {
    return '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';
  }
  stats.innerHTML =
    stat('Snapshot', DATA.as_of) +
    stat('Board', DATA.board_size) +
    stat('Watchlist', DATA.watchlist_size) +
    stat('Early rows', DATA.early_size) +
    stat('Live tokens', DATA.live_size) +
    stat('Top implied', fmtUsd(rows.length ? rows[0].implied_value_usd : 0));

  // ---- tabs ----------------------------------------------------------------
  var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.tabs button'));
  function showTab(name) {
    state.tab = name;
    tabButtons.forEach(function (b) {
      var on = b.getAttribute('data-tab') === name;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      var panel = $('tab-' + b.getAttribute('data-tab'));
      if (panel) panel.hidden = !on;
    });
  }
  tabButtons.forEach(function (b) {
    b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
  });

  // ---- filter controls -----------------------------------------------------
  function uniq(values) {
    var seen = {};
    var out = [];
    values.forEach(function (v) {
      if (v === null || v === undefined || v === '') return;
      if (!seen[v]) { seen[v] = true; out.push(v); }
    });
    return out.sort();
  }
  uniq(rows.map(function (r) { return r.category; })).forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    $('category').appendChild(o);
  });
  uniq(rows.reduce(function (a, r) { return a.concat(r.chains || []); }, [])).forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    $('chain').appendChild(o);
  });

  // ---- farm plan (same rules as lib/model.ts, generated in the page) -------
  function capitalFor(r) {
    if (r.tvl_usd >= 5000000000) return 250;
    if (r.tvl_usd >= 1000000000) return 150;
    if (r.tvl_usd >= 100000000) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(r, capital, chain) {
    var c = (r.category || '').toLowerCase();
    var name = r.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' as collateral and keep the loan healthy.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position in range.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-yield vault on " + chain + ' and let it compound.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('canonical bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds inside its app.';
    if (c.indexOf('restak') >= 0 || c.indexOf('liquid staking') >= 0 || c.indexOf('staking') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and take one market position on ' + name + ' on an outcome you researched.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + " and keep the shares until the vault's term ends.";
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' curated vault on ' + chain + " and track its curator's allocation.";
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyActionFor(r) {
    var c = (r.category || '').toLowerCase();
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return 'a swap, a deposit or a claim of rewards';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0) return 'a deposit, a borrow or a repayment';
    if (c.indexOf('bridge') >= 0) return 'a bridge transfer or a swap on the destination chain';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'a trade, a funding payment or a position rebalance';
    if (c.indexOf('prediction') >= 0) return 'a market position or a settlement check';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'a restake, a delegation change or a rewards claim';
    return 'a deposit, a borrow, a swap or a vote';
  }
  function farmSteps(r) {
    var chain = (r.chains && r.chains.length) ? r.chains[0] : 'its main chain';
    var capital = capitalFor(r);
    var hold = holdDaysFor(r.age_days);
    var gas = capital >= 150 ? 8 : 4;
    var steps = [
      { text: 'Set up a fresh wallet that holds only the funds you plan to farm, and store its seed phrase offline on paper.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(r, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: 'Repeat one qualifying action every week, such as ' + weeklyActionFor(r) + ', so the activity spans more than one points snapshot.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Open the protocol's own points or rewards page from its official site and check what your wallet has earned so far.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: "Before you claim anything, confirm the contract address on the protocol's own docs and never sign a blind approval.", cost: 'nothing to check', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ];
    return steps.map(function (s) {
      var t = s.text + ' Cost: ' + s.cost + '. Time: ' + s.time + '.';
      if (t.length > 600) t = t.slice(0, 596) + '...';
      return t;
    });
  }

  // ---- board ---------------------------------------------------------------
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var by = {
      implied: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd || a.rank - b.rank; },
      growth: function (a, b) { return (b.change_7d === null ? -Infinity : b.change_7d) - (a.change_7d === null ? -Infinity : a.change_7d) || a.rank - b.rank; },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days) || a.rank - b.rank; },
      name: function (a, b) { return a.name.localeCompare(b.name); }
    }[state.sort] || function (a, b) { return a.rank - b.rank; };
    return list.sort(by);
  }
  function renderBoard() {
    var list = filtered();
    var body = $('board-body');
    body.innerHTML = list.map(function (r) {
      var growth = r.change_7d === null ? 'n/a' : '<span class="' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(r.change_7d) + '</span>';
      var chains = (r.chains || []).slice(0, 3).join(', ') + ((r.chains || []).length > 3 ? ' +' + (r.chains.length - 3) : '');
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="selected"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') + '<br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || 'n/a') + '</td>' +
        '<td>' + esc(chains) + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + growth + '</td>' +
        '<td class="num"><strong>' + fmtUsd(r.implied_value_usd) + '</strong></td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td></tr>';
    }).join('');
    $('count').textContent = list.length + ' of ' + rows.length + ' protocols';
    Array.prototype.slice.call(body.querySelectorAll('tr')).forEach(function (tr) {
      tr.addEventListener('click', function () { select(tr.getAttribute('data-slug')); });
    });
  }
  function select(slug) {
    state.selected = slug;
    renderBoard();
    renderDetail();
    var wrap = document.querySelector('.board-wrap');
    if (wrap) wrap.classList.add('has-detail');
    if (slug) {
      try { history.replaceState(null, '', '#detail=' + encodeURIComponent(slug)); } catch (e) {}
    }
  }
  function renderDetail() {
    var panel = $('detail');
    var r = null;
    rows.forEach(function (x) { if (x.slug === state.selected) r = x; });
    if (!r) { panel.hidden = true; panel.innerHTML = ''; return; }
    var base = r.tvl_usd * (model.base_multiple || 0.35);
    var growthPct = r.change_7d === null ? 0 : Math.min(150, Math.max(-50, r.change_7d));
    var steps = farmSteps(r).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    panel.hidden = false;
    panel.innerHTML =
      '<button type="button" class="close" id="detail-close" aria-label="Close detail">Close</button>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="meta">Rank ' + r.rank + ' &middot; ' + esc(r.slug) + ' &middot; ' + esc(r.category || 'n/a') + ' &middot; ' + esc((r.chains || []).join(', ')) + (r.watchlist ? ' &middot; watchlist' : '') + '</p>' +
      '<h3>Model breakdown</h3>' +
      '<dl class="breakdown">' +
      '<dt>TVL &times; ' + (model.base_multiple || 0.35) + ' (base)</dt><dd>' + fmtFull(base) + '</dd>' +
      '<dt>Growth &times;' + r.growth_multiplier.toFixed(2) + ' (' + fmtPct(growthPct) + ' in 7d)</dt><dd>' + r.growth_multiplier.toFixed(2) + '</dd>' +
      '<dt>Maturity &times;' + r.maturity_multiplier.toFixed(2) + ' (' + fmtAge(r.age_days) + ' with no token)</dt><dd>' + r.maturity_multiplier.toFixed(2) + '</dd>' +
      '<dt>Breadth &times;' + r.breadth_multiplier.toFixed(2) + ' (' + (r.chains || []).length + ' chains)</dt><dd>' + r.breadth_multiplier.toFixed(2) + '</dd>' +
      '<div class="total"><dt>Implied value</dt><dd>' + fmtFull(r.implied_value_usd) + '</dd></div>' +
      '</dl>' +
      '<h3>Farm plan — 7 steps</h3>' +
      '<ol>' + steps + '</ol>' +
      '<p class="note">Implied value is a model reading of one sealed snapshot, not a price and not a promise. Never pay to claim.</p>';
    $('detail-close').addEventListener('click', function () {
      state.selected = null;
      renderBoard();
      renderDetail();
      var wrap = document.querySelector('.board-wrap');
      if (wrap) wrap.classList.remove('has-detail');
      try { history.replaceState(null, '', ' '); } catch (e) {}
    });
  }

  // ---- live view -----------------------------------------------------------
  $('live-body').innerHTML = live.map(function (p) {
    var growth = p.change_7d === null ? 'n/a' : '<span class="' + (p.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(p.change_7d) + '</span>';
    return '<tr><td><span class="name">' + esc(p.name) + '</span><br><span class="slug">' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category || 'n/a') + '</td>' +
      '<td>' + esc((p.chains || []).slice(0, 3).join(', ')) + '</td>' +
      '<td class="num">' + fmtUsd(p.tvl_usd) + '</td>' +
      '<td class="num"><strong>' + fmtUsd(p.mcap_usd) + '</strong></td>' +
      '<td class="num">' + growth + '</td></tr>';
  }).join('');

  // ---- sandbox -------------------------------------------------------------
  function recompute() {
    var base = parseFloat($('sb-base').value) || 0.35;
    var gw = parseFloat($('sb-growth').value) || 0;
    var floor = parseFloat($('sb-floor').value);
    if (!isFinite(floor)) floor = 0.55;
    var breadth = parseFloat($('sb-breadth').value) || 0;
    var range = 1 - floor;
    var scored = rows.map(function (r) {
      var g = r.change_7d === null ? 0 : Math.min(150, Math.max(-50, r.change_7d));
      var growthMult = 1 + (g / 100) * gw;
      var age = r.age_days === null || r.age_days === undefined ? 365 : r.age_days;
      var maturity = floor + (Math.min(Math.max(age, 0), 1460) / 1460) * range;
      var breadthMult = 1 + Math.min((r.chains || []).length, 12) * breadth;
      var implied = Math.max(1, Math.round(r.tvl_usd * base * growthMult * maturity * breadthMult));
      return { slug: r.slug, name: r.name, rank: r.rank, implied: implied };
    });
    scored.sort(function (a, b) { return b.implied - a.implied || (a.slug < b.slug ? -1 : 1); });
    var moved = scored.filter(function (s, i) { return s.rank !== i + 1; }).length;
    $('sandbox-count').textContent = 'Re-ranked with base ' + base + ', growth weight ' + gw + ', maturity floor ' + floor + ', breadth ' + breadth + ' — ' + moved + ' of ' + scored.length + ' rows changed rank.';
    $('sandbox-top').innerHTML = scored.slice(0, 10).map(function (s, i) {
      var shift = s.rank - (i + 1);
      var note = shift === 0 ? '' : ' <span class="moved">(' + (shift > 0 ? 'up ' + shift : 'down ' + (-shift)) + ')</span>';
      return '<li><strong>' + esc(s.name) + '</strong> — ' + fmtFull(s.implied) + note + '</li>';
    }).join('');
  }
  $('sandbox-form').addEventListener('submit', function (e) { e.preventDefault(); recompute(); });
  $('sb-reset').addEventListener('click', function () {
    $('sb-base').value = '0.35'; $('sb-growth').value = '0.75'; $('sb-floor').value = '0.55'; $('sb-breadth').value = '0.015';
    recompute();
  });
  recompute();

  // ---- controls ------------------------------------------------------------
  $('q').addEventListener('input', function () { state.q = this.value; renderBoard(); });
  $('category').addEventListener('change', function () { state.category = this.value; renderBoard(); });
  $('chain').addEventListener('change', function () { state.chain = this.value; renderBoard(); });
  $('watchlist-only').addEventListener('change', function () { state.watchlist = this.checked; renderBoard(); });
  $('sort').addEventListener('change', function () { state.sort = this.value; renderBoard(); });

  // ---- deep links: #detail=<slug> and #cat=<category> ----------------------
  var hash = (location.hash || '').replace(/^#/, '');
  var params = {};
  hash.split('&').forEach(function (part) {
    var kv = part.split('=');
    if (kv.length === 2) params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1]);
  });
  if (params.cat) {
    var catSel = $('category');
    var found = false;
    Array.prototype.slice.call(catSel.options).forEach(function (o) { if (o.value === params.cat) found = true; });
    if (found) { state.category = params.cat; catSel.value = params.cat; }
  }
  renderBoard();
  if (params.detail) select(params.detail);
})();
