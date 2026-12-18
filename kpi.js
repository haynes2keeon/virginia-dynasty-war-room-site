(function kpi(){
  'use strict';

  const esc = value => String(value ?? '').replace(/[&<>"']/g,c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const list = v => Array.isArray(v) ? v.filter(Boolean) : [];
  const rows = (v,fn) => list(v).map(fn).join('');
  const number = v => Number.isFinite(v) ? v.toLocaleString('en-US') : '–';
  const percent = v => Number.isFinite(v) ? `${number(Math.round(v * 1000) / 10)}%` : '–';
  const ratio = a => `${number(a?.stack)}/${number(a?.slots)}`;
  const heading = (title,extra = '') => `<div class="kpi-heading"><h3>${esc(title)}</h3>${extra}</div>`;
  const bandId = lane => lane?.band?.id || lane?.band;
  const bandName = (lane,data) => list(data.bands).find(b => b.id === bandId(lane))?.label || '';
  const sideName = s => s.id === 'special' ? 'ST' : s.label;

  function strip(m,data) {
    const h = m.headline;
    function stat(name,value,definition) {
      return `<article class="stat-card"><div class="stat-top">${esc(name)}</div>
        <strong>${esc(value)}</strong><small>${esc(definition)}</small></article>`;
    }
    return `<div class="stat-grid kpi-strip">
      ${stat('Staff lane coverage',percent(h.coverage),`${ratio(h)} tiers filled`)}
      ${rows(data.sides,s => stat(s.label,percent(m.bySide?.[s.id]?.coverage),`${ratio(m.bySide?.[s.id])} tiers filled`))}
      ${stat('Dark lanes',number(h.dark),`No tiers in ${number(h.dark)} of ${number(h.lanes)}`)}
      ${stat('Full lanes',number(h.full),`All slots filled in ${number(h.full)} of ${number(h.lanes)}`)}
    </div>`;
  }

  function laneInfo(lane,data) {
    const rank = role => ({HC:0,OC:1,DC:2})[role] ?? 3;
    const coaches = list(lane.byCoach).sort((a,b) => rank(a.role) - rank(b.role));
    const roles = coaches.map(c => `${c.role} ${number(c.tier)}`).join(' · ');
    const names = coaches.map(c => `${c.name} (${c.role} ${number(c.tier)})`).join(' · ');
    const from = ({snapshot:'Crosswalk',ledger:'Ledger',both:'Crosswalk + ledger'})[lane.source];
    return `${lane.tree} · ${lane.position} · ${ratio(lane)} · ${percent(lane.coverage)} ${bandName(lane,data)}\n` +
      (roles ? `${roles}\n${names}${from ? ` · ${from}` : ''}` : 'No recorded staff tiers');
  }

  function heatmap(m,data,trees,positions) {
    const lanes = list(m.lanes);
    const legend = `<div class="kpi-legend">${rows(data.bands,b =>
      `<span><i class="kpi-${esc(b.id)}"></i>${esc(b.label)}</span>`)}</div>`;
    function treeRow(t,i) {
      const sum = m.byTree?.[t.id];
      return `<tr class="${t.headline ? 'kpi-headline' : 'kpi-other'}">
        <th scope="row">${esc(t.id)}</th>${rows(positions,(p,j) => {
          const lane = lanes.find(l => l.tree === t.id && l.position === p);
          if (!lane) return '<td>–</td>';
          const info = esc(laneInfo(lane,data));
          return `<td><button type="button" class="kpi-cell kpi-${esc(bandId(lane))}"
            data-tree="${esc(t.id)}" data-position="${esc(p)}" data-row="${i}" data-col="${j}"
            title="${info}" aria-label="${info}" tabindex="${!i && !j ? 0 : -1}">${ratio(lane)}</button></td>`;
        })}<td class="kpi-total">${ratio(sum)}</td></tr>`;
    }
    const main = trees.filter(t => t.headline), more = trees.filter(t => !t.headline);
    return `<section id="kpi-heatmap" class="kpi-section">
      ${heading('Coverage heatmap',legend)}
      <p>Each cell shows staff tiers / slots. Select a lane or use the arrow keys to see its coaches.<span class="kpi-scroll"> Scroll sideways for more positions.</span></p>
      <div class="table-wrap kpi-matrix">
        <table aria-label="Staff tiers by tree and position"><thead>
          <tr><th scope="col" rowspan="2">Ability tree</th>
          ${rows(data.sides,s => `<th scope="colgroup" colspan="${list(s.positions).length}">${esc(sideName(s))}</th>`)}
          <th scope="col" rowspan="2">Total</th></tr>
          <tr>${rows(positions,p => `<th scope="col">${esc(p)}</th>`)}</tr>
        </thead><tbody>
          ${rows(main,treeRow)}
          <tr class="kpi-sums"><th scope="row">Staff total</th>${rows(positions,p => `<td>${ratio(m.byPosition?.[p])}</td>`)}<td>${ratio(m.headline)}</td></tr>
        </tbody>${more.length ? `<tbody>
          <tr><th class="kpi-divider" colspan="${positions.length+2}"><span>Additional trees · excluded from staff total</span></th></tr>
          ${rows(more,(t,i) => treeRow(t,i + main.length))}
        </tbody>` : ''}</table>
      </div>
      <div id="kpi-lane-detail" aria-live="polite" aria-atomic="true"></div>
    </section>`;
  }

  function breakdown(id,title,entries) {
    return `<section id="kpi-${id}" class="kpi-section">${heading(title)}
      <div class="table-wrap" tabindex="0" role="region" aria-label="${esc(title)}">
        <table aria-label="${esc(title)}"><thead><tr><th scope="col">${id === 'trees' ? 'Tree' : 'Position'}</th>
          <th scope="col">Tiers</th><th scope="col">Coverage</th><th scope="col">Dark</th><th scope="col">Full</th></tr></thead>
          <tbody>${rows(entries,([name,a,divide]) => `<tr${divide ? ' class="kpi-split"' : ''}>
            <th scope="row">${esc(name)}</th><td>${ratio(a)}</td>
            <td><div class="kpi-meter"><span><i style="width:${Number.isFinite(a?.coverage) ? Math.min(100,Math.max(0,a.coverage * 100)) : 0}%"></i></span>
              ${percent(a?.coverage)}</div></td><td>${number(a?.dark)}</td><td>${number(a?.full)}</td></tr>`)}</tbody>
        </table>
      </div>
    </section>`;
  }

  function findings(id,title,items) {
    return `<section class="kpi-section" id="kpi-${id}">${heading(title)}
      ${items.length ? '' : '<p>No recorded tiers in headline trees.</p>'}
      <ol>${rows(items,lane => `<li><b>${esc(lane.tree)} · ${esc(lane.position)}</b>
        <span>${ratio(lane)}</span><strong>${percent(lane.coverage)}</strong></li>`)}</ol></section>`;
  }

  function coverage(m,data) {
    if (!m?.hasData || !m.headline) return `<div class="kpi-empty">
      <h3>No tier data</h3><p>Import the Crosswalk snapshot or log ability purchases to calculate staff lane coverage.</p>
      <div class="kpi-links"><a class="button ghost" href="#coaches">Coaching staff</a>
      <a class="button ghost" href="#events">Event ledger</a></div></div>`;
    const trees = list(m.trees || data.trees).sort((a,b) => Number(b.headline) - Number(a.headline));
    const positions = list(m.positions || data.positions);
    const sources = m.sources || {};
    return strip(m,data) + heatmap(m,data,trees,positions) +
      `<div class="kpi-pair">
        ${breakdown('trees','By tree',trees.map((t,i) => [t.id,m.byTree?.[t.id],!t.headline && trees[i-1]?.headline]))}
        ${breakdown('positions','By position',positions.map(p => [p,m.byPosition?.[p],list(data.sides).slice(1).some(s => s.positions?.[0] === p)]))}
      </div><div class="kpi-pair">
        ${findings('gaps','Biggest gaps',list(m.gaps).slice(0,8))}
        ${findings('strengths','Strongest lanes',list(m.strengths).slice(0,5))}
      </div><div class="kpi-section kpi-notes">
        <p><b>Sources:</b> Crosswalk snapshot ${esc(sources.snapshotDate || 'not recorded')} · ${number(sources.snapshotRows)} snapshot rows · ${number(sources.ledgerTiers)} ledger tiers.</p>
        <p><b>Coverage:</b> Staff tiers (stack) ÷ available slots, capped at 100% per lane before totals are calculated. Each active coach contributes their highest recorded tier per lane.
        Staff, position and unit totals include only the ${number(trees.filter(t => t.headline).length)} headline trees.</p>
        <p>Slot definitions: ${esc(m.meta?.source || data.source)}.</p>
      </div>`;
  }

  function inspect(root,cell) {
    if (!cell) return;
    const current = root.querySelector('.kpi-cell[tabindex="0"]');
    if (current) current.tabIndex = -1;
    cell.tabIndex = 0;
    const detail = root.querySelector('#kpi-lane-detail');
    const [label,roles,names] = cell.title.split('\n');
    detail.innerHTML = `<b>${esc(label)}</b><span>${esc(roles)}</span>${names ? `<p>${esc(names)}</p>` : ''}`;
  }
  function controls(root) {
    const show = e => {
      const cell = e.target.closest('.kpi-cell');
      if (cell && (e.type !== 'pointerover' || !root.querySelector('.kpi-cell:focus'))) inspect(root,cell);
    };
    ['pointerover','focusin','click'].forEach(type => root.addEventListener(type,show));
    root.addEventListener('keydown',e => {
      const cell = e.target.closest('.kpi-cell');
      const step = ({ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowUp:[-1,0],ArrowDown:[1,0]})[e.key];
      if (!step || !cell) return;
      e.preventDefault();
      const r = Number(cell.dataset.row) + step[0], c = Number(cell.dataset.col) + step[1];
      const next = root.querySelector(`.kpi-cell[data-row="${r}"][data-col="${c}"]`);
      if (!next) return;
      next.focus({preventScroll:true});
      const wrap = next.closest('.table-wrap');
      const left = wrap.getBoundingClientRect().left + wrap.querySelector('th').offsetWidth;
      const right = wrap.getBoundingClientRect().right;
      const rect = next.getBoundingClientRect();
      wrap.scrollLeft += Math.min(0,rect.left-left-3) + Math.max(0,rect.right-right+3);
    });
  }

  const host = () => window.WarRoomHost || window.WarRoomRoadmapHost;
  const engine = () => window.WarRoomKpiEngine;
  const id = key => document.getElementById(`kpi-${key}`);
  const decimal = (v,places = 2) => Number.isFinite(v) ? v.toFixed(places) : '—';
  const gap = v => `${v > 0 ? '+' : ''}${decimal(v)}`;
  const grade = value => value ? ` <span class="kpi-grade">${esc(value)}</span>` : '';
  const info = values => esc(values.filter(Boolean).join(' · '));
  const empty = text => `<p class="kpi-message">${esc(text)}</p>`;
  function today() {
    const now = new Date();
    return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  }
  function table(label,columns,body) {
    return `<div class="table-wrap kpi-data" role="region" tabindex="0" aria-label="${esc(label)}">
      <table aria-label="${esc(label)}"><thead><tr>${rows(columns,col => `<th scope="col">${esc(col)}</th>`)}</tr></thead>
      <tbody>${body}</tbody></table></div>`;
  }
  function metric(label,value) {
    return `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }
  function input(form,key,label,type = 'text') {
    const attrs = type === 'number' ? 'step="1" min="40" max="99" required inputmode="numeric"' :
      type === 'date' ? `required value="${today()}"` : 'maxlength="200"';
    return `<label>${esc(label)}<input id="kpi-${form}-${key}" name="${key}" type="${type}" ${attrs}></label>`;
  }

  function screenForm(history) {
    return `<div><form id="kpi-screen-form" class="kpi-form" novalidate>
      <h4>Log screen reading</h4>
      <p>Enter the three whole numbers shown on the team screen (40–99).</p>
      <div class="kpi-fields">${input('screen','date','Date','date')}${input('screen','season','Season')}</div>
      ${input('screen','label','Label')}
      <div class="kpi-fields kpi-trio">${rows(['ovr','off','def'],k => input('screen',k,k.toUpperCase(),'number'))}</div>
      ${input('screen','note','Note')}
      <button type="submit" class="button primary" id="kpi-save-reading">Save reading</button>
      <div role="status" id="kpi-screen-status"></div>
    </form>
    <div id="kpi-history"><h4>Reading history</h4>
      ${list(history).length ? rows(history,r => `<div class="kpi-history-row">
        <div><b>${info([r.date,r.season,r.label])}</b>
          <p>OVR ${number(r.ovr)} · OFF ${number(r.off)} · DEF ${number(r.def)}</p>
          ${r.note ? `<p>${esc(r.note)}</p>` : ''}</div>
        <button class="button ghost small" type="button" data-remove="${esc(r.id)}" aria-label="Remove reading ${esc(r.date)} ${esc(r.label)}">Remove</button>
      </div>`) : '<p>No screen readings saved.</p>'}
    </div></div>`;
  }
  function ratingsForm(scoring) {
    const saved = state.ratings;
    return `<div><form id="kpi-ratings-form" class="kpi-form" novalidate>
      <h4>Roster ratings</h4>
      <p>One player per line, OVR 40–99. Separate fields with commas, tabs, semicolons or two spaces. A header is optional.</p>
      <div class="kpi-fields">${input('ratings','date','Date','date')}${input('ratings','season','Season')}</div>
      <label>Player, Pos, OVR<textarea name="text" id="kpi-ratings-text" rows="4" required placeholder="Player, Pos, OVR" spellcheck="false"></textarea></label>
      <div id="kpi-preview" aria-live="polite"></div>
      ${input('ratings','note','Note')}
      <div class="kpi-links"><button class="button primary" type="submit" id="kpi-replace">Replace ratings</button>
        <button class="button ghost" type="button" id="kpi-clear" ${saved ? '' : 'disabled'}>Clear ratings</button>
      </div>
      <div id="kpi-confirm" hidden>Remove all saved roster ratings and their grades?
        <div class="kpi-links"><button class="button ghost" type="button" id="kpi-cancel">Cancel</button>
        <button class="button ghost" type="button" id="kpi-confirm-clear">Confirm clear</button></div>
      </div>
      <div role="status" id="kpi-ratings-status"></div>
    </form>
    ${saved ? `<details id="kpi-saved-ratings"><summary>Saved ratings · ${number(list(saved.rows).length)} players</summary>
      <p>${info([saved.date,saved.season,saved.note])}</p>
      ${table('Saved roster ratings',['Player','Pos','OVR'],rows(saved.rows,r => `<tr><th scope="row">${esc(r.name)}</th><td>${esc(r.pos)}</td><td>${number(r.ovr)}</td></tr>`))}
    </details>` : ''}
    ${list(scoring.unmapped).length ? `<div class="kpi-warn"><b>Unmapped positions · excluded from Sim</b>
      ${rows(scoring.unmapped,r => `<div>${esc(r.name)} · ${esc(r.pos)}</div>`)}</div>` : ''}
    </div>`;
  }
  function compare(s) {
    const sim = s.sim || {}, reading = s.inGame;
    return `<section class="kpi-section" id="kpi-comparison">${heading('Team scoring')}
      <p>In-game is the latest team screen reading. Sim is the War Room model’s weighted average of graded units. Gap = Sim minus In-game.</p>
      ${table('Team scoring',['Rating','In-game','Sim','Gap','Units graded'],rows(['ovr','off','def'],(k,i) => {
        const units = sim.graded?.[i ? k : 'team'];
        return `<tr><th scope="row">${['Team OVR','Offense','Defense'][i]}</th>
          <td>${reading ? number(reading[k]) : '—'}</td><td>${decimal(sim[k])}${grade(sim.grades?.[k])}</td>
          <td>${gap(s.gap?.[k])}</td><td>${state.ratings && units ? `${number(units[0])}/${number(units[1])}` : '—'}</td></tr>`;
      }))}
      <div class="kpi-context"><p>${reading ? info(['Screen',reading.date,reading.season,reading.label]) : 'No screen reading entered.'}</p>
        <p>${state.ratings ? info(['Roster',sim.ratingsDate,sim.season,`${number(sim.players)} players counted`]) : 'No roster ratings entered.'}</p></div>
      ${state.ratings && [sim.ovr,sim.off,sim.def].some(v => v == null) ? '<p>Missing Sim scores have no graded units yet.</p>' : ''}
      <div class="kpi-pair kpi-entry">${screenForm(s.inGameHistory)}${ratingsForm(s)}</div>
    </section>`;
  }

  function unitGrades(s,data) {
    const cfg = data.teamStrength || {};
    return `<section class="kpi-section" id="kpi-units">${heading('Unit grades by position')}
      ${!s.sim?.hasData ? empty(state.ratings ? 'No recognized player positions. Check the unmapped positions above.' : 'No roster ratings entered. Save a roster to calculate unit grades.') : `
        <p>Grades require ${percent(cfg.minFilled)} of each unit’s starter slots. Empty slots count as ${number(cfg.emptySlotOvr)} OVR in the model. Expand a unit to see the ratings counted.</p>
        ${rows(data.sides,side => `<div class="kpi-unit-group"><h4>${esc(side.label)}</h4>
          ${rows(list(s.units).filter(u => u.side === side.id),u => `<details>
            <summary><span class="kpi-unit"><b>${esc(u.id)}</b><span>${decimal(u.ovr)}${grade(u.grade)}</span>
              <span>${number(u.filled)}/${number(u.starterSlots)} filled</span><span>${percent(u.weight)} weight</span></span></summary>
            ${table(`${u.id} starters`,['Pos','Players','Slots','Counted OVR','Avg'],rows(u.positions,p => `<tr>
              <th scope="row">${esc(p.pos)}</th><td>${number(p.players)}</td><td>${number(p.starters)}</td>
              <td>${esc(list(p.top).map(x => typeof x === 'number' ? number(x) : `${x.name} ${number(x.ovr)}`).join(', ') || '—')}</td><td>${decimal(p.avg)}</td>
            </tr>`))}
          </details>`)}
        </div>`)}
        <p class="kpi-source">${esc(cfg.source)}</p>`}
    </section>`;
  }

  function strength(psi,data) {
    const title = heading('Program Strength Index');
    if (!psi?.hasData) return `<section class="kpi-section" id="kpi-psi">${title}${empty('No tier data. Import the Crosswalk snapshot or log ability purchases to compare against the baseline.')}</section>`;
    return `<section class="kpi-section" id="kpi-psi">${title}
      <div class="kpi-metrics">${metric('Index / 10',decimal(psi.index,3))}${metric('Baseline',decimal(psi.baselineIndex,3))}
        ${rows(psi.sides,s => metric(s.label,decimal(s.score)))}</div>
      <div class="kpi-pair">
        ${table('Identity axes',['Identity axis','Now','Target','Gap'],rows(psi.axes,a => `<tr><th scope="row">${esc(a.label)}</th>
          <td>${decimal(a.now)}</td><td>${number(a.target)}</td><td>${gap(a.gap)}</td></tr>`))}
        <div class="kpi-metrics kpi-positions">${rows(psi.positions,p => metric(p.pos,decimal(p.score)))}</div>
      </div>
      <h4>Lanes above baseline</h4>
      ${list(psi.moved).length ? rows(psi.moved,x => `<p>${esc(x.tree)} · ${esc(x.position)} · ${number(x.baseStack)} → ${number(x.stackNow)} tiers · Score ${decimal(x.baseScore)} → ${decimal(x.score)}</p>`) : '<p>No additional tiers recorded above baseline.</p>'}
      ${list(psi.below).length ? `<details><summary>${number(psi.below.length)} lanes below baseline · no score reduction</summary>
        ${rows(psi.below,x => `<p>${esc(x.tree)} · ${esc(x.position)} · ${number(x.baseStack)} → ${number(x.stackNow)} tiers</p>`)}</details>` : ''}
      ${rows(psi.flags,x => `<div class="kpi-warn">Flag: ${typeof x === 'string' ? esc(x) : info([x.tree,x.position,x.note || x.reason || 'Workbook baseline rating unavailable'])}</div>`)}
      <p class="kpi-source">${esc(data.psi?.source)}. The index averages eight position scores. Added tiers increase scores; missing baseline tiers do not reduce them.</p>
    </section>`;
  }
  function record(r) {
    const title = heading('Record and points');
    if (!r?.hasData) return `<section id="kpi-record" class="kpi-section">${title}${empty('No actual game results logged. Add a game result in the event ledger.')}</section>`;
    const line = x => x.wins + x.losses + x.ties ? `${number(x.wins)}–${number(x.losses)}${x.ties ? `–${number(x.ties)}` : ''}` : '—';
    return `<section id="kpi-record" class="kpi-section">${title}
      <div class="kpi-metrics kpi-results">${metric('Record',line(r))}${metric('Win rate',percent(r.winPct))}
        ${metric('Points for / game',decimal(r.ppg,1))}${metric('Against / game',decimal(r.papg,1))}
        ${metric('Total margin',r.margin == null ? '—' : (r.margin > 0 ? '+' : '') + number(r.margin))}${metric('Margin / game',gap(r.marginPerGame))}</div>
      <p>Scored games: ${number(r.scored)} of ${number(r.games)}. ${r.unscored ? `${number(r.unscored)} excluded from points for a missing or inconsistent result or score.` : ''} ${r.noResult ? `${number(r.noResult)} without a result excluded from the record.` : ''}</p>
      <div class="kpi-pair"><div><h4>By season</h4>
        ${table('By season',['Season','Games','Record','For','Against'],rows(r.bySeason,x => `<tr><th scope="row">${esc(x.season || 'Unspecified')}</th>
          <td>${number(x.games)}</td><td>${line(x)}</td><td>${r.scored ? number(x.pointsFor) : '—'}</td><td>${r.scored ? number(x.pointsAgainst) : '—'}</td></tr>`))}
        </div><div><h4>Last five games</h4>
        ${table('Last five games',['Opponent','Date','Result','Score'],rows(r.recent,x => `<tr><th scope="row">${esc(x.opponent || '—')}</th>
          <td>${esc(x.date || '—')}</td><td>${esc(x.result || '—')}</td><td>${x.ours == null ? '—' : `${number(x.ours)}–${number(x.theirs)}`}</td></tr>`))}
        </div></div></section>`;
  }

  function teamScoring(model,data) {
    if (!model?.teamScoring) return '';
    return compare(model.teamScoring) + unitGrades(model.teamScoring,data) + strength(model.psi,data) + record(model.record);
  }

  let bound, state = {version:1,inGame:[],ratings:null}, token = 0, busy = false, ready = false;
  const normalize = raw => engine().normalizeKpiState?.(raw) || {version:1,inGame:[],ratings:null,...raw};
  const fields = form => Object.fromEntries(new FormData(form));
  function status(form,text,error = false) {
    const target = id(`${form}-status`);
    if (!target) return;
    target.textContent = text;
    target.classList.toggle('kpi-warn',error);
  }
  function preview() {
    const parsed = engine().parseRatingsText(id('ratings-text').value);
    const count = parsed.rejected.length;
    id('preview').innerHTML = `<b>${number(parsed.rows.length)} parsed · ${number(count)} rejected</b>
      ${count ? `<div class="kpi-warn">Only parsed rows will replace the saved roster.
        ${rows(parsed.rejected,r => `<div>Line ${number(r.line)}: ${esc(r.reason)} · ${esc(r.text)}</div>`)}</div>` : ''}`;
    return parsed;
  }
  function valid(form,key) {
    for (const input of form.querySelectorAll('input[required]')) {
      if (!input.validity.valid) {
        status(key,input.type === 'date' ? 'Enter a valid date.' : `${input.name.toUpperCase()} must be a whole number from 40 to 99.`,true);
        input.focus();
        return false;
      }
    }
    return true;
  }
  async function save(next,form,message,focus,reset = '') {
    if (busy) return;
    if (!ready) {
      status(form,'Saved data is not yet available. Wait for loading to finish or reload before editing.',true);
      return;
    }
    busy = true;
    const api = host();
    try {
      const fresh = normalize(next);
      await api?.saveKpiState?.(fresh);
      state = fresh;
      if (api?.loadKpiState) state = normalize(await api.loadKpiState());
      paint(reset);
      status(form,message);
      id(focus)?.focus({preventScroll:true});
    } catch {
      status(form,'Could not save and reload these values. Check local storage and try again.',true);
    } finally {
      busy = false;
    }
  }
  function submit(e) {
    e.preventDefault();
    const screen = e.target.id === 'kpi-screen-form';
    if (busy || !valid(e.target,screen ? 'screen' : 'ratings')) return;
    const values = fields(e.target);
    if (screen) {
      const reading = {...values,id:crypto.randomUUID?.() || `reading-${Date.now()}`};
      for (const key of ['ovr','off','def']) reading[key] = Number(reading[key]);
      save({...state,inGame:[...list(state.inGame),reading]},'screen','Screen reading saved.','screen-ovr','screen');
    } else {
      const parsed = preview();
      if (!parsed.rows.length) {
        status('ratings','Enter at least one valid player, position and whole-number OVR from 40 to 99.',true);
        id('ratings-text').focus();
        return;
      }
      const {date,season,note} = values;
      save({...state,ratings:{date,season,note,rows:parsed.rows}},'ratings',
        `${parsed.rows.length} ratings saved. ${parsed.rejected.length} rejected.`,'ratings-text','ratings');
    }
  }
  function actions(e) {
    const button = e.target.closest('button');
    if (!button || busy) return;
    if (button.dataset.remove != null) {
      save({...state,inGame:list(state.inGame).filter(r => String(r.id) !== button.dataset.remove)},'screen','Reading removed.','save-reading');
    } else if (button.id === 'kpi-clear' || button.id === 'kpi-cancel') {
      const opening = button.id === 'kpi-clear';
      id('confirm').hidden = !opening;
      id(opening ? 'cancel' : 'clear').focus();
    } else if (button.id === 'kpi-confirm-clear') {
      save({...state,ratings:null},'ratings','Roster ratings cleared.','ratings-text','ratings');
    }
  }
  function paint(reset = '') {
    const api = engine(), data = window.WAR_ROOM_KPI;
    const ledger = host()?.ledger?.() || {};
    const m = api.compute({data,catalog:window.WAR_ROOM_ABILITY_CATALOG || [],ledger,state});
    const pill = id('coverage-pill');
    if (pill) pill.textContent = m?.hasData ? `Lane coverage ${percent(m.headline?.coverage)}` : 'No tier data';
    const drafts = {};
    const focused = document.activeElement;
    const selected = bound.querySelector('.kpi-cell[tabindex="0"]');
    const left = bound.querySelector('.kpi-matrix')?.scrollLeft;
    for (const key of ['screen','ratings']) {
      const form = id(`${key}-form`);
      if (form && reset !== key) drafts[key] = fields(form);
    }
    bound.innerHTML = coverage(m,data) + `<div id="kpi-team-scoring">${teamScoring(m,data)}</div>`;
    window.Workspace?.kpis(m);
    const cell = selected && bound.querySelector(`.kpi-cell[data-row="${selected.dataset.row}"][data-col="${selected.dataset.col}"]`);
    inspect(bound,cell || bound.querySelector('.kpi-cell'));
    if (left && cell) bound.querySelector('.kpi-matrix').scrollLeft = left;
    for (const [key,values] of Object.entries(drafts)) {
      for (const [name,value] of Object.entries(values)) {
        const input = id(`${key}-${name}`);
        if (input) input.value = value;
      }
    }
    if (id('ratings-text')?.value) preview();
    if (focused?.id && focused.id.startsWith('kpi-')) document.getElementById(focused.id)?.focus({preventScroll:true});
  }
  function render() {
    const root = id('root');
    if (!root) return;
    if (!engine()?.compute || !window.WAR_ROOM_KPI) {
      if (id('coverage-pill')) id('coverage-pill').textContent = 'Unavailable';
      root.innerHTML = '<p>Lane coverage is unavailable. Reload to try again.</p><div id="kpi-team-scoring"></div>';
      return;
    }
    if (root !== bound) {
      controls(root);
      root.addEventListener('input',e => {
        if (e.target.id === 'kpi-ratings-text') preview();
        if (e.target.form) status(e.target.form.id === 'kpi-screen-form' ? 'screen' : 'ratings','');
      });
      root.addEventListener('submit',submit);
      root.addEventListener('click',actions);
      bound = root;
    }
    paint();
    const api = host(), request = ++token;
    ready = !api?.loadKpiState;
    if (api?.loadKpiState) {
      api.loadKpiState().then(raw => {
        if (token !== request) return;
        const loaded = normalize(raw);
        ready = true;
        if (busy) return;
        if (JSON.stringify(loaded) !== JSON.stringify(state)) {
          state = loaded;
          paint();
        }
      }).catch(() => status('screen','Could not load saved team data. Reload before editing.',true));
    }
  }
  window.WarRoomKpi = {render};
})();
