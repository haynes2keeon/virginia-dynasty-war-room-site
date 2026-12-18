(function roadmap() {
  'use strict';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const list = v => Array.isArray(v) ? v.filter(x => x != null) : [];
  const n = (v, empty = '–') => Number.isFinite(v) ? v.toLocaleString('en-US') : empty;
  const fixed = v => Number.isFinite(v) ? v.toFixed(2) : '–';
  const pct = v => Number.isFinite(v) ? `${n(Math.round(v * 10000) / 100)}%` : '–';
  const row = (items, fn) => list(items).map(fn).join('');
  const tone = v => ['warn', 'bad', 'good'].includes(v) ? `rm-${v}` : 'rm-neutral';
  const pill = (label, color) => `<span class="status-tag ${tone(color)}">${esc(label)}</span>`;
  const tag = item => pill(item.status === 'NOBALANCE' ? 'ENTER BALANCE' : item.status,
    ({OWNED:'good', READY:'good', GATED:'warn', SHORT:'warn', UNREAD:'warn', BLOCKED:'bad'})[item.status]);
  const heading = (name, extra = '') => `<div class="rm-line"><h3>${esc(name)}</h3>${extra}</div>`;
  const caption = text => `<div class="rm-label">${esc(text)}</div>`;
  const metric = (name, value) => `<div>${caption(name)}<strong>${esc(value)}</strong></div>`;
  const bullets = a => `<ul>${row(a, t => `<li>${esc(t)}</li>`)}</ul>`;
  function button(action, label, id = '', pressed, aria, disabled = false) {
    return `<button type="button" class="button ghost small" data-action="${esc(action)}" data-id="${esc(id)}"
      ${pressed == null ? '' : `aria-pressed="${!!pressed}"`}
      ${aria ? `aria-label="${esc(aria)}"` : ''} ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
  }
  function table(label, cols, body, foot = '') {
    return `<div tabindex="0" role="region" aria-label="${esc(label)}" class="table-wrap">
      <table aria-label="${esc(label)}"><thead><tr>${row(cols, c => `<th scope="col">${esc(c)}</th>`)}</tr></thead>
      <tbody>${body || `<tr><td class="empty-cell" colspan="${cols.length}">No entries</td></tr>`}</tbody>${foot}</table></div>`;
  }

  let state, model, loading, bound, saving = Promise.resolve();
  const host = () => window.WarRoomRoadmapHost;
  const queue = () => list(state.whatIf);
  const itemOf = id => list(model.items).find(item => item.id === id);
  const byId = ids => list(ids).map(itemOf).filter(Boolean);
  const nameOf = id => itemOf(id)?.name || 'None';
  const cpText = gate => `${n(gate.have, '?')} / ${n(gate.need)}`;
  function field(key, label) {
    return `<label>${esc(label)}<input id="rm-${key}" data-field="${key}" type="number" step="1"
      ${key === 'manualCoins' ? '' : key === 'manualLevel' ? 'min="1"' : 'min="0"'} placeholder="Not entered" value="${esc(state[key])}"></label>`;
  }

  function strip(ledger) {
    const b = model.balance || {}, cp = b.lifetimeCP || {}, hint = b.snapshotHint;
    const coach = model.coach || {}, r = model.risk || {}, manual = state.balanceMode === 'manual';
    return `<div class="rm-strip">
      <div class="rm-stack">
        <label>Coach<select data-field="coachId" id="rm-coachId">
          <option value="">Auto: ${esc(!state.coachId && coach.found ? coach.name : 'Head coach')}</option>
          ${row(ledger.coaches, c => `<option value="${esc(c.id)}" ${c.id === state.coachId ? 'selected' : ''}>${esc(c.name)} · ${esc(c.role)}</option>`)}
        </select></label>
        <div class="rm-line"><b>${esc(b.sourceLabel || b.source)}</b><div class="rm-inline" role="group" aria-label="Balance source">
          ${button('auto','Auto','',!manual)}${button('manual','Manual','',manual)}</div></div>
        ${manual ? `<div class="rm-two">${field('manualLevel','Level')}${field('manualCoins','Coins')}</div>` : ''}
        ${!coach.found ? '<p>Add a head coach under Coaching staff to track ownership.</p>' : ''}
        ${hint && !manual ? button('snapshot',`Use Crosswalk snapshot: L${n(hint.level)} · ${n(hint.coins)} coins ${hint.date || ''}`) : ''}
      </div>
      <div class="rm-stack">
        <div class="rm-two">${metric('Level',n(b.level))}${metric('Coins',n(b.coins,'Enter balance'))}</div>
        <div class="rm-line"><b>Lifetime CP estimate</b><span>${n(cp.total,'?')} / ${n(cp.need)}</span></div>
        <progress aria-label="Lifetime CP" max="${n(cp.need)}" value="${Math.min(cp.total || 0,cp.need || 0)}"></progress>
        ${field('lifetimeCPBaseline',`Pre-ledger CP (+${n(cp.logged)} logged)`)}
      </div>
      <div class="rm-stack">
        ${metric('Exposure · base → actual → what-if', [r.baseTotal,r.actualTotal,r.whatIfTotal].map(fixed).join(' → '))}
        ${caption('Top live risk')}<b>${esc(r.top?.id)} · ${esc(r.top?.name)} (${fixed(r.top?.exposure)})</b>
        ${button('copy','Copy status summary')}
      </div>
    </div>`;
  }

  function retention() {
    const w = model.window || {};
    const color = ({secured:'good', funded:w.gateMet ? 'good' : 'warn', short:'warn', missed:'bad'})[w.status];
    return `<div class="rm-window ${tone(color)}">
      <div class="rm-line"><h3>Draft-retention window ${pill(w.status?.toUpperCase(), color)}</h3>
        ${button('closed', `Declarations processed: ${state.windowClosed ? 'Yes' : 'No'}`, '', !!state.windowClosed)}</div>
      <p>${esc(w.text || 'Enter balance to check funding.')}</p>
      <div class="rm-metrics">
        ${metric('Pair remaining',`${n(w.pairRemaining)} / ${n(w.pairCost)}`)}
        ${metric('Coins short',n(w.coinsShort, 'Unknown'))}
        ${metric('Levels to bank',n(w.levelsToBank,'Unknown'))}
        ${metric('Diverted spend',n(w.divertedSpend))}
      </div></div>`;
  }

  function price(it) {
    const unpriced = list(it.components).filter(c => !c.owned && c.cost == null);
    const unread = unpriced.some(c => !c.unpriced) || (!unpriced.length && it.unreadCount);
    return `${it.cost == null || (unread && !it.remainingCost && it.status !== 'OWNED') ? '' :
      `<b>${n(it.status === 'OWNED' ? it.cost : it.remainingCost)} coins${it.partial ? ' left' : ''}</b>`}
      ${unread || it.cost == null ? pill('UNREAD','warn') : unpriced.length ? pill('T1 not priced') : ''}`;
  }
  function component(c) {
    return `<li><span class="${c.owned ? 'rm-good' : ''}">${c.owned ? '✓' : '○'}</span>
      <span>${esc(c.label)} · ${c.cost == null ? esc(c.unpriced || 'UNREAD') : n(c.cost)}
      ${c.owned ? `<br>Owned: ${esc(c.owned)} ${esc(c.date)}${c.paid == null ? '' : ` · ${n(c.paid)} paid`}` : c.whatIf ? ' · What-if' : ''}</span></li>`;
  }
  function card(it) {
    const pos = queue().indexOf(it.id), next = model.next?.nextInOrder === it.id;
    const gate = it.gate, owned = it.status === 'OWNED';
    const blockers = list(it.blockers).filter(text => !(gate && /^Gate:/.test(text)));
    return `<article id="rm-item-${esc(it.id)}" class="rm-card ${next ? 'rm-next' : ''}">
      <div class="rm-line"><div class="rm-inline">${it.order != null ? `<span class="rm-order">${esc(String(it.order).padStart(2,'0'))}</span>` : ''}
        ${next ? pill('NEXT','good') : ''}${tag(it)}${it.partial ? pill('PARTIAL') : ''}</div>
        <div class="rm-inline">${price(it)}</div></div>
      <h4>${esc(it.name)}</h4>
      ${gate ? `<div class="${gate.met ? 'rm-good' : 'rm-warn'}">${esc(gate.label)} · ${cpText(gate)}</div>` : ''}
      ${it.conditional ? `<p>${esc(it.conditional)}</p>` : ''}
      ${blockers.length ? `<div>${esc(blockers.join(' · '))}</div>` : ''}
      ${it.whatIf && pos < 0 ? '<b>What-if · ledger scenario</b>' : ''}
      <p>${esc(it.effect)}</p>
      <details data-key="item-${esc(it.id)}"><summary>${n(it.ownedCount)} / ${n(it.totalCount)} owned · Components &amp; timing</summary>
        <ul class="rm-components">${row(it.components,component)}</ul>
        ${it.priceNote ? `<p>${esc(it.priceNote)}</p>` : ''}
        <p><b>Out of order:</b> ${esc(it.outOfOrder)}</p>
      </details>
      <div class="rm-line rm-card-foot">
        ${it.order != null && !owned ? `<span>${it.coinsAfter == null ? 'Enter balance' : `After: ${n(it.coinsAfter)} coins<br>Bank: ${n(it.levelsToBank)} levels`}</span>` : ''}
        ${!owned || pos >= 0 ? button('queue',pos < 0 ? '+ What-if' : `What-if #${pos + 1} ×`,it.id,pos >= 0,`What-if: ${it.name}`) : ''}
      </div>
      ${it.whatIfIssue ? `<span class="rm-warn">${esc(it.whatIfIssue)}</span>` : ''}
    </article>`;
  }
  function road() {
    const loop = model.exposure?.phaseELoop || {};
    return `<div class="rm-section">
      ${heading('Roadmap sequence', `<div class="rm-inline">${['gates','coins','direction','risk','findings'].map(k => button('jump', k[0].toUpperCase()+k.slice(1), k)).join('')}</div>`)}
      <p>What-if picks stay separate from actual purchases. Coin projections follow roadmap order and exclude UNREAD prices.</p>
      <div class="rm-road">${row(list(model.phases).filter(p => /^[A-E]$/.test(p.id)), p => `
        <div class="rm-phase">
          <div class="rm-node ${p.status === 'active' ? 'rm-active' : ''}">${esc(p.id)}</div>
          <div class="rm-line"><h3>${esc(p.title)}</h3><div class="rm-inline">${esc(p.window)}
          ${pill(`${p.status || ''} · ${p.id === 'E' ? `${n(loop.live)}/${n(loop.of)} live` : `${n(p.owned)}/${n(p.total)} owned`}`,p.status === 'done' ? 'good' : '')}</div></div>
          <p>${esc(p.trigger)}</p>
          ${p.id === 'E' ? `<p>${esc(p.goal)}</p><div class="rm-inline">${row(loop.parts,x => pill(`${x.name} · ${x.live ? 'live' : 'pending'}`,x.live ? 'good' : ''))}</div>` : ''}
          <div class="rm-cards">${row(byId(p.items),card)}</div>
        </div>`)}</div>
      <div class="rm-two">${['Flex','Blocked'].map(key => `<div><h3>${key} lane</h3>${row(list(model.items).filter(it => it.phase === key),card)}</div>`).join('')}</div>
    </div>`;
  }

  function gates() {
    return `<div class="rm-section" id="rm-gates">${heading('Gate tracker')}
      <div class="rm-two">${row(model.gates,g => `<div class="rm-line rm-gate">
        <div><b>${esc(g.label)}</b><p>${esc(g.unlocks)} · ${g.met ? 'Met' : g.have == null ? 'Unknown' : 'Not met'}</p></div>
        <div class="rm-inline ${g.met ? 'rm-good' : ''}">
          ${g.derived ? '' : button('minus','−',g.id,null,`Decrease ${g.label}`,!(g.have > 0))}
          <b>${cpText(g)}</b>
          ${g.derived ? '' : button('plus','+',g.id,null,`Increase ${g.label}`,!Number.isFinite(g.have))}</div>
      </div>`)}</div></div>`;
  }
  function coins() {
    const c = model.coinMath || {};
    return `<div class="rm-section" id="rm-coins">
      ${heading('Coin math',pill(`${n(c.remainingTotal)} remaining / ${n(c.sequenceTotal)} verified`))}
      <p>${n(model.meta?.coinsPerLevel)} coins per level. UNREAD and unpriced components excluded: ${esc(list(c.unreadExcluded).join(', ') || 'None')}.</p>
      ${table('Coin math',['Sequence','Price','Cumulative','After','Bank levels','Covered at','Status / gate'],
        row(byId(c.rows),it => `<tr><td>${n(it.order)} · ${esc(it.name)}</td><td>${it.status === 'OWNED' ? 'Owned' : price(it)}</td>
        <td>${n(it.cumulative)}</td><td>${n(it.coinsAfter)}</td><td>${n(it.levelsToBank)}</td><td>${n(it.levelWhenCovered)}</td>
        <td>${tag(it)} ${it.gate ? cpText(it.gate) : ''}</td></tr>`))}
    </div>`;
  }

  function orderNote(j) {
    if (!j.inOrder) return 'Out of order';
    return list(j.skipped).length ? `In order given gates · Skipped: ${j.skipped.join(', ')}` : 'In order';
  }
  function verdict(d,label) {
    if (!d) return '';
    return `<div class="rm-stack">${caption(label)}<div>${pill(d.verdict,d.tone)}</div>
      <p>${esc(d.summary)}</p>
      ${['violations','pivots'].map(key => row(d[key],v => `<p><b>${esc(v.date)} ${esc(v.itemName)} · ${esc(v.name || 'Violation')}</b>
        ${esc(typeof v === 'string' ? v : v.consequence || v.reason || v.message)}</p>`)).join('')}
      ${list(d.baselineOwned).length ? `<p>Baseline ownership: ${esc(d.baselineOwned.join(', '))}</p>` : ''}
      ${list(d.judged).length ? `<details data-key="${esc(label)}"><summary>Purchase order (${d.judged.length})</summary>${bullets(list(d.judged).map(j => `${j.date || label} · ${j.name} · ${n(j.cost)} · ${orderNote(j)}`))}</details>` : ''}
    </div>`;
  }
  function direction() {
    const d = model.direction || {}, next = model.next || {}, ex = model.exposure || {};
    return `<div class="rm-section" id="rm-direction">
      ${heading('Direction & next-buy re-cut',button('clear','Clear what-if','',null,null,!queue().length))}
      <div class="rm-two">${verdict(d.actual,'Actual')}${verdict(d.whatIf,'What-if')}</div>
      <div class="rm-queue">
        <b>What-if queue · ${n(ex.whatIfSpend)} coins · ${n(ex.coinsAfterWhatIf,'Unknown')} after</b>
        <div class="rm-inline">${row(byId(queue()),(it,i) => button('remove',`${i+1}. ${it.name} ×`,it.id,null,`Remove ${it.name}`)) || 'No manual picks.'}</div>
        <p>Actual spend logged: ${n(ex.loggedSpend)} coins. Clearing manual picks leaves ledger scenarios unchanged.</p>
      </div>
      <p>Next in roadmap order: <b>${esc(nameOf(next.nextInOrder))}</b> ${next.timingCritical ? pill('Timing-critical','warn') : ''}</p>
      <p>First ready at current balance: <b>${esc(nameOf(next.firstBuyable))}</b></p>
      <details data-key="recut"><summary>Remaining sequence (${list(next.recut).length})</summary>
        ${row(byId(next.recut),it => `<div class="rm-line rm-gate"><b>${esc(it.name)}</b>${tag(it)} ${esc(list(it.blockers).join(' · '))} ${price(it)} · After ${n(it.coinsAfter)} · Bank ${n(it.levelsToBank)} levels</div>`)}
      </details></div>`;
  }
  function radar() {
    const r = model.risk || {};
    const cell = (p,e) => `<td>${pct(p)}<br><b>${fixed(e)}</b></td>`;
    return `<div class="rm-section" id="rm-risk">${heading('Risk radar')}
      <p>Decision-support estimates, not forecasts. Each column shows probability and exposure (probability × impact).</p>
      ${table('Risk radar',['Risk','Impact','Baseline','Actual','What-if','Why it matters'],row(r.rows,x => `<tr>
        <td class="rm-wrap">${esc(x.id)} · ${esc(x.name)}<br>${pill(x.realized ? 'Realized' : x.unknown ? 'Balance unknown' : x.level, x.level === 'high' ? 'bad' : x.level === 'med' ? 'warn' : 'good')}</td>
        <td>${n(x.impact)}</td>${cell(x.startP,x.expBase)}${cell(x.pActual,x.expActual)}${cell(x.pWhatIf,x.expWhatIf)}
        <td class="rm-wrap">${esc(x.why)}${x.detail ? `<br><b>${esc(x.detail)}</b>` : ''}</td></tr>`),
        `<tfoot><tr><td colspan="2">Total exposure</td><td>${fixed(r.baseTotal)}</td><td>${fixed(r.actualTotal)}</td><td>${fixed(r.whatIfTotal)}</td><td></td></tr></tfoot>`)}
    </div>`;
  }
  function reference() {
    return `<div class="rm-section rm-two" id="rm-findings"><div>${heading('Findings')}${bullets(model.findings)}</div>
      <div>${heading('Recommendations')}${bullets(model.recommendations)}</div></div>
      <div class="rm-section">${heading('Conflicts',pill('FLAGGED · not applied','warn'))}
      ${row(model.conflicts,c => `<details data-key="conflict-${esc(c.id)}"><summary>${esc(c.topic)}</summary>
        ${bullets(list(c.values).map(pair => `${pair[0]}: ${pair[1]}`))}<p>${esc(c.handling)}</p></details>`)}</div>
      <div class="rm-section">${heading('XP event reference')}
      ${table('XP events',['Event','XP','Owner','Status','Notes'],row(model.xpEvents,x => `<tr>
        <td>${esc(x.event)}</td><td>${n(x.xp,'Read in game')}</td><td>${esc(x.owner)}</td>
        <td>${x.live ? pill('Live','good') : '–'}</td><td class="rm-wrap">${esc(x.note)}</td></tr>`))}</div>
      <div class="rm-section">${heading('Sources')}
        <ul>${row(model.meta?.sources,s => `<li>${/^https?:\/\//i.test(s.url) ? `<a target="_blank" rel="noopener noreferrer" href="${esc(s.url)}">${esc(s.label)}</a>` : esc(s.label)}</li>`)}</ul>
      </div>`;
  }
  function paint() {
    const ledger = host()?.ledger?.() || {};
    model = window.WarRoomRoadmapEngine.compute({
      data:window.WAR_ROOM_ROADMAP, catalog:window.WAR_ROOM_ABILITY_CATALOG || [], ledger, state,
      today:new Date().toISOString().slice(0,10)
    }) || {};
    if (model.state) state = model.state;
    const opened = new Set(Array.from(bound.querySelectorAll('details[open]'), d => d.dataset.key));
    const focused = document.activeElement;
    const restore = bound.contains(focused);
    const verdictPill = document.getElementById('roadmap-verdict-pill');
    const actual = model.direction?.actual;
    if (verdictPill) {
      verdictPill.textContent = actual?.verdict || 'No verdict';
      verdictPill.className = `count-pill ${tone(actual?.tone)}`;
    }
    bound.innerHTML = (verdictPill ? '' : pill(actual?.verdict,actual?.tone)) + strip(ledger) +
      '<div role="status" id="rm-feedback"></div>' + retention() + road() + gates() +
      coins() + direction() + radar() + reference();
    bound.querySelectorAll('details').forEach(d => { d.open = opened.has(d.dataset.key); });
    if (restore) {
      const match = focused.id ? document.getElementById(focused.id) :
        Array.from(bound.querySelectorAll('button')).find(b => b.dataset.action === focused.dataset.action &&
          b.dataset.id === focused.dataset.id && b.getAttribute('aria-label') === focused.getAttribute('aria-label'));
      match?.focus({preventScroll:true});
    }
  }

  function save(patch) {
    const before = state;
    state = {...state,...patch};
    const updated = state;
    saving = saving.then(async () => {
      try {
        await host()?.saveState?.(updated);
      } catch {
        if (state === updated) state = before;
        host()?.notify?.('Roadmap changes could not be saved.',true);
      }
      if (state === updated || state === before) paint();
    });
  }
  async function copySummary() {
    const value = model.summaryText || '';
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.className = 'rm-copy';
      area.setAttribute('aria-label','Roadmap summary');
      bound.querySelector('#rm-feedback').append(area);
      area.select();
      try { ok = document.execCommand('copy'); } catch { /* manual copy remains available */ }
      if (ok) area.remove();
    }
    const feedback = bound.querySelector('#rm-feedback');
    if (ok) {
      feedback.textContent = 'Status summary copied.';
      bound.querySelector('[data-action="copy"]')?.focus({preventScroll:true});
    } else feedback.prepend('Select and copy the summary below.');
  }
  function click(e) {
    const b = e.target.closest('button[data-action]');
    if (!b) return;
    const {action,id} = b.dataset;
    switch (action) {
      case 'jump': {
        const target = document.getElementById(`rm-${id}`);
        target.tabIndex = -1;
        target.focus({preventScroll:true});
        target.scrollIntoView();
        break;
      }
      case 'copy': copySummary(); break;
      case 'manual': case 'auto': save({balanceMode:action}); break;
      case 'closed': save({windowClosed:!state.windowClosed}); break;
      case 'clear': save({whatIf:[]}); break;
      case 'remove': save({whatIf:queue().filter(x => x !== id)}); break;
      case 'queue': save({whatIf:queue().includes(id) ? queue().filter(x => x !== id) : [...queue(),id]}); break;
      case 'snapshot': {
        const hint = model.balance?.snapshotHint;
        if (hint) save({balanceMode:'manual',manualCoins:hint.coins ?? null,manualLevel:hint.level ?? null});
        break;
      }
      case 'minus': case 'plus': {
        const g = list(model.gates).find(x => x.id === id);
        if (!g || g.derived) break;
        const have = state.gates?.[id] ?? g.have;
        if (!Number.isFinite(have)) break;
        save({gates:{...state.gates,[id]:Math.max(0,have + (action === 'plus' ? 1 : -1))}});
        break;
      }
    }
  }
  function change({target}) {
    const key = target.dataset.field;
    if (!key || !target.reportValidity()) return;
    save({[key]: key === 'coachId' ? target.value : target.value === '' ? null : target.valueAsNumber});
  }
  async function render() {
    const root = document.getElementById('roadmap-root');
    if (!root) return;
    if (!window.WarRoomRoadmapEngine || !window.WAR_ROOM_ROADMAP) {
      root.textContent = 'Roadmap unavailable. Reload to try again.';
      return;
    }
    const token = loading = {};
    try {
      await saving;
      const saved = host()?.loadState ? await host().loadState() : state;
      if (token !== loading) return;
      state = {...window.WarRoomRoadmapEngine.defaultState?.(),...saved};
      if (root !== bound) {
        bound = root;
        root.addEventListener('click',click);
        root.addEventListener('change',change);
        root.addEventListener('keydown',e => {
          if (e.key === 'Enter' && e.target.matches('input[data-field]')) e.target.blur();
        });
      }
      paint();
    } catch (err) {
      root.textContent = 'Could not load the roadmap. Reload to try again.';
      console.error('Roadmap unavailable',err);
    }
  }
  window.WarRoomRoadmap = {render};
})();
