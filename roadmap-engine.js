/* War Room — Roadmap engine (pure, no DOM, no dependencies).
 *
 * Contract: docs/ROADMAP_MODULE_SPEC.md ("Engine API", "Rules", "Model shape").
 *
 *   WarRoomRoadmapEngine.compute({ data, catalog, ledger, state, today }) -> model
 *   WarRoomRoadmapEngine.defaultState() -> state
 *
 * Browser: <script src="roadmap-engine.js"> exposes window.WarRoomRoadmapEngine.
 * Node:    require('./roadmap-engine.js') returns the same object.
 *
 * Ground rules this file enforces:
 *  - Roadmap v01 (data) governs; nothing here amends it. Conflicts are passed through flagged.
 *  - A cost of null is UNREAD: it counts as 0 in every total and is listed, never guessed.
 *  - No balance is assumed: coins/level come from the ledger or from values the user typed.
 *    When nothing is available every coin-dependent output is null (never 0).
 *  - What-if (queued ids, projected/hypothetical events) never touches actual outputs.
 *  - The ability-catalog price is unverified and only appears inside a conflict flag.
 *
 * Interpretation notes (where the spec is ambiguous the conservative reading is used):
 *  N1  Events without a recordStatus are treated as 'actual' (legacy app records predate the field).
 *  N2  coach.openingCoins must be a finite number for a ledger balance; if it is missing the balance
 *      is unknown (null) rather than assuming 0.
 *  N3  A coachAbility with status 'Removed' (and no non-removed record) overrides purchase events for
 *      ownership (respec). The purchase still counts as spend.
 *  N4  Unlock components (kind 'unlock') may be snapshot-owned through coach.crosswalkArchetypes or a
 *      perk snapshot row, regardless of the tier-only `snapshot` flag set in roadmap-data.js.
 *      Tier components need `snapshot === true`. 'ability' components (Gainz Getter) are ledger-only.
 *  N5  Only purchase events are judged; a coachAbility with no matching event is "owned at baseline".
 *  N6  An item's pivot fires when it is bought while a lower-`order` sequence item is not owned, except
 *      earlier items that are not buyable for a non-coin reason (see skipReason; gate state as of now).
 *      The Phase A pair always counts until Best Advice is owned. Skipped items are listed on the judged
 *      entry as `skipped` (e.g. ['CEO (gated)']) so the UI can show "in order given gates".
 *      Items with order null always record their own pivot (tone 'neutral' for flex after the pair,
 *      otherwise 'warn'; 'bad' whenever the pair was incomplete). A hard-blocked buy is recorded as a
 *      violation only (not also as a pivot).
 *  N7  R1: actual P falls to 0.02 only when Best Advice is actually owned. What-if P is 0.02 when the
 *      what-if run reaches Best Advice with Program Builder owned or queued before it; otherwise queued
 *      non-pair spend before the pair completes counts as diverted.
 *  N8  "Gated when picked" for actual buys uses today's gate counts (gates only go up, so a gate unmet
 *      now was unmet then) and lifetime CP = baseline + logged spend before the event (unknown = gated).
 *      The what-if R11 count is cumulative: actual gated picks + queued gated picks.
 *  N9  What-if purchase order: projected/hypothetical events (by date) first, then the queue order.
 *      Non-roadmap projected purchases only add to what-if spend.
 *  N10 unreadCount excludes components carrying an `unpriced` note (Motivator WR/OL T1); those are
 *      counted in `unpricedCount` and still excluded from totals.
 *  N11 Coin-math rows list only sequence items that are not OWNED. `cumulative` does not depend on the
 *      balance and is always filled for those rows; coinsAfter / levelsToBank / levelWhenCovered are
 *      null without a balance (levelWhenCovered also null without a level).
 *  N12 If state.coachId names a coach that no longer exists, the auto head-coach rule applies and
 *      coach.requestedMissing is set.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WarRoomRoadmapEngine = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  /* ------------------------------------------------------------------ helpers */

  var PURCHASE = 'Ability purchase';
  var LEVEL_REACHED = 'Level reached';
  var CLOSING = 'All buys are Principal (T5) decisions; re-read every price on screen at purchase.';

  function arr(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }

  /* Finite number or null. Accepts numeric strings typed by the user; '' / null / undefined -> null. */
  function num(x) {
    if (typeof x === 'number') return isFinite(x) ? x : null;
    if (typeof x === 'string' && x.trim() !== '') { var v = Number(x); return isFinite(v) ? v : null; }
    return null;
  }
  function round2(x) { return x === null || x === undefined ? x : Math.round(x * 100) / 100; }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function isActual(e) { return !e.recordStatus || e.recordStatus === 'actual'; } /* N1 */
  function absCost(e) { var v = num(e && e.coinDelta); return v === null ? null : Math.abs(v); }
  function day(s) { return s ? String(s).slice(0, 10) : ''; }
  function chrono(a, b) {
    var d = String(a.date || '').localeCompare(String(b.date || ''));
    return d || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  }
  function fmtCost(c) { return c === null || c === undefined ? 'UNREAD' : String(c); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function listNames(xs) { return xs.length ? xs.join(', ') : 'none'; }
  function priceString(p) { var v = num(p); return v === null ? String(p) : String(v); }

  function defaultState() {
    return {
      coachId: '',
      balanceMode: 'auto',
      manualLevel: null,
      manualCoins: null,
      lifetimeCPBaseline: null,
      gates: {},
      windowClosed: false,
      whatIf: []
    };
  }

  /* Normalise a possibly partial / null persisted state. Unknown what-if ids are dropped, duplicates removed. */
  function normalizeState(s, itemIds) {
    s = obj(s);
    var out = defaultState();
    out.coachId = typeof s.coachId === 'string' ? s.coachId : '';
    out.balanceMode = s.balanceMode === 'manual' ? 'manual' : 'auto';
    out.manualLevel = num(s.manualLevel);
    out.manualCoins = num(s.manualCoins);
    out.lifetimeCPBaseline = num(s.lifetimeCPBaseline);
    var g = obj(s.gates);
    Object.keys(g).forEach(function (k) { var v = num(g[k]); if (v !== null) out.gates[k] = v; });
    out.windowClosed = s.windowClosed === true;
    var seen = {};
    arr(s.whatIf).forEach(function (id) {
      if (typeof id === 'string' && itemIds[id] && !seen[id]) { seen[id] = true; out.whatIf.push(id); }
    });
    return out;
  }

  /* ------------------------------------------------------------------ compute */

  function compute(input) {
    input = obj(input);
    var data = obj(input.data);
    var catalog = arr(input.catalog);
    var L = obj(input.ledger);
    var today = typeof input.today === 'string' && input.today ? input.today.slice(0, 10) : new Date().toISOString().slice(0, 10);

    var items = arr(data.items).filter(function (it) { return it && it.id; });
    var itemsById = {};
    items.forEach(function (it) { itemsById[it.id] = it; });
    var state = normalizeState(input.state, itemsById);

    var coaches = arr(L.coaches), events = arr(L.events), coinTx = arr(L.coinTransactions);
    var coachAbilities = arr(L.coachAbilities), snapshots = arr(L.coachAbilitySnapshots);
    var cpl = num(data.coinsPerLevel);
    var approvedOn = String(data.approvedOn || '');
    var pairIds = arr(data.pairItemIds).length ? arr(data.pairItemIds) : ['pb', 'bestAdvice'];
    var pairCost = num(data.pairCost);
    var cpNeed = num(data.lifetimeCPGate);
    if (cpNeed === null) cpNeed = 200;
    var bestAdviceId = pairIds[pairIds.length - 1];
    var pbId = pairIds[0];

    function comps(it) { return arr(it && it.components); }
    function costOf(c) { return num(c.cost); }
    function isUnread(c) { return costOf(c) === null && !c.unpriced; }

    /* label -> [{item, comp}] for every roadmap component */
    var compByLabel = {};
    items.forEach(function (it) {
      comps(it).forEach(function (c) { (compByLabel[c.label] = compByLabel[c.label] || []).push({ item: it, comp: c }); });
    });

    var seqItems = items.filter(function (it) { return num(it.order) !== null; })
      .sort(function (a, b) { return num(a.order) - num(b.order); });

    /* ---------------------------------------------------------------- coach */
    var hcRe = /\bHC\b|head coach/i;
    function activeCoach(c) { return !/departed|retired/i.test(String(c.status || '')); }
    var coach = null, requestedMissing = false;
    if (state.coachId) {
      coach = coaches.find(function (c) { return c && c.id === state.coachId; }) || null;
      if (!coach) requestedMissing = true;
    }
    if (!coach) coach = coaches.find(function (c) { return c && hcRe.test(String(c.role || '').trim()) && activeCoach(c); }) || null;

    var cid = coach ? coach.id : null;
    function forCoach(e) {
      if (!coach || !e) return false;
      if (e.coachId !== undefined && e.coachId !== null && e.coachId !== '') return e.coachId === cid;
      return !!coach.name && e.coachName === coach.name;
    }
    var coachEvents = events.filter(forCoach);
    var actualPurchases = coachEvents.filter(function (e) { return e.type === PURCHASE && isActual(e); }).slice().sort(chrono);
    var whatIfEvents = coachEvents.filter(function (e) { return e.type === PURCHASE && !isActual(e); }).slice().sort(chrono);
    var coachTx = coach ? coinTx.filter(function (t) { return t && t.coachId === cid; }) : [];
    var coachCA = coach ? coachAbilities.filter(function (a) { return a && a.coachId === cid; }) : [];
    var coachSnaps = coach ? snapshots.filter(function (s) { return s && s.coachId === cid; }) : [];
    var archetypes = coach ? arr(coach.crosswalkArchetypes) : [];

    /* ---------------------------------------------------------------- balance */
    function ledgerBalance() {
      if (!coach) return { level: null, coins: null };
      var opening = num(coach.openingCoins); /* N2 */
      var txSum = coachTx.reduce(function (s, t) { return s + (num(t.amount) || 0); }, 0);
      var coins = opening === null ? null : opening + txSum;
      var lv = num(coach.level);
      coachEvents.forEach(function (e) {
        if (e.type === LEVEL_REACHED && isActual(e)) { var v = num(e.level); if (v !== null && (lv === null || v > lv)) lv = v; }
      });
      return { level: lv, coins: coins, opening: opening };
    }
    var lb = ledgerBalance();
    var balance;
    if (state.balanceMode === 'manual') {
      balance = { level: state.manualLevel, coins: state.manualCoins, source: 'manual', sourceLabel: 'Manual entry (typed from screen)' };
    } else {
      balance = { level: lb.level, coins: lb.coins, source: 'ledger', sourceLabel: 'App ledger (opening coins + coin transactions)' };
      var wb = coach && obj(coach.crosswalkWorkbookBalance);
      if (coach && lb.opening === 0 && coachTx.length === 0 && wb && num(wb.coins) !== null) {
        var latestSnap = coachSnaps.map(function (s) { return String(s.snapshotDate || ''); }).sort().pop() || null;
        balance.snapshotHint = { level: num(wb.level), coins: num(wb.coins), date: wb.date || latestSnap };
      }
    }
    if (balance.coins === null) { balance.source = 'none'; balance.sourceLabel = coach ? 'No balance recorded — enter level and coins from the screen' : 'No head-coach profile — enter level and coins from the screen'; }
    var coins = balance.coins, level = balance.level, hasBal = coins !== null;

    var logged = actualPurchases.reduce(function (s, e) { return s + (absCost(e) || 0); }, 0);
    var cpTotal = state.lifetimeCPBaseline === null ? null : state.lifetimeCPBaseline + logged;
    balance.lifetimeCP = {
      baseline: state.lifetimeCPBaseline, logged: logged, total: cpTotal, need: cpNeed,
      remaining: cpTotal === null ? null : Math.max(0, cpNeed - cpTotal), met: cpTotal !== null && cpTotal >= cpNeed, estimate: true
    };

    /* ---------------------------------------------------------------- gates */
    var gatesById = {};
    var gates = arr(data.gates).map(function (g) {
      var have = state.gates[g.id] !== undefined ? state.gates[g.id] : num(g.baseline);
      var need = num(g.need);
      var row = { id: g.id, label: g.label, have: have, need: need, met: have !== null && need !== null && have >= need, unlocks: g.unlocks || '', note: g.note || '' };
      gatesById[g.id] = row;
      return row;
    });
    gates.push({ id: 'lifetimeCP', label: 'Lifetime CP spent (estimate)', have: cpTotal, need: cpNeed, met: balance.lifetimeCP.met,
      unlocks: 'CEO', note: cpTotal === null ? 'Enter a lifetime CP baseline; logged purchases (' + logged + ') are added on top.' : 'Baseline ' + state.lifetimeCPBaseline + ' + logged ' + logged + '.', derived: true });
    function gateText(g) { return g.have + '/' + g.need + ' ' + String(g.label || '').toLowerCase(); }

    /* ---------------------------------------------------------------- ownership */
    var eventById = {};
    events.forEach(function (e) { if (e && e.id) eventById[e.id] = e; });

    /* N3: label is "removed" when every coachAbility record for it is Removed */
    function caFor(label) { return coachCA.filter(function (a) { return a.ability === label; }); }

    function ledgerOwn(label) {
      var ca = caFor(label);
      var active = ca.find(function (a) { return a.status !== 'Removed'; });
      var evs = actualPurchases.filter(function (e) { return e.ability === label; });
      if (active) {
        var ev = (active.purchaseEventId && eventById[active.purchaseEventId]) || evs[0] || null;
        var paid = ev ? absCost(ev) : num(active.cost);
        return { date: ev ? day(ev.date) : day(active.acquiredAt), paid: paid === null ? null : paid, eventId: ev ? ev.id : (active.purchaseEventId || null) };
      }
      if (evs.length && !ca.length) return { date: day(evs[0].date), paid: absCost(evs[0]), eventId: evs[0].id };
      return null;
    }
    function snapshotOwn(c) {
      if (c.kind === 'unlock') { /* N4 */
        if (archetypes.indexOf(c.archetype) >= 0) return true;
        return coachSnaps.some(function (s) { return s.recordType === 'perk' && s.ability === c.archetype; });
      }
      if (c.snapshot !== true) return false;
      return coachSnaps.some(function (s) { return s.recordType === 'tier' && s.tree === c.tree && s.lane === c.lane && num(s.tier) !== null && num(s.tier) >= c.tier; });
    }

    /* actual ownership per label: {via:'ledger'|'snapshot', date, paid, eventId} */
    var own = {};
    Object.keys(compByLabel).forEach(function (label) {
      var c = compByLabel[label][0].comp;
      var lo = coach ? ledgerOwn(label) : null;
      if (lo) { own[label] = { via: 'ledger', date: lo.date, paid: lo.paid, eventId: lo.eventId }; return; }
      if (coach && snapshotOwn(c)) own[label] = { via: 'snapshot' };
    });
    function itemOwnedActual(it) { var cs = comps(it); return cs.length > 0 && cs.every(function (c) { return !!own[c.label]; }); }
    function itemOwnedIn(set, it) { var cs = comps(it); return cs.length > 0 && cs.every(function (c) { return !!set[c.label]; }); }
    var pairSecured = !!itemsById[bestAdviceId] && itemOwnedActual(itemsById[bestAdviceId]);

    /* ---------------------------------------------------------------- judging (direction) */
    /* Baseline set: components owned before judging starts = actual ownership that is not tied to a
     * judged (post-approval) purchase event. */
    function judgedEvent(e) { return !!compByLabel[e.ability] && String(e.date || '') >= approvedOn; }
    var judgedActualEvents = actualPurchases.filter(judgedEvent);
    var judgedLabels = {};
    judgedActualEvents.forEach(function (e) { judgedLabels[e.ability] = true; });
    var baselineSet = {};
    Object.keys(own).forEach(function (label) { if (!(own[label].via === 'ledger' && judgedLabels[label])) baselineSet[label] = true; });

    /* CP spent before each actual event (all purchases, roadmap or not) for the lifetime-CP check (N8) */
    var cpBeforeById = {}, running = 0;
    actualPurchases.forEach(function (e, i) { cpBeforeById[e.id || ('#' + i)] = running; running += absCost(e) || 0; });

    var actualPicks = judgedActualEvents.map(function (e, i) {
      var cpb = state.lifetimeCPBaseline === null ? null : state.lifetimeCPBaseline + (cpBeforeById[e.id || ('#' + actualPurchases.indexOf(e))] || 0);
      return { itemId: compByLabel[e.ability][0].item.id, labels: [e.ability], date: day(e.date), createdAt: e.createdAt, cost: absCost(e), priced: (absCost(e) || 0) > 0, cpBefore: cpb, eventId: e.id || null, whatIf: false };
    });

    function pickIssue(it, labels, set, cpBefore, priced) {
      if (it.hardBlock) return 'BLOCKED';
      if (it.gate && it.gate.id && gatesById[it.gate.id] && !gatesById[it.gate.id].met) return 'GATED';
      if (it.lifetimeCPGate && (cpBefore === null || cpBefore < cpNeed)) return 'GATED';
      var req = arr(it.requires).filter(function (r) { return itemsById[r] && !itemOwnedIn(set, itemsById[r]); });
      if (req.length) return 'REQUIRES';
      if (!priced && labels.some(function (l) { var x = compByLabel[l]; return x && isUnread(x[0].comp); })) return 'UNREAD';
      return null;
    }

    /* Pivot-skip rule (ruling 2026-12-17): when judging a purchase, an earlier-order sequence item that
     * is not buyable for a reason other than coins does not make the purchase a pivot. Reasons:
     * BLOCKED (hard block), GATED (gate or lifetime CP unmet), UNREAD (an unowned component has no read
     * price), or REQUIRES where every missing prerequisite is itself skippable (e.g. Gainz Getter waiting on
     * a gated CEO). Gate and lifetime-CP state are evaluated AS OF NOW: the ledger does not record gate
     * history, and gates only increase. The Phase A pair is never skipped: Program Builder and Best Advice
     * always count as "earlier and unowned" until Best Advice is owned. Returns a short reason or null. */
    function skipReason(s, set, depth) {
      if (s.pair) return null;
      if (s.hardBlock) return 'blocked';
      var g = s.gate && s.gate.id ? gatesById[s.gate.id] : null;
      if ((g && !g.met) || (s.lifetimeCPGate && !balance.lifetimeCP.met)) return 'gated';
      if (comps(s).some(function (c) { return !set[c.label] && isUnread(c); })) return 'UNREAD price';
      var missing = arr(s.requires).filter(function (r) { return itemsById[r] && !itemOwnedIn(set, itemsById[r]); });
      if (missing.length && (depth || 0) < 5) {
        var rs = missing.map(function (r) { return skipReason(itemsById[r], set, (depth || 0) + 1); });
        if (rs.every(function (x) { return !!x; })) return 'requires ' + missing.map(function (r) { return itemsById[r].name; }).join(' + ') + ', ' + rs[0];
      }
      return null;
    }

    function judge(picks) {
      var set = {};
      Object.keys(baselineSet).forEach(function (k) { set[k] = true; });
      var res = { judged: [], pivots: [], violations: [], divertedSpend: 0, gatedPicks: 0, issues: [], bestAdviceReached: false };
      var pivotSeen = {}, violSeen = {};
      picks.forEach(function (p, idx) {
        var it = itemsById[p.itemId];
        var pairDone = pairIds.every(function (id) { return itemsById[id] && itemOwnedIn(set, itemsById[id]); });
        var issue = pickIssue(it, p.labels, set, p.cpBefore, p.priced);
        if (issue) res.gatedPicks++;
        res.issues[idx] = issue;
        var inOrder = true, pivotName = null, skipped = [];
        /* violations: requires not owned, or hard block */
        var missingReq = arr(it.requires).filter(function (r) { return itemsById[r] && !itemOwnedIn(set, itemsById[r]); });
        if (it.hardBlock || missingReq.length) {
          inOrder = false;
          if (!violSeen[it.id]) {
            violSeen[it.id] = true;
            res.violations.push({ itemId: it.id, itemName: it.name, date: p.date || null, whatIf: p.whatIf,
              reason: it.hardBlock ? 'Hard block: ' + it.name + ' is parked by the roadmap.' : it.name + ' bought before ' + missingReq.map(function (r) { return itemsById[r].name; }).join(' + ') + '.',
              requires: missingReq.map(function (r) { return itemsById[r].name; }) });
          }
        }
        /* pivots (the pair itself never pivots; hard blocks are violations only — N6) */
        if (!it.pair && !it.hardBlock && it.pivot) {
          var ord = num(it.order), earlier = [];
          var baOwned = !!itemsById[bestAdviceId] && itemOwnedIn(set, itemsById[bestAdviceId]);
          if (ord !== null) seqItems.forEach(function (s) {
            if (num(s.order) >= ord || itemOwnedIn(set, s)) return;
            if (s.pair) { if (!baOwned) earlier.push(s); return; }
            var why = skipReason(s, set);
            if (why) skipped.push(s.name + ' (' + why + ')'); else earlier.push(s);
          });
          var fire = ord === null || earlier.length > 0;
          if (fire) {
            inOrder = ord === null ? inOrder : false;
            pivotName = it.pivot.name;
            if (!pivotSeen[it.id]) {
              pivotSeen[it.id] = true;
              var beforePair = !pairDone;
              var tone, consequence = it.pivot.consequence || it.outOfOrder || '';
              if (ord === null) {
                tone = beforePair ? 'bad' : (it.flex ? 'neutral' : 'warn');
                if (it.flex && beforePair) consequence += ' Bought before the Program Builder + Best Advice pair: a draw on the draft-window bank.';
              } else {
                tone = beforePair ? 'bad' : 'warn';
                if (it.pivot.beforePair && !beforePair) consequence = 'Bought ahead of ' + earlier.map(function (s) { return s.name; }).join(', ') + ' in roadmap order.';
              }
              res.pivots.push({ name: it.pivot.name, itemId: it.id, itemName: it.name, date: p.date || null, consequence: consequence, beforePair: beforePair, tone: tone, whatIf: p.whatIf });
            }
          }
        }
        if (!it.pair && !pairDone) res.divertedSpend += p.cost || 0;
        /* Best Advice reached with Program Builder already owned/queued before it (what-if R1 ruling) */
        if (it.id === bestAdviceId && itemsById[pbId] && itemOwnedIn(set, itemsById[pbId])) res.bestAdviceReached = true;
        p.labels.forEach(function (l) { set[l] = true; });
        res.judged.push({ itemId: it.id, name: it.name, date: p.date || null, cost: p.cost, inOrder: inOrder, pivotName: pivotName, whatIf: p.whatIf, issue: issue, skipped: skipped.length ? skipped : undefined });
      });
      res.finalSet = set;
      var pairNow = pairIds.every(function (id) { return itemsById[id] && itemOwnedIn(set, itemsById[id]); });
      var toneRank = { good: 0, neutral: 1, warn: 2, bad: 3 };
      if (!res.judged.length) { res.verdict = 'Baseline — no roadmap buys logged'; res.tone = 'neutral'; }
      else if (res.violations.length) { res.verdict = 'Roadmap violation'; res.tone = 'bad'; }
      else if (res.pivots.length) {
        res.verdict = res.pivots[0].name + (res.pivots.length > 1 ? ' +' + (res.pivots.length - 1) + ' more' : '');
        res.tone = res.pivots.reduce(function (t, p) { return toneRank[p.tone] > toneRank[t] ? p.tone : t; }, 'neutral');
      } else if (pairNow) { res.verdict = 'On roadmap'; res.tone = 'good'; }
      else { res.verdict = 'Partial — in order'; res.tone = 'good'; }
      var n = res.judged.length;
      res.summary = n === 0 ? 'No roadmap purchases dated on/after ' + approvedOn + ' to judge.'
        : plural(n, 'judged buy') + '; ' + plural(res.pivots.length, 'pivot') + ', ' + plural(res.violations.length, 'violation') + '; ' + res.divertedSpend + ' coins spent outside the pair while it was incomplete.';
      return res;
    }

    var actualJ = judge(actualPicks);

    /* ---------------------------------------------------------------- what-if picks (N9) */
    var whatIfPicks = [], whatIfIssueByItem = {}, whatIfOwn = {}, whatIfSpend = 0;
    var simSet = {};
    Object.keys(actualJ.finalSet).forEach(function (k) { simSet[k] = true; });
    Object.keys(own).forEach(function (k) { simSet[k] = true; });
    var cpRun = cpTotal; /* lifetime CP at the start of the what-if run */
    var wiCoins = hasBal ? coins : null;
    function addWhatIfPick(it, labels, cost, date, createdAt, priced) {
      whatIfPicks.push({ itemId: it.id, labels: labels, date: date || null, createdAt: createdAt, cost: cost, priced: priced, cpBefore: cpRun, whatIf: true });
      labels.forEach(function (l) { simSet[l] = true; whatIfOwn[l] = true; });
      whatIfSpend += cost;
      if (cpRun !== null) cpRun += cost;
      if (wiCoins !== null) wiCoins -= cost;
    }
    var nonRoadmapWhatIf = 0;
    whatIfEvents.forEach(function (e) {
      var x = compByLabel[e.ability];
      if (!x) { var c0 = absCost(e) || 0; nonRoadmapWhatIf += c0; whatIfSpend += c0; if (wiCoins !== null) wiCoins -= c0; if (cpRun !== null) cpRun += c0; return; }
      if (simSet[e.ability]) return;
      var c = absCost(e);
      var cost = c !== null && c > 0 ? c : (costOf(x[0].comp) || 0);
      addWhatIfPick(x[0].item, [e.ability], cost, day(e.date), e.createdAt, c !== null && c > 0);
    });
    state.whatIf.forEach(function (id) {
      var it = itemsById[id];
      var labels = comps(it).map(function (c) { return c.label; }).filter(function (l) { return !simSet[l]; });
      if (!labels.length) { whatIfIssueByItem[id] = 'Already owned — no effect'; return; }
      var cost = labels.reduce(function (s, l) { return s + (costOf(compByLabel[l][0].comp) || 0); }, 0);
      addWhatIfPick(it, labels, cost, null, null, false);
    });
    var whatIfActive = whatIfPicks.length > 0 || nonRoadmapWhatIf > 0;
    var combinedJ = whatIfActive ? judge(actualPicks.concat(whatIfPicks)) : null;
    if (combinedJ) {
      /* per-item what-if issue: status at the time it was picked, then coin shortfall in queue order */
      var runCoins = hasBal ? coins - nonRoadmapWhatIf : null;
      whatIfPicks.forEach(function (p, i) {
        var issue = combinedJ.issues[actualPicks.length + i];
        if (runCoins !== null) runCoins -= p.cost;
        var txt = null;
        if (issue === 'BLOCKED') txt = 'Blocked when picked';
        else if (issue === 'GATED') txt = 'Gated when picked';
        else if (issue === 'REQUIRES') txt = 'Required item not owned when picked';
        else if (issue === 'UNREAD') txt = 'Price UNREAD — counted as 0';
        else if (runCoins !== null && runCoins < 0) txt = 'Short ' + (-runCoins) + ' coins at this point in the queue';
        else if (runCoins === null) txt = 'No balance — affordability unknown';
        if (txt && !whatIfIssueByItem[p.itemId]) whatIfIssueByItem[p.itemId] = txt;
      });
    }

    /* ---------------------------------------------------------------- items */
    var statusById = {};
    var itemModels = items.map(function (it) {
      var cs = comps(it);
      var components = cs.map(function (c) {
        var o = own[c.label];
        var m = { label: c.label, cost: costOf(c), owned: o ? o.via : false, whatIf: !o && !!whatIfOwn[c.label] };
        if (o && o.via === 'ledger') { m.date = o.date || null; m.paid = o.paid; }
        if (c.unpriced) m.unpriced = c.unpriced;
        return m;
      });
      var ownedCount = components.filter(function (c) { return c.owned; }).length;
      var unowned = cs.filter(function (c) { return !own[c.label]; });
      var remainingCost = unowned.reduce(function (s, c) { return s + (costOf(c) || 0); }, 0);
      var unreadCount = unowned.filter(isUnread).length;
      var unpricedCount = unowned.filter(function (c) { return costOf(c) === null && c.unpriced; }).length;
      var paid = cs.reduce(function (s, c) { var o = own[c.label]; return s + (o && o.via === 'ledger' && o.paid ? o.paid : 0); }, 0);
      var gate = it.gate && it.gate.id && gatesById[it.gate.id] ? gatesById[it.gate.id] : null;
      return { src: it, m: {
        id: it.id, order: num(it.order), phase: it.phase, name: it.name, type: it.type || '', cost: it.cost === undefined ? null : it.cost,
        priceNote: it.priceNote || '', effect: it.effect || '', outOfOrder: it.outOfOrder || '',
        conditional: it.conditional || undefined, flex: it.flex || undefined, hardBlock: it.hardBlock || undefined,
        requiresNote: it.requiresNote || undefined, pair: !!it.pair,
        status: null, partial: ownedCount > 0 && ownedCount < cs.length, statusText: '', blockers: [], components: components,
        ownedCount: ownedCount, totalCount: cs.length, remainingCost: remainingCost, unreadCount: unreadCount, unpricedCount: unpricedCount, paid: paid,
        gate: gate ? { id: gate.id, label: gate.label, have: gate.have, need: gate.need, met: gate.met } : undefined,
        cumulative: null, coinsAfter: null, levelsToBank: null, levelWhenCovered: null,
        whatIf: state.whatIf.indexOf(it.id) >= 0 || cs.some(function (c) { return !own[c.label] && whatIfOwn[c.label]; }),
        whatIfIssue: whatIfIssueByItem[it.id] || undefined,
        risks: arr(it.risks)
      } };
    });
    /* pass 1: OWNED; pass 2: the rest (REQUIRES needs owned status of other items) */
    itemModels.forEach(function (x) { if (x.m.totalCount > 0 && x.m.ownedCount === x.m.totalCount) statusById[x.m.id] = 'OWNED'; });
    itemModels.forEach(function (x) {
      var it = x.src, m = x.m, b = m.blockers;
      if (statusById[m.id] === 'OWNED') { m.status = 'OWNED'; m.statusText = 'Owned'; return; }
      if (it.hardBlock) b.push('Hard block: ' + (it.outOfOrder || 'parked by the roadmap'));
      if (m.gate && !m.gate.met) b.push('Gate: ' + gateText(m.gate) + (it.gate && gatesById[it.gate.id] && gatesById[it.gate.id].unlocks ? ' (unlocks ' + gatesById[it.gate.id].unlocks + ')' : ''));
      var cpUnmet = it.lifetimeCPGate && !balance.lifetimeCP.met;
      if (cpUnmet) b.push(cpTotal === null ? 'Lifetime CP unknown — enter a baseline (need ' + cpNeed + ')' : 'Lifetime CP ' + cpTotal + '/' + cpNeed + ' (estimate)');
      var req = arr(it.requires).filter(function (r) { return itemsById[r] && statusById[r] !== 'OWNED'; });
      req.forEach(function (r) { b.push('Requires ' + itemsById[r].name); });
      var unreadLabels = comps(it).filter(function (c) { return !own[c.label] && isUnread(c); }).map(function (c) { return c.label; });
      unreadLabels.forEach(function (l) { b.push('UNREAD price: ' + l + ' — read on screen'); });
      var st;
      if (it.hardBlock) st = 'BLOCKED';
      else if ((m.gate && !m.gate.met) || cpUnmet) st = 'GATED';
      else if (req.length) st = 'REQUIRES';
      else if (unreadLabels.length) st = 'UNREAD';
      else if (!hasBal) st = 'NOBALANCE';
      else st = coins >= m.remainingCost ? 'READY' : 'SHORT';
      m.status = st;
      statusById[m.id] = st;
      var t = {
        BLOCKED: 'Blocked', GATED: 'Gated', REQUIRES: 'Requires ' + req.map(function (r) { return itemsById[r].name; }).join(' + '),
        UNREAD: 'UNREAD — read price on screen', NOBALANCE: 'Enter balance', READY: 'Ready — ' + m.remainingCost + ' coins covered',
        SHORT: 'Short ' + (hasBal ? m.remainingCost - coins : 0) + ' coins'
      }[st];
      if (st === 'GATED') {
        var gp = [];
        if (m.gate && !m.gate.met) gp.push(gateText(m.gate));
        if (cpUnmet) gp.push(cpTotal === null ? 'lifetime CP unknown' : 'lifetime CP ' + cpTotal + '/' + cpNeed);
        t = 'Gated — ' + gp.join('; ');
      }
      m.statusText = (m.partial ? 'Partial (' + m.ownedCount + '/' + m.totalCount + ') — ' : '') + t;
    });
    var itemM = {};
    itemModels.forEach(function (x) { itemM[x.m.id] = x.m; });

    /* judged info on items (first actual judged event per item) */
    actualJ.judged.forEach(function (j, idx) {
      var m = itemM[j.itemId];
      if (m && !m.judged) m.judged = { index: idx + 1, date: j.date, inOrder: j.inOrder, pivotName: j.pivotName || undefined, skipped: j.skipped };
    });

    /* ---------------------------------------------------------------- coin math (N11) */
    var cumulative = 0, rows = [], sequenceTotal = 0, unreadExcluded = [];
    seqItems.forEach(function (it) {
      var m = itemM[it.id];
      sequenceTotal += comps(it).reduce(function (s, c) { return s + (costOf(c) || 0); }, 0);
      if (m.status === 'OWNED') return;
      cumulative += m.remainingCost;
      m.cumulative = cumulative;
      if (hasBal) {
        m.coinsAfter = coins - cumulative;
        m.levelsToBank = cpl && cpl > 0 ? Math.max(0, Math.ceil(-m.coinsAfter / cpl)) : null;
        m.levelWhenCovered = level !== null && m.levelsToBank !== null ? level + m.levelsToBank : null;
      }
      rows.push(it.id);
      if (m.unreadCount) unreadExcluded.push(it.name);
      if (m.unpricedCount) unreadExcluded.push(it.name + ' — ' + plural(m.unpricedCount, 'tier') + ' not priced in roadmap');
    });
    var coinMath = { sequenceTotal: sequenceTotal, remainingTotal: cumulative, unreadExcluded: unreadExcluded, rows: rows };

    /* ---------------------------------------------------------------- window */
    var pairRemaining = pairIds.reduce(function (s, id) { return s + (itemM[id] ? itemM[id].remainingCost : 0); }, 0);
    var pbGate = itemsById[pbId] && itemsById[pbId].gate ? gatesById[itemsById[pbId].gate.id] : null;
    var gateMet = statusById[pbId] === 'OWNED' || !pbGate || pbGate.met;
    var win = { status: null, text: '', pairCost: pairCost, pairRemaining: pairRemaining, coinsShort: null, levelsToBank: null,
      gateMet: gateMet, closed: state.windowClosed, divertedSpend: actualJ.divertedSpend };
    if (hasBal) { win.coinsShort = Math.max(0, pairRemaining - coins); win.levelsToBank = cpl && cpl > 0 ? Math.ceil(win.coinsShort / cpl) : null; }
    if (pairSecured) { win.status = 'secured'; win.coinsShort = hasBal ? 0 : null; win.levelsToBank = hasBal ? 0 : null; win.text = 'Secured — Best Advice owned; 3rd–7th round draft declarations are retained.'; }
    else if (state.windowClosed) win.text = (win.status = 'missed', 'Missed — draft declarations processed without Best Advice. The 2028 depth is the cost.');
    else if (!hasBal) win.text = (win.status = 'unknown', 'Unknown — enter a balance to check the ' + pairRemaining + '-coin pair remainder.');
    else if (coins >= pairRemaining) {
      win.status = 'funded';
      win.text = 'Funded — ' + coins + ' coins cover the ' + pairRemaining + ' still needed for Program Builder + Best Advice.' + (gateMet ? '' : ' Program Builder gate still unmet: ' + gateText(pbGate) + '.');
    } else {
      win.status = 'short';
      win.text = 'Short — ' + win.coinsShort + ' coins short of the ' + pairRemaining + ' still needed; bank ' + plural(win.levelsToBank || 0, 'level') + ' before declarations process after the title game.' + (gateMet ? '' : ' Gate: ' + gateText(pbGate) + '.');
    }

    /* ---------------------------------------------------------------- phases */
    var loopParts = [];
    arr(data.phases).forEach(function (ph) {
      if (arr(ph.loop).length) {
        loopParts = arr(ph.loop).map(function (id) { return { name: itemsById[id] ? itemsById[id].name : id, live: statusById[id] === 'OWNED' }; });
        if (ph.loopGate && gatesById[ph.loopGate]) loopParts.push({ name: 'Elite Recruiter (' + gateText(gatesById[ph.loopGate]) + ')', live: gatesById[ph.loopGate].met });
      }
    });
    var activeFound = false;
    var phases = arr(data.phases).map(function (ph) {
      var ids = items.filter(function (it) { return it.phase === ph.id; })
        .sort(function (a, b) { return (num(a.order) === null ? 999 : num(a.order)) - (num(b.order) === null ? 999 : num(b.order)); })
        .map(function (it) { return it.id; });
      var owned, total;
      if (arr(ph.loop).length && !ids.length) { owned = loopParts.filter(function (p) { return p.live; }).length; total = loopParts.length; }
      else { owned = ids.filter(function (id) { return statusById[id] === 'OWNED'; }).length; total = ids.length; }
      var st;
      if (total > 0 && owned === total) st = 'done';
      else if (!activeFound) { st = 'active'; activeFound = true; }
      else if (ids.length && ids.every(function (id) { return ['OWNED', 'BLOCKED', 'GATED', 'REQUIRES'].indexOf(statusById[id]) >= 0; })) st = 'blocked';
      else st = 'upcoming';
      return { id: ph.id, title: ph.title, window: ph.window, trigger: ph.trigger, goal: ph.goal, items: ids, owned: owned, total: total, status: st };
    });

    /* ---------------------------------------------------------------- next buy */
    var recut = seqItems.filter(function (it) { return statusById[it.id] !== 'OWNED'; }).map(function (it) { return it.id; });
    var timingCritical = !pairSecured && !state.windowClosed;
    if (timingCritical) { /* pair always first */
      var pairLeft = pairIds.filter(function (id) { return recut.indexOf(id) >= 0; });
      recut = pairLeft.concat(recut.filter(function (id) { return pairLeft.indexOf(id) < 0; }));
    }
    var next = { nextInOrder: recut.length ? seqItems.filter(function (it) { return statusById[it.id] !== 'OWNED'; })[0].id : null,
      firstBuyable: recut.find(function (id) { return statusById[id] === 'READY'; }) || null, recut: recut, timingCritical: timingCritical };

    /* ---------------------------------------------------------------- risk radar */
    var rc = obj(data.riskClamp);
    var pMin = num(rc.min) === null ? 0.02 : num(rc.min), pMax = num(rc.max) === null ? 0.95 : num(rc.max);
    var tierRe = /^(.+?) · (.+?) · T(\d+) — /;
    function laneTier(tree, lane, extraLabels) {
      var best = 0;
      function fromLabel(l) {
        if (!l || l.indexOf('· Elite ·') >= 0) return;
        var mt = tierRe.exec(l);
        if (mt && mt[1] === tree && mt[2] === lane) best = Math.max(best, Number(mt[3]));
      }
      coachCA.forEach(function (a) { if (a.status !== 'Removed') fromLabel(a.ability); });
      actualPurchases.forEach(function (e) { var ca = caFor(e.ability); if (!ca.length || ca.some(function (a) { return a.status !== 'Removed'; })) fromLabel(e.ability); });
      coachSnaps.forEach(function (s) { if (s.recordType === 'tier' && s.tree === tree && s.lane === lane && num(s.tier) !== null) best = Math.max(best, num(s.tier)); });
      (extraLabels || []).forEach(fromLabel);
      return best;
    }
    var whatIfLabels = Object.keys(whatIfOwn).concat(whatIfEvents.map(function (e) { return e.ability; }));
    var coinsAfterWhatIf = hasBal ? coins - whatIfSpend : null;

    var riskRows = arr(data.risks).map(function (r) {
      var d = obj(r.driver), base = num(r.baseDriver) || 0, swing = num(r.swing) || 0, startP = num(r.startP) || 0, impact = num(r.impact) || 0;
      function P(driver) { return clamp(startP + swing * (driver - base), pMin, pMax); }
      var pA, pW, realized = false, unknown = false, detail = '';
      if (d.type === 'pairBank') {
        if (pairSecured) { pA = pW = 0.02; detail = 'Best Advice owned.'; }
        else if (state.windowClosed) { pA = pW = 0.95; realized = true; detail = 'Declarations processed without Best Advice.'; }
        else {
          var pc = pairCost || 1;
          pA = P(Math.min(1, actualJ.divertedSpend / pc));
          /* What-if ruling: Best Advice reached in the queue (Program Builder owned or queued before it) -> 0.02
           * for the what-if only. Otherwise queued non-pair spend before the pair completes counts as diverted. */
          if (combinedJ && combinedJ.bestAdviceReached) pW = 0.02;
          else pW = P(Math.min(1, (combinedJ ? combinedJ.divertedSpend : actualJ.divertedSpend) / pc));
          detail = actualJ.divertedSpend + ' coins diverted outside the pair' + (combinedJ ? '; ' + combinedJ.divertedSpend + ' with the what-if queue' : '') + '.';
        }
      } else if (d.type === 'laneCoverage') {
        var slots = num(d.slots) || 1, hb = num(d.hcBaseTier) || 0;
        var tA = laneTier(d.tree, d.lane), tW = laneTier(d.tree, d.lane, whatIfLabels);
        pA = P(base - Math.max(0, tA - hb) / slots);
        pW = P(base - Math.max(0, tW - hb) / slots);
        var lanePart = 'HC ' + d.tree + ' ' + d.lane;
        detail = tA <= hb
          ? 'Ledger shows ' + lanePart + ' tier ' + tA + '; radar baseline assumes tier ' + hb + ' (no change applied).'
          : lanePart + ' tier ' + tA + ' vs radar baseline tier ' + hb + ' (+' + plural(tA - hb, 'tier') + ').';
        if (tW !== tA) detail += ' What-if: tier ' + tW + (tW > hb ? ' (+' + plural(tW - hb, 'tier') + ').' : ' (no change applied).');
      } else if (d.type === 'itemOwned') {
        var it = itemsById[d.itemId], cs = comps(it), v = num(d.value) || 0, tot = cs.length || 1;
        var oA = cs.filter(function (c) { return own[c.label]; }).length;
        var oW = cs.filter(function (c) { return own[c.label] || whatIfOwn[c.label]; }).length;
        pA = P(v * oA / tot); pW = P(v * oW / tot);
        detail = (it ? it.name : d.itemId) + ': ' + oA + '/' + cs.length + ' owned' + (oW !== oA ? ' (what-if ' + oW + ')' : '') + '.';
      } else if (d.type === 'bankDeficit') {
        var div = num(d.divisor) || 1;
        if (!hasBal) { unknown = true; pA = pW = P(0); detail = 'No balance — deficit unknown.'; }
        else {
          pA = P(Math.min(1, Math.max(0, -coins) / div));
          pW = P(Math.min(1, Math.max(0, -coinsAfterWhatIf) / div));
          detail = 'Coins ' + coins + '; after what-if ' + coinsAfterWhatIf + '.';
        }
      } else if (d.type === 'gatedPicks') {
        var dv = num(d.divisor) || 1;
        var cA = actualJ.gatedPicks, cW = combinedJ ? combinedJ.gatedPicks : cA;
        pA = P(Math.min(1, cA / dv)); pW = P(Math.min(1, cW / dv));
        detail = plural(cA, 'gated/blocked/unpriced pick') + (combinedJ ? '; ' + cW + ' with the what-if queue' : '') + '.';
      } else { pA = pW = P(base); }
      var pB = clamp(startP, pMin, pMax);
      var row = { id: r.id, name: r.name, lane: r.lane || null, impact: impact, startP: startP,
        pActual: round2(pA), pWhatIf: round2(pW), expBase: round2(pB * impact), expActual: round2(pA * impact), expWhatIf: round2(pW * impact),
        level: pA * impact < 1 ? 'low' : (pA * impact < 2.5 ? 'med' : 'high'), why: r.why || '', detail: detail,
        _b: pB * impact, _a: pA * impact, _w: pW * impact };
      if (realized) row.realized = true;
      if (unknown) row.unknown = true;
      return row;
    });
    function sum(k) { return riskRows.reduce(function (s, r) { return s + r[k]; }, 0); }
    var bT = sum('_b'), aT = sum('_a'), wT = sum('_w');
    var topRow = riskRows.reduce(function (t, r) { return !t || r._a > t._a ? r : t; }, null);
    riskRows.forEach(function (r) { delete r._b; delete r._a; delete r._w; });
    var risk = { baseTotal: round2(bT), actualTotal: round2(aT), whatIfTotal: round2(wT), deltaActual: round2(aT - bT), deltaWhatIf: round2(wT - bT),
      top: topRow ? { id: topRow.id, name: topRow.name, exposure: topRow.expActual } : null, rows: riskRows };

    /* ---------------------------------------------------------------- exposure */
    var exposure = {
      coins: coins, pairRemaining: pairRemaining, coinsShortForPair: pairSecured ? (hasBal ? 0 : null) : win.coinsShort,
      divertedSpend: actualJ.divertedSpend, loggedSpend: logged, whatIfSpend: whatIfSpend,
      coinsAfterWhatIf: coinsAfterWhatIf, deficit: hasBal ? Math.max(0, -coinsAfterWhatIf) : null,
      unreadItems: itemModels.filter(function (x) { return x.m.unreadCount > 0; }).map(function (x) { return x.m.name; }),
      gatedItems: itemModels.filter(function (x) { return x.m.status === 'GATED'; }).map(function (x) {
        return { name: x.m.name, gate: x.m.blockers.filter(function (s) { return /^Gate|^Lifetime/.test(s); }).join('; ') };
      }),
      blockedItems: itemModels.filter(function (x) { return x.m.status === 'BLOCKED'; }).map(function (x) { return x.m.name; }),
      phaseELoop: { live: loopParts.filter(function (p) { return p.live; }).length, of: loopParts.length || 4, parts: loopParts }
    };

    /* ---------------------------------------------------------------- conflicts */
    var ledgerOnly = coach ? lb : null;
    var conflicts = arr(data.conflicts).map(function (c) {
      var values = arr(c.values).map(function (v) { return [v[0], v[1]]; });
      if (c.catalogLabel) {
        var cat = catalog.find(function (a) { return a && a.label === c.catalogLabel; });
        var rm = compByLabel[c.catalogLabel] ? costOf(compByLabel[c.catalogLabel][0].comp) : null;
        if (cat && cat.price !== undefined && cat.price !== null && cat.price !== '' && num(cat.price) !== rm) values.push(['App ability catalog (unverified)', priceString(cat.price)]);
      }
      if (c.id === 'state' && ledgerOnly) {
        values.push(['App ledger (live, ' + (coach.name || 'coach') + ')', 'L' + (ledgerOnly.level === null ? '?' : ledgerOnly.level) + ' · ' + (ledgerOnly.coins === null ? 'coins not recorded' : ledgerOnly.coins + ' coins')]);
      }
      return { id: c.id, topic: c.topic, values: values, handling: c.handling || '', status: 'FLAGGED — not applied' };
    });

    /* ---------------------------------------------------------------- xp events */
    var xpEvents = arr(data.xpEvents).map(function (x) {
      var live = x.owned === true || (!!x.needsItem && statusById[x.needsItem] === 'OWNED');
      return { event: x.event, xp: x.xp === undefined ? null : x.xp, owner: x.owner || '', live: live, note: x.note || '', coordinatorOnly: !!x.coordinatorOnly };
    });

    /* ---------------------------------------------------------------- direction model */
    function dirModel(j) {
      if (!j) return null;
      var baselineOwned = itemModels.filter(function (x) { return comps(x.src).some(function (c) { return baselineSet[c.label]; }); }).map(function (x) { return x.m.name; });
      return { verdict: j.verdict, tone: j.tone, summary: j.summary, pivots: j.pivots, violations: j.violations, baselineOwned: baselineOwned,
        judged: j.judged.map(function (x) { return { itemId: x.itemId, name: x.name, date: x.date, cost: x.cost, inOrder: x.inOrder, whatIf: x.whatIf, pivotName: x.pivotName || undefined, issue: x.issue || undefined, skipped: x.skipped }; }),
        divertedSpend: j.divertedSpend, gatedPicks: j.gatedPicks };
    }
    var direction = { actual: dirModel(actualJ), whatIf: dirModel(combinedJ) };

    /* ---------------------------------------------------------------- findings / recommendations */
    var findings = [];
    var coachLabel = coach ? (coach.name || 'Coach') + (coach.role ? ' (' + coach.role + ')' : '') : null;
    if (!coach) findings.push('No head-coach profile found in the ledger' + (requestedMissing ? ' (the selected coach no longer exists)' : '') + '.');
    findings.push(hasBal ? 'Balance: ' + (level === null ? 'level not recorded' : 'L' + level) + ' · ' + coins + ' coins — ' + balance.sourceLabel + '.'
      : 'Balance unknown — ' + balance.sourceLabel + '. Coin-dependent outputs are withheld.');
    if (balance.snapshotHint) findings.push('Ledger shows opening coins 0 with no coin transactions; the Crosswalk snapshot reports L' + balance.snapshotHint.level + ' · ' + balance.snapshotHint.coins + ' coins' + (balance.snapshotHint.date ? ' (' + balance.snapshotHint.date + ')' : '') + '. Not applied.');
    var ownedNames = itemModels.filter(function (x) { return x.m.status === 'OWNED'; }).map(function (x) { return x.m.name; });
    var partialNames = itemModels.filter(function (x) { return x.m.partial; }).map(function (x) { return x.m.name + ' (' + x.m.ownedCount + '/' + x.m.totalCount + ')'; });
    findings.push('Roadmap items owned: ' + listNames(ownedNames) + (partialNames.length ? '; partial: ' + partialNames.join(', ') : '') + '.');
    findings.push('Direction: ' + actualJ.verdict + ' — ' + actualJ.summary);
    if (actualJ.violations.length) findings.push('Violations: ' + actualJ.violations.map(function (v) { return v.reason; }).join(' '));
    findings.push('Draft-retention window: ' + win.text);
    if (risk.top) findings.push('Top live risk: ' + risk.top.id + ' ' + risk.top.name + ' — exposure ' + risk.top.exposure + '. Total exposure ' + risk.baseTotal + ' baseline → ' + risk.actualTotal + ' actual' + (combinedJ ? ' → ' + risk.whatIfTotal + ' what-if' : '') + '.');
    if (exposure.unreadItems.length) findings.push('UNREAD prices (counted as 0, excluded from totals): ' + exposure.unreadItems.join(', ') + '.');
    findings.push('Remaining roadmap sequence: ' + coinMath.remainingTotal + ' coins of ' + coinMath.sequenceTotal + ' (priced components only).');
    findings.push(plural(conflicts.length, 'source conflict') + ' flagged, none applied.');

    var recs = [];
    if (!hasBal) recs.push('Enter the head coach\'s level and coins from the screen (or switch to manual) to unlock coin math.');
    if (state.lifetimeCPBaseline === null) recs.push('Enter a lifetime CP estimate to evaluate the CEO ' + cpNeed + ' CP gate.');
    if (win.status === 'missed') recs.push('The draft-retention window has closed without Best Advice; the roadmap continues in order from here.');
    else if (timingCritical) recs.push('Timing-critical: Program Builder + Best Advice (' + pairRemaining + ' remaining) need to be owned before draft declarations process after the title game.');
    function recFor(id, prefix) {
      var m = itemM[id], parts = [];
      if (m.gate && !m.gate.met) parts.push('gate ' + gateText(m.gate));
      m.blockers.forEach(function (s) { if (!/^Gate:/.test(s)) parts.push(s.charAt(0).toLowerCase() + s.slice(1)); });
      if (hasBal && m.status !== 'BLOCKED') {
        var short = Math.max(0, m.remainingCost - coins);
        parts.push(short > 0 ? short + ' coins short, bank ' + plural(cpl ? Math.ceil(short / cpl) : 0, 'level') : 'covered by the current ' + coins + ' coins');
      } else if (!hasBal) parts.push('balance unknown');
      var costTxt = m.unreadCount ? (m.remainingCost ? m.remainingCost + ' + UNREAD' : 'UNREAD') : String(m.remainingCost);
      return prefix + m.name + ' (' + costTxt + ')' + (parts.length ? ' — ' + parts.join('; ') : '') + '.';
    }
    if (next.nextInOrder) recs.push(recFor(next.nextInOrder, 'Next in roadmap order: '));
    else recs.push('Roadmap sequence complete; Flex and conditional items remain options.');
    if (next.firstBuyable && next.firstBuyable !== next.nextInOrder) {
      var fb = itemsById[next.firstBuyable];
      recs.push('First item buyable now in roadmap order: ' + fb.name + ' (' + itemM[fb.id].remainingCost + ')' + (fb.pivot && !fb.pair ? ' — buying it ahead of ' + itemsById[next.nextInOrder].name + ' would be the "' + fb.pivot.name + '": ' + fb.pivot.consequence : '') + '.');
    }
    if (exposure.unreadItems.length) recs.push('Read on screen before deciding: ' + exposure.unreadItems.join(', ') + '.');
    if (combinedJ && combinedJ.verdict !== actualJ.verdict) recs.push('The what-if queue would change the direction verdict to "' + combinedJ.verdict + '".');
    recs.push(CLOSING);

    /* ---------------------------------------------------------------- summary text */
    var lines = [];
    lines.push((data.title || 'Roadmap') + ' — status ' + today);
    lines.push('Coach: ' + (coachLabel || 'none found'));
    lines.push('Balance: ' + (hasBal ? (level === null ? 'L?' : 'L' + level) + ' · ' + coins + ' coins (' + balance.source + ')' : 'unknown — enter from screen'));
    lines.push('Lifetime CP: ' + (cpTotal === null ? 'baseline not entered; logged ' + logged : cpTotal + '/' + cpNeed + ' (estimate)'));
    lines.push('Direction: ' + actualJ.verdict + (combinedJ ? ' | what-if: ' + combinedJ.verdict : ''));
    lines.push('Draft-retention window: ' + win.text);
    lines.push('Next in roadmap order: ' + (next.nextInOrder ? itemsById[next.nextInOrder].name + ' (' + itemM[next.nextInOrder].statusText + ')' : 'none'));
    lines.push('Risk exposure: baseline ' + risk.baseTotal + ' → actual ' + risk.actualTotal + (combinedJ ? ' → what-if ' + risk.whatIfTotal : '') + (risk.top ? '; top ' + risk.top.id + ' (' + risk.top.exposure + ')' : ''));
    lines.push('Remaining sequence: ' + coinMath.remainingTotal + ' coins' + (unreadExcluded.length ? '; excluded UNREAD: ' + unreadExcluded.join(', ') : ''));
    lines.push('Findings:');
    findings.forEach(function (f) { lines.push('- ' + f); });
    lines.push('Recommendations:');
    recs.forEach(function (r) { lines.push('- ' + r); });
    lines.push('Conflicts flagged (not applied): ' + conflicts.map(function (c) { return c.topic; }).join('; '));

    return {
      meta: { version: data.version || '', title: data.title || '', approvedOn: approvedOn, approvedBy: data.approvedBy || '', coinsPerLevel: cpl, sources: arr(data.sources), today: today },
      state: state,
      coach: { found: !!coach, id: coach ? coach.id : null, name: coach ? coach.name || '' : null, role: coach ? coach.role || '' : null, requestedMissing: requestedMissing || undefined },
      balance: balance,
      gates: gates,
      window: win,
      phases: phases,
      items: itemModels.map(function (x) { return x.m; }),
      coinMath: coinMath,
      direction: direction,
      next: next,
      risk: risk,
      exposure: exposure,
      conflicts: conflicts,
      xpEvents: xpEvents,
      findings: findings,
      recommendations: recs,
      summaryText: lines.join('\n')
    };
  }

  return { compute: compute, defaultState: defaultState, normalizeState: function (s, data) {
    var ids = {}; arr(obj(data).items).forEach(function (it) { if (it && it.id) ids[it.id] = true; }); return normalizeState(s, ids);
  } };
});
