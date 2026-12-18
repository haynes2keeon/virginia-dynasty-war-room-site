// Hash-based views keep each form and its original event handlers mounted.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const pages = {
    overview: ['Dashboard', {summary:'Summary', database:'Database overview'}],
    kpis: ['KPIs', {coverage:'Lane coverage', scoring:'Team scoring', units:'Unit grades', psi:'Strength index', record:'Record & points'}],
    roadmap: ['Roadmap', {summary:'Overview', sequence:'Purchase sequence', gates:'Gates', coins:'Coin math', direction:'What-if', risk:'Risk & exposure', findings:'Findings', reference:'Reference'}],
    players: ['Player database', {records:'All players', integrity:'Data integrity'}],
    roster: ['Roster', {season:'Season roster', development:'Development', injuries:'Injuries'}],
    recruiting: ['Recruiting', {pipeline:'Pipeline', signed:'Signed prospects'}],
    coaches: ['Coaching staff', {staff:'Staff & balances', abilities:'Abilities', crosswalk:'Crosswalk'}],
    events: ['Event ledger', {entry:'Log event', history:'History'}],
    settings: ['Settings', {game:'Game & XP', branding:'Team identity'}]
  };
  const side = $('sidebar'), menu = $('menu-toggle'), tabs = $('subnav');
  const nav = side.querySelector('nav');
  const links = all('.sidebar .nav-link');
  const key = 'war-room:view';
  let page, tab;
  function mark(el, name) { el.dataset.view = name; }
  function group(id, starts) {
    let current;
    for (const node of $(id).children) {
      for (const [selector,name] of starts) if (node.matches(selector)) current = name;
      mark(node, current);
    }
  }
  group('roster', [['.panel-head','season'],['.ledger-head','injuries'],['.ledger-head:has(+ div #development-rows)','development']]);
  // The season filter controls all three roster views.
  delete $('roster').firstElementChild.dataset.view;
  mark($('roster').querySelector('.panel-head > div:first-child'),'season');
  group('coaches', [['.panel-head','staff'],['.ledger-head','abilities'],['.ledger-head:has(#crosswalk-import)','crosswalk']]);
  group('events', [['.panel-head','entry'],['.ledger-head','history']]);
  for (const node of $('settings-form').children) {
    if (!node.matches('.form-actions')) mark(node,node.matches('.team-branding')?'branding':'game');
  }
  mark($('settings').firstElementChild,'game');
  for (const node of $('players').children) mark(node,'records');
  $('players').append(document.querySelector('.validation-panel'));
  mark($('players').lastElementChild,'integrity');
  const grid = document.querySelector('.content-grid');
  const stats = document.querySelector('.stat-grid');
  $('overview').append(stats,grid);
  mark(grid,'database');
  mark(document.querySelector('.brief'),'summary');
  const signedEmpty = document.createElement('p');
  signedEmpty.textContent = 'No signed prospects recorded.';
  $('recruiting').append(signedEmpty);
  for (const id of Object.keys(pages)) {
    const link = links.find(a => a.hash === '#'+id);
    nav.append(link);
    link.childNodes[1].textContent = ' '+pages[id][0]+' ';
  }
  function filterRecruits() {
    const signed = page === 'recruiting' && tab === 'signed';
    let count = 0;
    for (const row of $('recruiting-rows').rows) {
      row.hidden = signed && !/^signed$/i.test(row.cells[3]?.textContent.trim() || '');
      if (!row.hidden && row.cells.length > 1) count++;
    }
    signedEmpty.hidden = !signed || count > 0;
    $('recruiting-count').textContent = count + (signed?' signed':' prospects');
  }
  function apply() {
    for (const node of all('[data-view]')) node.toggleAttribute('data-inactive', node.dataset.view !== tab);
    filterRecruits();
  }
  function collapse() {
    side.classList.remove('expanded');
    menu.setAttribute('aria-expanded','false');
  }
  function route(hash,focus=false) {
    const [section,view] = hash.slice(1).split('/');
    page = Object.hasOwn(pages,section) ? section : 'overview';
    const [title,views] = pages[page];
    tab = Object.hasOwn(views,view) ? view : Object.keys(views)[0];
    const active = '#'+page+(tab===Object.keys(views)[0]?'':'/'+tab);
    if (location.hash!==active) history.replaceState(null,'',active);
    try { localStorage.setItem(key,active); } catch {}
    collapse();
    for (const id of Object.keys(pages)) $(id).toggleAttribute('data-inactive', id !== page);
    for (const link of links) {
      const on = link.hash === '#'+page;
      link.classList.toggle('active',on);
      if (on) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    }
    $('module-title').textContent = title;
    document.title = title+' | War Room';
    tabs.replaceChildren();
    for (const [index,[id,label]] of Object.entries(views).entries()) {
      const a = document.createElement('a');
      a.href = '#'+page+(index?'/'+id:'');
      a.textContent = label;
      if (id===tab) a.setAttribute('aria-current','page');
      tabs.append(a);
    }
    apply();
    const selected = tabs.querySelector('[aria-current]');
    tabs.scrollLeft = selected.offsetLeft - (tabs.clientWidth-selected.offsetWidth)/2;
    if (focus) selected.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
  }
  function go(hash,focus) {
    if (hash!==location.hash) history.pushState(null,'',hash);
    route(hash,focus);
  }
  document.addEventListener('click', e => {
    if (e.target.closest('#menu-toggle')) {
      menu.setAttribute('aria-expanded',String(side.classList.toggle('expanded')));
      return;
    }
    const a = e.target.closest('a[href^="#"]');
    if (!side.contains(e.target)) collapse();
    if (!a || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !Object.hasOwn(pages,a.hash.slice(1).split('/')[0])) return;
    e.preventDefault();
    go(a.hash,tabs.contains(a)||e.detail===0);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && side.classList.contains('expanded')) { collapse(); menu.focus(); }
    if(!tabs.contains(e.target)) return;
    const items = [...tabs.children], i = items.indexOf(e.target);
    const dest = {Home:0,End:items.length-1,ArrowLeft:(i+items.length-1)%items.length,ArrowRight:(i+1)%items.length}[e.key];
    if(typeof dest==='number') { e.preventDefault(); go(items[dest].hash,true); }
  });
  $('settings-form').addEventListener('invalid',e=>{
    if(e.target.closest('[data-inactive]')) go(e.target.closest('.team-branding')?'#settings/branding':'#settings');
  },true);
  window.addEventListener('hashchange',()=>route(location.hash));
  history.scrollRestoration = 'manual';
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  route(location.hash || saved || '#overview');
  window.Workspace = {
    roadmap(m) {
      let name = 'summary';
      for (const el of $('roadmap-root').children) {
        if (el.matches('.rm-section')) {
          if (el.id) name = el.id.slice(3);
          else if (el.previousElementSibling?.id !== 'rm-findings') name = 'reference';
        }
        mark(el,name);
      }
      const b = m.balance, r = m.risk;
      const season = (window.WarRoomHost.ledger().events||[]).filter(e=>e.recordStatus==='actual' && e.season).map(e=>String(e.season)).sort().pop();
      $('season-live').textContent = season ? 'Season '+season : '';
      $('level-live').textContent = (m.coach?.role || 'Coach')+' · L'+(b.level??'—');
      $('coins-live').textContent = (b.coins??'—')+' CP';
      $('risk-live').textContent = 'Exposure '+(r.actualTotal?.toFixed(2)??'—');
      $('brief-status').textContent = b.coins==null?'Balance not logged':m.window.status;
      $('brief-copy').textContent = m.window.text || 'Enter a coach balance to check funding.';
      $('brief-risk').textContent = r.top?.name || 'No risks recorded';
      apply();
    },
    kpis(m) {
      for (const el of $('kpi-root').children) if(el.id!=='kpi-team-scoring') mark(el,'coverage');
      for (const el of $('kpi-team-scoring').children) mark(el,el.id==='kpi-comparison'?'scoring':el.id.slice(4));
      apply();
    }
  };
})();
