/* War Room — KPI engine, part 1: staff lane coverage (pure, no DOM, no dependencies).
 *
 * Contract: docs/KPI_MODULE_SPEC.md.
 *
 *   WarRoomKpiEngine.compute({ data, catalog, ledger }) -> model
 *
 * Browser: <script src="kpi-engine.js"> exposes window.WarRoomKpiEngine.
 * Node:    require('./kpi-engine.js') returns the same object.
 *
 * Definitions (kpi-data.js / workbook Tier Lab + Model sheets):
 *   lane     = KPI tree x position
 *   tier     = highest tier (0..maxTier) a coach holds on the lane, from the Crosswalk snapshot or the ledger
 *   stack    = sum of tiers across active coaches
 *   coverage = min(1, stack / slots)
 *
 * Nothing is assumed: when no tier data exists at all (hasData false) every stack, coverage, band,
 * dark and full figure is null (never 0), and gaps / strengths are empty.
 *
 * Interpretation notes:
 *  K1  Events without a recordStatus are treated as 'actual' (legacy records), same as roadmap-engine N1.
 *      Projected / hypothetical events never count.
 *  K2  A coachAbility marked 'Removed' (with no non-removed record for the same label) overrides purchase
 *      events for that label, same as roadmap-engine N3 (respec).
 *  K3  Snapshot / ledger rows for coaches that are not in `coaches`, or are Departed / Retired, are ignored.
 *  K4  Aggregate coverage = sum(min(stack, slots)) / sum(slots) per lane, so one over-stacked lane cannot
 *      mask another; the aggregate `stack` is the raw sum.
 *  K5  Snapshot `tree` maps to the KPI tree whose id equals it, else the non-elite tree with that catalogTree.
 *  K6  Event ability label: `ability`, falling back to `payload.ability` (the app writes `ability`).
 *  K7  strengths only include lanes with coverage > 0.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WarRoomKpiEngine = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var ELITE = '· Elite ·';

  function arr(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function num(x) {
    if (typeof x === 'number') return isFinite(x) ? x : null;
    if (typeof x === 'string' && x.trim() !== '') { var v = Number(x); return isFinite(v) ? v : null; }
    return null;
  }
  function pct(c) { return c === null ? 'n/a' : Math.round(c * 1000) / 10 + '%'; }

  function roleKey(role) {
    var r = String(role || '');
    if (/\bHC\b|head coach/i.test(r)) return 'HC';
    if (/\bOC\b|offensive coordinator/i.test(r)) return 'OC';
    if (/\bDC\b|defensive coordinator/i.test(r)) return 'DC';
    return 'Other';
  }
  function isActiveCoach(c) { return !!c && !!c.id && !/departed|retired/i.test(String(c.status || '')); }
  function isActualEvent(e) { return !e.recordStatus || e.recordStatus === 'actual'; } /* K1 */

  function computeCoverage(input) {
    input = obj(input);
    var data = obj(input.data), catalog = arr(input.catalog), L = obj(input.ledger);
    var positions = arr(data.positions).slice();
    var trees = arr(data.trees).filter(function (t) { return t && t.id; });
    var bands = arr(data.bands);
    var maxTier = num(data.maxTier) || 4;
    var sides = arr(data.sides);

    var coaches = arr(L.coaches).filter(isActiveCoach);
    var coachById = {};
    coaches.forEach(function (c) { coachById[c.id] = c; });

    /* tier store: key tree|pos|coachId -> {snap, ledger} */
    var tiers = {};
    function put(treeId, pos, coachId, tier, kind) {
      if (!coachById[coachId] || positions.indexOf(pos) < 0) return false; /* K3 */
      var t = num(tier);
      if (t === null || t <= 0) return false;
      t = Math.min(maxTier, Math.floor(t));
      var k = treeId + '|' + pos + '|' + coachId;
      var rec = tiers[k] || (tiers[k] = { snap: 0, ledger: 0 });
      rec[kind] = Math.max(rec[kind], t);
      return true;
    }
    function treeForSnapshot(name) { /* K5 */
      var byId = trees.find(function (t) { return t.id === name; });
      if (byId) return byId;
      return trees.find(function (t) { return t.catalogTree === name && !t.elite; }) || null;
    }
    function treeForCatalog(entry) {
      var elite = String(entry.label || '').indexOf(ELITE) >= 0;
      return trees.find(function (t) { return t.catalogTree === entry.tree && !!t.elite === elite; }) || null;
    }

    /* 1. Crosswalk snapshot tier rows */
    var snapRows = arr(L.coachAbilitySnapshots).filter(function (s) { return s && s.recordType === 'tier'; });
    var snapshotDate = null, snapshotRows = 0;
    arr(L.coachAbilitySnapshots).forEach(function (s) {
      if (s && s.snapshotDate && (!snapshotDate || String(s.snapshotDate) > snapshotDate)) snapshotDate = String(s.snapshotDate);
    });
    snapRows.forEach(function (s) {
      var t = treeForSnapshot(s.tree);
      if (t && put(t.id, s.lane, s.coachId, s.tier, 'snap')) snapshotRows++;
    });

    /* 2. Ledger: owned coachAbilities + actual purchase events, catalog-matched by label */
    var catByLabel = {};
    catalog.forEach(function (a) { if (a && a.label && positions.indexOf(a.lane) >= 0 && num(a.tier) !== null) catByLabel[a.label] = a; });
    var abilities = arr(L.coachAbilities).filter(Boolean);
    var removedOnly = {}; /* K2 */
    abilities.forEach(function (a) {
      var k = a.coachId + '|' + a.ability;
      if (a.status === 'Removed') { if (removedOnly[k] === undefined) removedOnly[k] = true; }
      else removedOnly[k] = false;
    });
    var ledgerKeys = {};
    function addLedger(coachId, label) {
      var entry = catByLabel[label];
      if (!entry || removedOnly[coachId + '|' + label] === true) return;
      var t = treeForCatalog(entry);
      if (t && put(t.id, entry.lane, coachId, entry.tier, 'ledger')) ledgerKeys[coachId + '|' + label] = true;
    }
    abilities.forEach(function (a) { if (a.status !== 'Removed') addLedger(a.coachId, a.ability); });
    arr(L.events).forEach(function (e) {
      if (!e || e.type !== 'Ability purchase' || !isActualEvent(e)) return;
      addLedger(e.coachId, e.ability || obj(e.payload).ability); /* K6 */
    });
    var ledgerTiers = Object.keys(ledgerKeys).length;

    /* lanes */
    var hasData = Object.keys(tiers).length > 0;
    function bandFor(c) {
      if (c === null) return null;
      var b = bands.find(function (x) { return c >= num(x.min) && c <= num(x.max); });
      if (!b) b = bands.slice().reverse().find(function (x) { return c >= num(x.min); }) || null; /* rounding gaps between bands */
      return b ? b.id : null;
    }
    var lanes = [];
    trees.forEach(function (t) {
      var slots = num(t.slots) || 0;
      positions.forEach(function (pos) {
        var byCoach = [], hasSnap = false, hasLed = false, stack = 0;
        coaches.forEach(function (c) {
          var rec = tiers[t.id + '|' + pos + '|' + c.id];
          if (!rec) return;
          var tier = Math.max(rec.snap, rec.ledger);
          if (tier <= 0) return;
          var src = rec.snap > 0 && rec.ledger > 0 ? 'both' : (rec.snap > 0 ? 'snapshot' : 'ledger');
          if (rec.snap > 0) hasSnap = true;
          if (rec.ledger > 0) hasLed = true;
          byCoach.push({ coachId: c.id, name: c.name || '', role: roleKey(c.role), tier: tier, source: src });
          stack += tier;
        });
        var coverage = hasData && slots > 0 ? Math.min(1, stack / slots) : null;
        lanes.push({ tree: t.id, position: pos, stack: hasData ? stack : null, slots: slots, coverage: coverage, band: bandFor(coverage),
          byCoach: byCoach, source: hasSnap && hasLed ? 'both' : (hasSnap ? 'snapshot' : (hasLed ? 'ledger' : null)),
          headline: !!t.headline, label: t.id + ' ' + pos,
          breakdown: byCoach.map(function (b) { return b.role + ' ' + b.tier; }).join(' · ') });
      });
    });

    function agg(list) { /* K4 */
      var slots = 0, capped = 0, stack = 0, dark = 0, full = 0;
      list.forEach(function (l) {
        slots += l.slots;
        if (hasData) { stack += l.stack; capped += Math.min(l.stack, l.slots); if (l.stack === 0) dark++; if (l.coverage === 1) full++; }
      });
      return { stack: hasData ? stack : null, slots: slots, coverage: hasData && slots > 0 ? capped / slots : null,
        lanes: list.length, dark: hasData ? dark : null, full: hasData ? full : null };
    }
    var headlineIds = trees.filter(function (t) { return t.headline; }).map(function (t) { return t.id; });
    var headlineLanes = lanes.filter(function (l) { return l.headline; });
    var byTree = {}, byPosition = {}, bySide = {}, byGroup = {};
    trees.forEach(function (t) { byTree[t.id] = agg(lanes.filter(function (l) { return l.tree === t.id; })); });
    positions.forEach(function (p) { byPosition[p] = agg(headlineLanes.filter(function (l) { return l.position === p; })); });
    sides.forEach(function (s) { bySide[s.id] = agg(headlineLanes.filter(function (l) { return arr(s.positions).indexOf(l.position) >= 0; })); bySide[s.id].label = s.label; });
    trees.forEach(function (t) { var g = t.group || 'Other'; if (!byGroup[g]) byGroup[g] = agg(lanes.filter(function (l) { var tt = trees.find(function (x) { return x.id === l.tree; }); return (tt.group || 'Other') === g; })); });

    var treeOrder = {}; trees.forEach(function (t, i) { treeOrder[t.id] = i; });
    function tie(a, b) { return treeOrder[a.tree] - treeOrder[b.tree] || positions.indexOf(a.position) - positions.indexOf(b.position); }
    var gaps = [], strengths = [];
    if (hasData) {
      gaps = headlineLanes.slice().sort(function (a, b) { return a.coverage - b.coverage || tie(a, b); }).slice(0, 8);
      strengths = headlineLanes.filter(function (l) { return l.coverage > 0; }).sort(function (a, b) { return b.coverage - a.coverage || tie(a, b); }).slice(0, 5); /* K7 */
    }
    function laneRef(l) { return { tree: l.tree, position: l.position, stack: l.stack, slots: l.slots, coverage: l.coverage, band: l.band, breakdown: l.breakdown, byCoach: l.byCoach }; }

    var staff = coaches.map(function (c) {
      var total = 0;
      headlineLanes.forEach(function (l) { l.byCoach.forEach(function (b) { if (b.coachId === c.id) total += b.tier; }); });
      return { coachId: c.id, name: c.name || '', role: roleKey(c.role), roleLabel: c.role || '', tiers: total };
    });

    var headline = agg(headlineLanes), allTrees = agg(lanes);
    var lines = ['War Room KPIs — staff lane coverage'];
    if (!hasData) lines.push('No tier data — import the Crosswalk snapshot or log ability purchases.');
    else {
      lines.push('Staff lane coverage: ' + pct(headline.coverage) + ' (' + headline.stack + ' tiers / ' + headline.slots + ' slots; ' + headline.dark + ' dark, ' + headline.full + ' full of ' + headline.lanes + ' lanes)');
      sides.forEach(function (s) { lines.push(s.label + ': ' + pct(bySide[s.id].coverage)); });
      lines.push('Biggest gaps: ' + gaps.map(function (l) { return l.tree + ' ' + l.position + ' ' + l.stack + '/' + l.slots; }).join(', '));
      lines.push('Strongest lanes: ' + strengths.map(function (l) { return l.tree + ' ' + l.position + ' ' + l.stack + '/' + l.slots; }).join(', '));
    }
    lines.push('Sources: snapshot ' + (snapshotDate || 'none') + ' (' + snapshotRows + ' tier rows), ' + ledgerTiers + ' ledger tiers.');

    return {
      meta: { version: data.version || '', source: data.source || '' },
      hasData: hasData,
      sources: { snapshotDate: snapshotDate, snapshotRows: snapshotRows, ledgerTiers: ledgerTiers },
      staff: staff,
      positions: positions,
      sides: sides.map(function (s) { return { id: s.id, label: s.label, positions: arr(s.positions).slice() }; }),
      bands: bands.map(function (b) { return { id: b.id, label: b.label, min: b.min, max: b.max }; }),
      trees: trees.map(function (t) { return { id: t.id, slots: num(t.slots) || 0, headline: !!t.headline, group: t.group || '', note: t.note || '' }; }),
      lanes: lanes,
      headline: headline,
      allTrees: allTrees,
      byTree: byTree,
      byPosition: byPosition,
      bySide: bySide,
      byGroup: byGroup,
      gaps: gaps.map(laneRef),
      strengths: strengths.map(laneRef),
      headlineTrees: headlineIds,
      teamScoring: null, /* filled by compute() (part 2) */
      summaryText: lines.join('\n')
    };
  }

  /* ====================================================================== part 2
   * Team scoring (in-game vs sim), unit grades, Program Strength Index, record and points.
   * Spec: docs/KPI_MODULE_SPEC.md "Part 2". Interpretation notes:
   *  P1  normalizeKpiState: inGame entries need a YYYY-MM-DD date and numeric ovr/off/def; roster rows need a
   *      name, a pos and a numeric ovr > 0. Numbers are clamped to teamStrength.ratingRange (spec); anything
   *      else is dropped. Without `data` the range falls back to window.WAR_ROOM_KPI, then 40..99.
   *  P2  parseRatingsText rejects non-integer OVRs and (does not clamp) OVRs outside the range so the user sees them before saving.
   *      A line with no separator is also accepted as "<name words> <POS> <OVR>" (single spaces).
   *  P3  With no roster ratings every sim / unit / position figure is null (no 50-OVR empty-slot sums).
   *  P4  PSI: when part 1 has no tier data, index / positions / axes / sides are null; baselineIndex (the
   *      workbook reference, labelled as baseline) is still reported.
   *  P5  Record: a game without a result is counted in `games` and `noResult` but not in W/L/T or points.
   *      winPct = (wins + 0.5 x ties) / (wins + losses + ties). `margin` is total points for minus against;
   *      `marginPerGame` divides by scored games.
   */

  function kpiRange(data) {
    var d = obj(data);
    if (!d.teamStrength && typeof window !== 'undefined' && window.WAR_ROOM_KPI) d = window.WAR_ROOM_KPI;
    var r = obj(obj(d.teamStrength).ratingRange);
    var lo = num(r.min), hi = num(r.max);
    return { min: lo === null ? 40 : lo, max: hi === null ? 99 : hi };
  }
  function clampN(v, rg) { return Math.min(rg.max, Math.max(rg.min, v)); }
  function str(x) { return x === null || x === undefined ? '' : String(x).trim(); }
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function normalizeKpiState(raw, data) {
    var s = obj(raw), rg = kpiRange(data);
    var out = { version: 1, inGame: [], ratings: null };
    arr(s.inGame).forEach(function (e, i) {
      e = obj(e);
      var ovr = num(e.ovr), off = num(e.off), def = num(e.def), date = str(e.date);
      if (!DATE_RE.test(date) || ovr === null || off === null || def === null || ovr <= 0 || off <= 0 || def <= 0) return;
      out.inGame.push({ id: str(e.id) || 'ig-' + (i + 1), date: date, season: str(e.season), label: str(e.label),
        ovr: clampN(ovr, rg), off: clampN(off, rg), def: clampN(def, rg), note: str(e.note) });
    });
    if (s.ratings && typeof s.ratings === 'object') {
      var r = s.ratings, rows = [];
      arr(r.rows).forEach(function (x) {
        x = obj(x);
        var name = str(x.name), pos = str(x.pos), ovr = num(x.ovr);
        if (!name || !pos || ovr === null || ovr <= 0) return;
        rows.push({ name: name, pos: pos, ovr: clampN(ovr, rg) });
      });
      out.ratings = { date: DATE_RE.test(str(r.date)) ? str(r.date) : '', season: str(r.season), note: str(r.note), rows: rows };
    }
    return out;
  }

  function parseRatingsText(text, data) {
    var rg = kpiRange(data), rows = [], rejected = [];
    var cols = { name: 0, pos: 1, ovr: 2 }, headerSeen = false;
    function split(line) { return line.split(/\t|;|,|\s{2,}/).map(function (c) { return c.trim(); }); }
    String(text === null || text === undefined ? '' : text).split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim();
      if (!t || t.charAt(0) === '#') return;
      var cells = split(t).filter(function (c, k, all) { return c !== '' || k < all.length - 1; });
      if (!headerSeen && !rows.length) {
        var lower = cells.map(function (c) { return c.toLowerCase(); });
        var ni = lower.findIndex(function (c) { return c === 'player' || c === 'name'; });
        var pi = lower.findIndex(function (c) { return c === 'pos' || c === 'position'; });
        var oi = lower.findIndex(function (c) { return c === 'ovr' || c === 'overall'; });
        if (ni >= 0 || pi >= 0 || oi >= 0) {
          headerSeen = true;
          if (ni >= 0 && pi >= 0 && oi >= 0) cols = { name: ni, pos: pi, ovr: oi };
          else rejected.push({ line: i + 1, text: line, reason: 'Header needs Player, Pos and OVR columns' });
          return;
        }
      }
      if (cells.length === 1) { /* P2 single-space fallback */
        var m = /^(.+?)\s+(\S+)\s+(\d+(?:\.\d+)?)$/.exec(t);
        if (m) cells = [m[1], m[2], m[3]];
      }
      var name = cells[cols.name] || '', pos = cells[cols.pos] || '', ovrTxt = cells[cols.ovr] || '';
      if (!name || !pos || !ovrTxt) { rejected.push({ line: i + 1, text: line, reason: 'Expected Player, Pos, OVR' }); return; }
      var ovr = num(ovrTxt);
      if (ovr === null) { rejected.push({ line: i + 1, text: line, reason: 'OVR is not a number' }); return; }
      if (Math.floor(ovr) !== ovr) { rejected.push({ line: i + 1, text: line, reason: 'OVR must be a whole number' }); return; }
      if (ovr < rg.min || ovr > rg.max) { rejected.push({ line: i + 1, text: line, reason: 'OVR outside ' + rg.min + '–' + rg.max }); return; }
      rows.push({ name: name, pos: pos, ovr: ovr });
    });
    return { rows: rows, rejected: rejected };
  }

  function gradeFor(v, grades) {
    if (v === null) return null;
    var g = null;
    grades.forEach(function (x) { if (num(x.min) !== null && num(x.min) <= v && (!g || num(x.min) >= num(g.min))) g = x; });
    return g ? g.grade : null;
  }

  function teamScoring(data, st) {
    var ts = obj(data.teamStrength);
    var posDefs = arr(ts.positions), unitDefs = arr(ts.units), grades = arr(ts.grades), aliases = obj(ts.aliases);
    var emptyOvr = num(ts.emptySlotOvr) || 0, minFilled = num(ts.minFilled) || 0;
    var history = st.inGame.map(function (e, i) { return { e: e, i: i }; })
      .sort(function (a, b) { return a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i; })
      .map(function (x) { return x.e; });
    var inGame = history[0] || null;

    var rows = st.ratings ? st.ratings.rows : [];
    var byPos = {}, unmapped = [];
    posDefs.forEach(function (p) { byPos[p.pos] = []; });
    function mapPos(raw) {
      var up = String(raw).toUpperCase();
      if (aliases[up]) return aliases[up];
      var hit = posDefs.find(function (p) { return String(p.pos).toUpperCase() === up; });
      return hit ? hit.pos : null;
    }
    var counted = 0;
    rows.forEach(function (r) {
      var p = mapPos(r.pos);
      if (!p || !byPos[p]) { unmapped.push({ name: r.name, pos: r.pos }); return; }
      if (r.ovr > 0) { byPos[p].push(r.ovr); counted++; }
    });
    var has = counted > 0; /* P3 */

    var units = unitDefs.map(function (u) {
      var positions = posDefs.filter(function (p) { return p.unit === u.id; }).map(function (p) {
        var starters = num(p.starters) || 0, list = byPos[p.pos].slice().sort(function (a, b) { return b - a; });
        var top = list.slice(0, starters);
        var sum = has ? top.reduce(function (s, v) { return s + v; }, 0) + Math.max(0, starters - list.length) * emptyOvr : null;
        return { pos: p.pos, starters: starters, players: list.length, top: top, sum: sum, avg: has && starters > 0 ? sum / starters : null };
      });
      var slots = positions.reduce(function (s, p) { return s + p.starters; }, 0);
      var filled = positions.reduce(function (s, p) { return s + Math.min(p.players, p.starters); }, 0);
      var filledPct = slots > 0 ? filled / slots : null;
      var ovr = has && slots > 0 && filledPct >= minFilled ? positions.reduce(function (s, p) { return s + p.sum; }, 0) / slots : null;
      return { id: u.id, side: u.side, weight: num(u.weight) || 0, starterSlots: slots, filled: filled, filledPct: filledPct, ovr: ovr, grade: gradeFor(ovr, grades), positions: positions };
    });
    function wavg(list) {
      var g = list.filter(function (u) { return u.ovr !== null; }), w = g.reduce(function (s, u) { return s + u.weight; }, 0);
      return { v: g.length && w > 0 ? g.reduce(function (s, u) { return s + u.weight * u.ovr; }, 0) / w : null, n: g.length, of: list.length };
    }
    var team = wavg(units), off = wavg(units.filter(function (u) { return u.side === 'offense'; })), def = wavg(units.filter(function (u) { return u.side === 'defense'; }));
    var sim = { hasData: has, ovr: team.v, off: off.v, def: def.v,
      grades: { ovr: gradeFor(team.v, grades), off: gradeFor(off.v, grades), def: gradeFor(def.v, grades) },
      graded: { team: [team.n, team.of], off: [off.n, off.of], def: [def.n, def.of] },
      players: counted, ratingsDate: st.ratings ? st.ratings.date || null : null, season: st.ratings ? st.ratings.season : '', note: st.ratings ? st.ratings.note : '' };
    function diff(a, b) { return a === null || b === null || b === undefined ? null : a - b; }
    var gap = { ovr: inGame ? diff(sim.ovr, inGame.ovr) : null, off: inGame ? diff(sim.off, inGame.off) : null, def: inGame ? diff(sim.def, inGame.def) : null };
    return { inGame: inGame, inGameHistory: history, sim: sim, units: units, gap: gap, unmapped: unmapped, source: ts.source || '' };
  }

  function psiBlock(data, cov) {
    var P = obj(data.psi), trees = arr(P.trees), base = obj(P.baseline), rs = obj(P.ratingScore);
    var positions = cov.positions;
    var stackOf = {};
    cov.lanes.forEach(function (l) { stackOf[l.tree + '|' + l.position] = l.stack || 0; });
    var lanes = [], moved = [], below = [], flags = [];
    function laneScore(baseScore, added, lev, slots, bstack) { return Math.min(10, baseScore + added * lev * (10 - baseScore) / Math.max(1, slots - bstack)); }
    trees.forEach(function (t) {
      positions.forEach(function (pos) {
        var b = obj(obj(base[t.id])[pos]);
        var bstack = num(b.stack) || 0, rating = b.rating === undefined ? 'Dormant' : b.rating;
        var baseScore = rating === null ? 0 : (num(rs[rating]) || 0);
        var stackNow = stackOf[t.id + '|' + pos] || 0;
        var added = Math.max(0, stackNow - bstack), lev = num(obj(t.leverage)[pos]) || 0, slots = num(t.slots) || 0;
        var score = laneScore(baseScore, added, lev, slots, bstack), bscore = laneScore(baseScore, 0, lev, slots, bstack);
        var row = { tree: t.id, position: pos, baseStack: bstack, stackNow: stackNow, added: added, rating: rating, baseScore: bscore, score: score, weight: num(t.weight) || 0 };
        lanes.push(row);
        if (added > 0) moved.push({ tree: t.id, position: pos, baseStack: bstack, stackNow: stackNow, added: added, baseScore: bscore, score: score });
        if (stackNow < bstack) below.push({ tree: t.id, position: pos, baseStack: bstack, stackNow: stackNow });
        if (rating === null) flags.push({ tree: t.id, position: pos, baseStack: bstack, note: 'Workbook rating cell in error — scored 0' });
      });
    });
    function posScores(key) {
      return positions.map(function (pos) {
        var ls = lanes.filter(function (l) { return l.position === pos; }), w = ls.reduce(function (s, l) { return s + l.weight; }, 0);
        return { pos: pos, score: w > 0 ? ls.reduce(function (s, l) { return s + l[key] * l.weight; }, 0) / w : 0 };
      });
    }
    function mean(xs) { return xs.length ? xs.reduce(function (s, v) { return s + v; }, 0) / xs.length : null; }
    var basePos = posScores('baseScore'), nowPos = posScores('score');
    var baselineIndex = mean(basePos.map(function (p) { return p.score; }));
    var has = cov.hasData; /* P4 */
    var axes = arr(P.axes).map(function (a) {
      var ls = lanes.filter(function (l) { return arr(a.trees).indexOf(l.tree) >= 0; });
      var now = has ? mean(ls.map(function (l) { return l.score; })) : null;
      var bnow = mean(ls.map(function (l) { return l.baseScore; }));
      return { id: a.id, label: a.label, trees: arr(a.trees).slice(), now: now, baseline: bnow, target: num(a.target), gap: now === null || num(a.target) === null ? null : num(a.target) - now };
    });
    var sides = arr(P.sides).map(function (sd) {
      var ps = nowPos.filter(function (p) { return arr(sd.positions).indexOf(p.pos) >= 0; });
      var bs = basePos.filter(function (p) { return arr(sd.positions).indexOf(p.pos) >= 0; });
      return { id: sd.id, label: sd.label, positions: arr(sd.positions).slice(), score: has ? mean(ps.map(function (p) { return p.score; })) : null, baseline: mean(bs.map(function (p) { return p.score; })) };
    });
    return {
      hasData: has, index: has ? mean(nowPos.map(function (p) { return p.score; })) : null, baselineIndex: baselineIndex,
      positions: nowPos.map(function (p, i) { return { pos: p.pos, score: has ? p.score : null, baseline: basePos[i].score }; }),
      axes: axes, sides: sides, moved: has ? moved : [], below: has ? below : [], flags: flags,
      lanes: lanes.map(function (l) { return { tree: l.tree, position: l.position, baseStack: l.baseStack, stackNow: has ? l.stackNow : null, added: has ? l.added : null, rating: l.rating, baseScore: l.baseScore, score: has ? l.score : null }; }),
      source: P.source || ''
    };
  }

  function parseScore(text) {
    var m = String(text === null || text === undefined ? '' : text).match(/\d+/g);
    return m && m.length >= 2 ? [Number(m[0]), Number(m[1])] : null;
  }
  function normResult(r) {
    var t = String(r || '').trim().toLowerCase();
    if (t === 'win' || t === 'w') return 'Win';
    if (t === 'loss' || t === 'l') return 'Loss';
    if (t === 'tie' || t === 't') return 'Tie';
    return '';
  }
  function recordBlock(games) {
    var list = arr(games).filter(function (g) { return g && typeof g === 'object'; });
    var rec = { hasData: list.length > 0, games: list.length, wins: 0, losses: 0, ties: 0, noResult: 0, winPct: null, scored: 0, unscored: 0,
      pointsFor: 0, pointsAgainst: 0, ppg: null, papg: null, margin: null, marginPerGame: null, bySeason: [], recent: [] };
    var seasons = {}, rows = [];
    list.forEach(function (g, i) {
      var result = normResult(g.result), sc = parseScore(g.score), ours = null, theirs = null, why = null;
      if (result && sc) {
        var hi = Math.max(sc[0], sc[1]), lo = Math.min(sc[0], sc[1]);
        if (result === 'Win' && hi > lo) { ours = hi; theirs = lo; }
        else if (result === 'Loss' && hi > lo) { ours = lo; theirs = hi; }
        else if (result === 'Tie' && hi === lo) { ours = hi; theirs = lo; }
        else why = 'Score contradicts result';
      } else why = !result ? 'No result' : 'No score';
      var season = str(g.season) || 'Unknown';
      var S = seasons[season] || (seasons[season] = { season: season, games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 });
      S.games++;
      if (result === 'Win') { rec.wins++; S.wins++; } else if (result === 'Loss') { rec.losses++; S.losses++; } else if (result === 'Tie') { rec.ties++; S.ties++; } else rec.noResult++;
      if (ours !== null) { rec.scored++; rec.pointsFor += ours; rec.pointsAgainst += theirs; S.pointsFor += ours; S.pointsAgainst += theirs; } else rec.unscored++;
      rows.push({ i: i, date: str(g.date), season: str(g.season), opponent: str(g.opponent), result: result, ours: ours, theirs: theirs, score: str(g.score), issue: ours === null ? why : undefined, eventId: g.eventId || null });
    });
    var decided = rec.wins + rec.losses + rec.ties; /* P5 */
    rec.winPct = decided ? (rec.wins + 0.5 * rec.ties) / decided : null;
    if (rec.scored) { rec.ppg = rec.pointsFor / rec.scored; rec.papg = rec.pointsAgainst / rec.scored; rec.margin = rec.pointsFor - rec.pointsAgainst; rec.marginPerGame = rec.margin / rec.scored; }
    rec.bySeason = Object.keys(seasons).sort().map(function (k) { return seasons[k]; });
    rec.recent = rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.i - a.i; }).slice(0, 5)
      .map(function (r) { return { date: r.date, season: r.season, opponent: r.opponent, result: r.result, ours: r.ours, theirs: r.theirs, score: r.score, issue: r.issue, eventId: r.eventId }; });
    return rec;
  }

  function fmt(v, d) { return v === null || v === undefined ? '—' : (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }

  function compute(input) {
    input = obj(input);
    var data = obj(input.data);
    var model = computeCoverage(input);
    var st = normalizeKpiState(input.state, data);
    model.state = st;
    model.teamScoring = teamScoring(data, st);
    model.psi = psiBlock(data, model);
    model.record = recordBlock(obj(input.ledger).games);
    var ts = model.teamScoring, sim = ts.sim, ig = ts.inGame, rec = model.record, lines = [model.summaryText];
    lines.push('Team scoring: in-game ' + (ig ? ig.ovr + ' / ' + ig.off + ' / ' + ig.def + ' (' + ig.date + ')' : 'no screen reading') +
      '; sim ' + (sim.hasData ? fmt(sim.ovr, 2) + ' / ' + fmt(sim.off, 2) + ' / ' + fmt(sim.def, 2) + ' (' + sim.graded.team[0] + '/' + sim.graded.team[1] + ' units graded)' : 'no roster ratings') +
      (ts.gap.ovr !== null ? '; gap ' + fmt(ts.gap.ovr, 2) + ' / ' + fmt(ts.gap.off, 2) + ' / ' + fmt(ts.gap.def, 2) : ''));
    lines.push('Program Strength Index: ' + (model.psi.hasData ? fmt(model.psi.index, 2) : 'no tier data') + ' (baseline ' + fmt(model.psi.baselineIndex, 2) + ')');
    lines.push('Record: ' + (rec.hasData ? rec.wins + '–' + rec.losses + (rec.ties ? '–' + rec.ties : '') + (rec.scored ? ', ' + fmt(rec.ppg, 1) + ' – ' + fmt(rec.papg, 1) + ' per game' : '') : 'no games logged'));
    model.summaryText = lines.join('\n');
    return model;
  }

  return { compute: compute, roleKey: roleKey, normalizeKpiState: normalizeKpiState, parseRatingsText: parseRatingsText };

});
