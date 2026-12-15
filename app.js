(function () {
  'use strict';

  const DIMS = ['GST', 'Journey', 'Licence', 'Activity'];
  const CHANNELS = ['Inside Sales', 'Inside Sales - CA', 'Channel Partner'];
  const SORT_ORDER = {
    GST: ['Yes', 'No'],
    Journey: ['1st Time', '2nd Time', '3rd or More'],
    Licence: ['Subscription', 'Perpetual'],
    Activity: ['Daily', 'Weekly', 'Monthly', 'Never Active']
  };
  const REQUIRED = ['GST', 'Journey', 'Licence', 'Activity', 'Expiry month', 'Channel', 'Dues', 'Not renewed'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const fmtInt = new Intl.NumberFormat('en-IN');
  const fmtPct0 = (v) => `${Math.round(v * 100)}%`;
  const fmtPct2 = (v) => `${(v * 100).toFixed(2)}%`;
  const fmtMonth = (m) => { const [y, mo] = String(m).split('-'); return MONTHS[Number(mo) - 1] ? `${MONTHS[Number(mo) - 1]} ${y}` : m; };
  const $ = (id) => document.getElementById(id);

  // ---------- state (kept in the URL so a link reopens the same view) ----------
  const defaults = () => ({order: DIMS.slice(), channel: CHANNELS.slice(), from: '', to: ''});
  let state = defaults();
  let feed = [];
  let focusDim = null;

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const s = defaults();
    if (p.has('order')) s.order = p.get('order').split(',').filter((d) => DIMS.includes(d));
    if (p.has('channel')) s.channel = p.get('channel').split(',').filter((c) => CHANNELS.includes(c));
    if (p.has('from')) s.from = p.get('from');
    if (p.has('to')) s.to = p.get('to');
    return s;
  }
  function writeHash() {
    const d = defaults();
    const p = new URLSearchParams();
    if (state.order.join() !== d.order.join()) p.set('order', state.order.join(','));
    if (state.channel.join() !== d.channel.join()) p.set('channel', state.channel.join(','));
    if (state.from) p.set('from', state.from);
    if (state.to) p.set('to', state.to);
    const h = p.toString();
    history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
  }
  function setState(patch) {
    state = Object.assign({}, state, patch);
    writeHash();
    render();
  }

  // ---------- data ----------
  function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => x !== ''));
  }

  function toRows(text) {
    const [head, ...rest] = parseCSV(text);
    if (!head) throw new Error('The data file is empty.');
    const cols = head.map((h) => h.trim());
    const missing = REQUIRED.filter((c) => !cols.includes(c));
    if (missing.length) throw new Error(`The data is missing these columns: ${missing.join(', ')}`);
    return rest.map((r) => {
      const o = {};
      cols.forEach((c, i) => { o[c] = r[i] == null ? '' : r[i].trim(); });
      o.Dues = Number(String(o.Dues).replace(/,/g, '')) || 0;
      o['Not renewed'] = Number(String(o['Not renewed']).replace(/,/g, '')) || 0;
      return o;
    });
  }

  async function load() {
    const cfg = window.NR_CONFIG || {};
    const get = async (url) => {
      const res = await fetch(url, {cache: 'no-store'});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return toRows(await res.text());
    };
    if (cfg.LIVE_CSV_URL) {
      try {
        feed = await get(cfg.LIVE_CSV_URL);
        $('source').textContent = 'Live from the Dashboard Feed tab of the renewals sheet.';
        return;
      } catch (e) {
        $('source').textContent = `The live sheet didn’t load (${e.message}), so this shows the snapshot from ${cfg.SNAPSHOT_DATE || 'the last export'}.`;
      }
    }
    feed = await get(cfg.SNAPSHOT_CSV_URL || 'data/feed.csv');
    if (!cfg.LIVE_CSV_URL) $('source').textContent = `Snapshot of the renewals sheet taken ${cfg.SNAPSHOT_DATE || 'at the last export'}.`;
  }

  // ---------- pivot with subtotals ----------
  function pivot() {
    const dims = state.order;
    const {from, to, channel} = state;
    const inRange = feed.filter((r) => (!from || r['Expiry month'] >= from) && (!to || r['Expiry month'] <= to) && channel.includes(r.Channel));
    const pos = (d, v) => { const i = SORT_ORDER[d].indexOf(v); return i < 0 ? 99 : i; };
    const sum = (rows) => ({Dues: rows.reduce((s, r) => s + r.Dues, 0), 'Not renewed': rows.reduce((s, r) => s + r['Not renewed'], 0)});
    const out = [];
    const build = (rows, level, vals) => {
      const d = dims[level];
      const values = [...new Set(rows.map((r) => r[d]))].sort((a, b) => pos(d, a) - pos(d, b) || String(a).localeCompare(String(b)));
      for (const v of values) {
        const sub = rows.filter((r) => r[d] === v);
        const here = [...vals, v];
        const last = level === dims.length - 1;
        const row = Object.assign({Type: last ? 'Detail' : 'Subtotal', Level: level + 1}, sum(sub));
        dims.slice(0, level + 1).forEach((x, i) => { row[x] = here[i]; });
        if (!last) build(sub, level + 1, here);
        out.push(row);
      }
    };
    if (dims.length) build(inRange, 0, []);
    const t = sum(inRange);
    const details = out.filter((r) => r.Type === 'Detail');
    details.map((g, i) => [g['Not renewed'], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
      .forEach(([, i], r) => { details[i].Rank = r + 1; });
    for (const g of out) {
      g['Renewal %'] = g.Dues ? 1 - g['Not renewed'] / g.Dues : 0;
      g['% of all not renewed'] = t['Not renewed'] ? g['Not renewed'] / t['Not renewed'] : 0;
    }
    const total = {Type: 'Total', Level: 0, Dues: t.Dues, 'Not renewed': t['Not renewed'],
      'Renewal %': t.Dues ? 1 - t['Not renewed'] / t.Dues : 0, '% of all not renewed': t['Not renewed'] ? 1 : 0};
    return {rows: out, total};
  }

  // ---------- drawing ----------
  const shade = (v, s) => {
    if (v <= s.med) { const a = s.med > s.min ? (s.med - v) / (s.med - s.min) : 0; return `rgba(var(--green), ${(a * 0.6).toFixed(3)})`; }
    const a = s.max > s.med ? (v - s.med) / (s.max - s.med) : 0;
    return `rgba(var(--red), ${(a * 0.6).toFixed(3)})`;
  };
  const median = (a) => { const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

  function drawTable({rows, total}) {
    const table = $('pivot');
    table.replaceChildren();
    const dims = state.order;
    const metrics = [
      ['Dues', (v) => fmtInt.format(v)],
      ['Not renewed', (v) => fmtInt.format(v)],
      ['Renewal %', fmtPct0],
      ['% of all not renewed', fmtPct2],
      ['Rank', (v) => (v == null ? '' : String(v))]
    ];
    const head = table.createTHead().insertRow();
    for (const d of dims) { const th = document.createElement('th'); th.textContent = d; head.append(th); }
    for (const [m] of metrics) { const th = document.createElement('th'); th.textContent = m === 'Rank' ? 'Rank (1 = largest)' : m; head.append(th); }

    const vals = rows.filter((r) => r.Type === 'Detail').map((r) => r['Not renewed']).sort((a, b) => a - b);
    const stats = vals.length ? {min: vals[0], max: vals[vals.length - 1], med: median(vals)} : null;
    const prefix = (row, k) => (row.Level < k + 1 ? null : dims.slice(0, k + 1).map((x) => row[x]).join('\u0000'));
    const tb = table.createTBody();
    rows.forEach((r, i) => {
      const tr = tb.insertRow();
      const isSub = r.Type === 'Subtotal';
      if (isSub) tr.className = 'nr-sub';
      for (let k = 0; k < dims.length; k++) {
        if (isSub) {
          if (k < r.Level - 1) continue;
          const td = tr.insertCell();
          td.className = 'nr-dim nr-sublabel';
          td.colSpan = dims.length - k;
          td.textContent = `${r[dims[k]]} subtotal`;
          break;
        }
        const mine = prefix(r, k);
        if (i > 0 && prefix(rows[i - 1], k) === mine) continue;
        let span = 1;
        while (i + span < rows.length) {
          const n = rows[i + span];
          if (prefix(n, k) !== mine || (n.Type === 'Subtotal' && n.Level === k + 1)) break;
          span++;
        }
        const td = tr.insertCell();
        td.className = k === dims.length - 1 ? 'nr-dim-last' : 'nr-dim';
        td.rowSpan = span;
        td.textContent = r[dims[k]];
      }
      for (const [m, f] of metrics) {
        const td = tr.insertCell();
        td.textContent = f(r[m]);
        if (m === 'Not renewed' && stats && !isSub) td.style.backgroundColor = shade(r[m], stats);
      }
    });
    const tr = tb.insertRow();
    tr.className = 'nr-total';
    if (dims.length) { const td = tr.insertCell(); td.colSpan = dims.length; td.className = 'nr-dim'; td.textContent = 'Total'; }
    for (const [m, f] of metrics) { const td = tr.insertCell(); td.textContent = m === 'Rank' ? '' : f(total[m]); }
  }

  function drawLede({rows, total}) {
    const lede = $('lede');
    const b = (t) => { const e = document.createElement('b'); e.textContent = t; return e; };
    const parts = ['Of ', b(fmtInt.format(total.Dues)), ' subscriptions due in the chosen months and channels, ',
      b(fmtInt.format(total['Not renewed'])), ' are not renewed, a renewal rate of ', b(fmtPct0(total['Renewal %'])), '.'];
    const top = rows.find((r) => r.Rank === 1);
    if (top && state.order.length) parts.push(' The largest not-renewed group is ', b(state.order.map((d) => top[d]).join(', ')), ', with ', b(fmtInt.format(top['Not renewed'])), '.');
    lede.replaceChildren(...parts);
  }

  function drawZones() {
    const used = state.order;
    const unused = DIMS.filter((d) => !used.includes(d));
    [[$('zone-used'), used, true], [$('zone-unused'), unused, false]].forEach(([el, dims, isUsed]) => {
      el.replaceChildren();
      if (!dims.length) {
        const s = document.createElement('span');
        s.className = 'nr-empty';
        s.textContent = isUsed ? 'Drop fields here to group the table' : 'Drop a field here to leave it out';
        el.append(s);
      }
      dims.forEach((d, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nr-chip';
        btn.dataset.dim = d;
        btn.setAttribute('aria-label', isUsed ? `${d}, grouping level ${i + 1}. Arrow keys reorder, Enter removes.` : `${d}, not in report. Enter adds it.`);
        const g = document.createElement('span'); g.className = 'nr-grip'; g.textContent = '⋮⋮';
        btn.append(g);
        if (isUsed) { const n = document.createElement('span'); n.className = 'nr-step'; n.textContent = String(i + 1); btn.append(n); }
        const t = document.createElement('span'); t.textContent = d; btn.append(t);
        btn.addEventListener('pointerdown', (ev) => startDrag(ev, btn));
        btn.addEventListener('keydown', (ev) => keyMove(ev, d));
        el.append(btn);
        if (focusDim === d) { focusDim = null; requestAnimationFrame(() => btn.focus()); }
      });
    });
  }

  function drawControls() {
    const months = [...new Set(feed.map((r) => r['Expiry month']).filter(Boolean))].sort();
    for (const [id, key, fallback] of [['month-from', 'from', months[0]], ['month-to', 'to', months[months.length - 1]]]) {
      const sel = $(id);
      if (sel.options.length !== months.length) sel.replaceChildren(...months.map((m) => new Option(fmtMonth(m), m)));
      sel.value = state[key] || fallback || '';
    }
    document.querySelectorAll('.nr-channel').forEach((box) => { box.checked = state.channel.includes(box.value); });
    const months2 = state.from || state.to ? `${state.from ? fmtMonth(state.from) : 'first month'} to ${state.to ? fmtMonth(state.to) : 'last month'}` : 'all expiry months';
    const ch = state.channel.length === CHANNELS.length ? 'all channels' : (state.channel.join(', ') || 'no channels');
    $('layout-summary').textContent = `${state.order.length ? state.order.join(' → ') : 'No grouping'} · ${ch} · ${months2}`;
  }

  function render() {
    drawZones();
    drawControls();
    if (!feed.length) return;
    const p = pivot();
    drawTable(p);
    drawLede(p);
  }

  // ---------- drag and keyboard ----------
  function setOrder(order, dim) { focusDim = dim || null; setState({order}); }

  function startDrag(ev, chip) {
    if (ev.button !== undefined && ev.button !== 0) return;
    const dim = chip.dataset.dim;
    const sx = ev.clientX, sy = ev.clientY;
    let dragging = false, target = null, insertBefore = null;
    const zones = () => [...document.querySelectorAll('.nr-zone')];
    const clearMarks = () => {
      zones().forEach((z) => z.classList.remove('is-target', 'nr-insert-end'));
      document.querySelectorAll('.nr-chip.nr-insert-before').forEach((c) => c.classList.remove('nr-insert-before'));
    };
    const move = (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragging && Math.hypot(dx, dy) < 5) return;
      if (!dragging) { dragging = true; chip.classList.add('is-dragging'); }
      e.preventDefault();
      chip.style.transform = `translate(${dx}px, ${dy}px)`;
      clearMarks();
      const under = document.elementFromPoint(e.clientX, e.clientY);
      target = under ? under.closest('.nr-zone') : null;
      insertBefore = null;
      if (!target) return;
      target.classList.add('is-target');
      for (const c of [...target.querySelectorAll('.nr-chip')].filter((c) => c !== chip)) {
        const r = c.getBoundingClientRect();
        if (e.clientY < r.top || (e.clientY <= r.bottom && e.clientX < r.left + r.width / 2)) { insertBefore = c.dataset.dim; c.classList.add('nr-insert-before'); break; }
      }
      if (!insertBefore) target.classList.add('nr-insert-end');
    };
    const up = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      chip.style.transform = '';
      chip.classList.remove('is-dragging');
      clearMarks();
      if (!dragging || !target) return;
      const order = state.order.filter((d) => d !== dim);
      if (target.dataset.zone === 'used') {
        const i = insertBefore ? order.indexOf(insertBefore) : -1;
        if (i < 0) order.push(dim); else order.splice(i, 0, dim);
      }
      setOrder(order, dim);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }

  function keyMove(e, dim) {
    const order = state.order.slice();
    const i = order.indexOf(dim);
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOrder(i >= 0 ? order.filter((d) => d !== dim) : [...order, dim], dim);
    } else if (i >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const j = e.key === 'ArrowLeft' ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      setOrder(order, dim);
    }
  }

  // ---------- controls ----------
  $('month-from').addEventListener('change', (e) => {
    const v = e.target.value;
    setState(state.to && v > state.to ? {from: v, to: v} : {from: v});
  });
  $('month-to').addEventListener('change', (e) => {
    const v = e.target.value;
    setState(state.from && v < state.from ? {from: v, to: v} : {to: v});
  });
  document.querySelectorAll('.nr-channel').forEach((box) => box.addEventListener('change', () => {
    const picked = [...document.querySelectorAll('.nr-channel')].filter((b) => b.checked).map((b) => b.value);
    setState({channel: CHANNELS.filter((c) => picked.includes(c))});
  }));
  $('reset').addEventListener('click', () => setState(defaults()));
  window.addEventListener('hashchange', () => { state = readHash(); render(); });

  state = readHash();
  render();
  load().then(render).catch((e) => {
    $('lede').textContent = 'The data didn’t load.';
    const err = $('error');
    err.hidden = false;
    err.textContent = `The data didn’t load, so the table can’t be shown: ${e.message}`;
  });
})();
