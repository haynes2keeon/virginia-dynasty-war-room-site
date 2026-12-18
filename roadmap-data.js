/* Virginia Dynasty — Roadmap v01 governing data for the War Room roadmap module.
 *
 * SOURCE RULES (locked by roadmap v01, approved by K. D. Haynes 2026-12-11):
 *  - Roadmap v01 is the controlling document. This file transcribes it; it does not amend it.
 *  - Prices are screen-verified only. A price of null means UNREAD: it is flagged and excluded from totals.
 *  - Every price is re-read on screen at purchase time. The cost recorded on an actual purchase event wins.
 *  - Findings and recommendations are kept apart. All buys remain Principal (T5) decisions.
 *  - Anything that disagrees with the roadmap is listed under `conflicts` and is NOT applied.
 *
 * Code only: no dynasty save data (balances, events, players) lives in this file.
 */
(function (root) {
  'use strict';

  var T = function (label, tree, lane, tier, cost, extra) {
    /* snapshot: true = ownership may also be read from the Crosswalk snapshot (tree + lane + tier >= this tier). */
    var c = { label: label, kind: 'tier', tree: tree, lane: lane, tier: tier, cost: cost, snapshot: ['Recruiter', 'Motivator', 'Strategist'].indexOf(tree) >= 0 };
    if (extra) for (var k in extra) c[k] = extra[k];
    return c;
  };
  var U = function (label, archetype, cost, extra) {
    var c = { label: label, kind: 'unlock', archetype: archetype, cost: cost };
    if (extra) for (var k in extra) c[k] = extra[k];
    return c;
  };

  var DATA = {
    version: 'v01',
    title: 'Virginia Dynasty — Handoff & Architectural Roadmap v01',
    approvedBy: 'K. D. Haynes',
    approvedOn: '2026-12-11',
    coachRole: 'HC',
    coachName: 'Kent Jones',
    coinsPerLevel: 10,
    lifetimeCPGate: 200,
    pairItemIds: ['pb', 'bestAdvice'],
    pairCost: 46,

    sources: [
      { id: 'roadmap', label: 'Roadmap v01 (approved 2026-12-11) — controlling document' },
      { id: 'buys', label: 'War Room Ledger workbook · Buys / Coin Math / Events / Risk Radar sheets — working ledger, subordinate to the roadmap' },
      { id: 'cfblabs', label: 'CFB Labs coach ability database', url: 'https://www.cfblabs.com/cfb-26/coach-ability-descriptions' },
      { id: 'ea', label: 'EA Sports College Football 26 Dynasty deep dive', url: 'https://www.ea.com/games/ea-sports-college-football/college-football-26/news/cfb26-campus-huddle-dynasty-deep-dive' }
    ],

    phases: [
      { id: 'A', title: 'Championship weekend', window: '2027 title run', trigger: 'Playoff win #5 unlocks Program Builder (30).',
        goal: 'Buy Program Builder + Best Advice (46 coins) before the title game ends: draft declarations process immediately after the natty. Then CEO once natty #2 and 200 lifetime CP are met.' },
      { id: 'B', title: 'Development engine', window: 'Post-season 2027 to early 2028', trigger: 'Phase A pair secured.',
        goal: 'Motivator unlock, the LB development triangle, Talent Developer (read price first), and the corner rebuild.' },
      { id: 'C', title: 'Scheme depth', window: '2028 season', trigger: 'Motivator owned; Scheme Guru already owned (dormant).',
        goal: 'Activate Scheme Guru Pass Game Defense, Master Motivator LB tiers, first CEO tier (Gainz Getter).' },
      { id: 'D', title: 'The 2028 project', window: '2028 class arriving', trigger: 'Motivator owned.',
        goal: 'Close the offensive development gap (Motivator WR/OL), featured RB, QB succession.' },
      { id: 'E', title: 'Self-funding loop', window: '2028+', trigger: 'CEO + Talent Developer + Program Builder + Elite Recruiter all live.',
        goal: 'Every playoff win pays 12,500 XP, every drafted player 3,000, every signee 100, every graduation 75, every coordinator win 450. Target: back-to-back Top 5 classes for Elite Recruiter.',
        loop: ['ceo', 'td', 'pb'], loopGate: 'top5Classes' }
    ],

    /* Gate events — unlock conditions. `baseline` is the count recorded in the governing documents;
     * the Principal adjusts counts in the app as the game produces them. */
    gates: [
      { id: 'playoffWins', label: 'Playoff wins', need: 5, baseline: 4, unlocks: 'Program Builder', note: 'One playoff win from unlocking.' },
      { id: 'nattys', label: 'National titles', need: 2, baseline: 1, unlocks: 'CEO', note: 'CEO also needs 200 lifetime CP spent.' },
      { id: 'drafted', label: 'Players drafted', need: 2, baseline: 2, unlocks: 'Talent Developer', note: '2027 NFL draft: M. Nabou R3, D. Reed R5. Only the price read remains.' },
      { id: 'rivalryWins', label: 'Rivalry wins', need: 4, baseline: 2, unlocks: 'Architect', note: 'No coin fix — wins only. Roadmap parks Architect regardless.' },
      { id: 'top5Classes', label: 'Top 5 recruiting classes', need: 2, baseline: 0, unlocks: 'Elite Recruiter', note: 'Phase E long-term target.' }
    ],

    /* Catalog — 15 items. `order` is the roadmap purchase sequence (1–12); null = outside the sequence.
     * `components` are the individual in-game purchases; `label` matches ability-catalog.js labels exactly. */
    items: [
      { id: 'pb', order: 1, phase: 'A', name: 'Program Builder', type: 'Archetype unlock', cost: 30,
        gate: { id: 'playoffWins' }, requires: [], pair: true,
        components: [U('Program Builder — Winning Together', 'Program Builder', 30)],
        effect: 'Opens the Program Builder tree (16 per tier); Phase E XP-loop component.',
        outOfOrder: 'Without Best Advice in the same window the tree does nothing for the 2027 draft class — complete the pair.',
        pivot: null, risks: ['R1'] },
      { id: 'bestAdvice', order: 2, phase: 'A', name: 'Best Advice (Program Builder T1)', type: 'Program Builder tier', cost: 16,
        gate: null, requires: ['pb'], pair: true, timingCritical: true,
        components: [T('Program Builder · Roster Retention · T1 — Best Advice', 'Program Builder', 'Roster Retention', 1, 16)],
        effect: 'Retains 3rd–7th round draft declarations for 2028. Timing-critical: must be owned before declarations process after the title game.',
        outOfOrder: 'Any spend that leaves fewer than 46 coins by declaration time flips the dynasty to development-first and costs 2028 depth.',
        pivot: null, risks: ['R1'] },
      { id: 'ceo', order: 3, phase: 'A', name: 'CEO', type: 'Archetype unlock', cost: 35,
        gate: { id: 'nattys' }, lifetimeCPGate: true, requires: [],
        components: [U('CEO — Big Game Bonus', 'CEO', 35)],
        effect: 'Big Game Bonus — 12,500 XP per playoff win from 2028 on.',
        outOfOrder: 'Buys championship-window coins out of order — the draft-retention pair misses its one-time window.',
        pivot: { name: 'Championship-window pivot', beforePair: true, consequence: 'CEO bought ahead of the Program Builder + Best Advice pair: the draft-retention window is put at risk.' }, risks: [] },
      { id: 'motivator', order: 4, phase: 'B', name: 'Motivator', type: 'Archetype unlock', cost: 50,
        priceNote: 'Price moved 40 → 50; re-read on screen at purchase.',
        gate: null, requires: [],
        components: [U('Motivator — Grow Together', 'Motivator', 50)],
        effect: 'Retention + off-season training (Put In Work); opens all Motivator columns.',
        outOfOrder: 'The classic pivot: 50 here before the Phase A pair (46) risks missing Best Advice before draft declarations.',
        pivot: { name: 'Development-first pivot', beforePair: true, consequence: 'Motivator bought before the Phase A pair: draft-declaration window at risk; 2028 depth is the cost.' }, risks: [] },
      { id: 'motLB', order: 5, phase: 'B', name: 'Motivator LB T1–T3', type: '3 tiers × 8', cost: 24,
        gate: null, requires: ['motivator'],
        components: [T('Motivator · LB · T1 — Reach Your Potential', 'Motivator', 'LB', 1, 8), T('Motivator · LB · T2 — Hot Hand', 'Motivator', 'LB', 2, 8), T('Motivator · LB · T3 — Put In Work', 'Motivator', 'LB', 3, 8)],
        effect: 'Completes the LB development triangle with DC Motivator LB 2/4 + Architect LB 3/4 — the roadmap’s highest-leverage future buy.',
        outOfOrder: 'Defense-development acceleration ahead of gates — fine after Motivator, but delays the corner rebuild and the Talent Developer loop.',
        pivot: { name: 'LB-triangle acceleration', consequence: 'Delays the corner rebuild and the Talent Developer loop.' }, risks: ['R7'] },
      { id: 'td', order: 6, phase: 'B', name: 'Talent Developer', type: 'Archetype unlock', cost: null,
        priceNote: 'PRICE NEVER SCREEN-READ — read before buying.',
        gate: { id: 'drafted' }, requires: [],
        components: [U('Talent Developer — Max Gains', 'Talent Developer', null)],
        effect: 'Draft Dividends — 3,000 XP per drafted player; core of the self-funding loop.',
        outOfOrder: 'TD-first pivot accelerates leveling but parks the LB triangle.',
        pivot: { name: 'Talent-Developer-first pivot', consequence: 'Accelerates leveling but parks the LB triangle.' }, risks: [] },
      { id: 'recDB', order: 7, phase: 'B', name: 'Recruiter DB T3 + T4', type: '2 tiers × 8', cost: 16,
        gate: null, requires: [],
        components: [T('Recruiter · DB · T3 — Portal King', 'Recruiter', 'DB', 3, 8), T('Recruiter · DB · T4 — Persuasive Personality', 'Recruiter', 'DB', 4, 8)],
        effect: 'Corner rebuild for three departing senior CBs before the 2028 cycle (HC is the sole recruiter on the lane).',
        outOfOrder: 'Corner-rebuild pivot — defensible early only if a 5-star corner battle appears.',
        pivot: { name: 'Corner-rebuild pivot', consequence: 'Defensible early only if a 5-star corner battle appears.' }, risks: ['R2'] },
      { id: 'sgPGD', order: 8, phase: 'C', name: 'Scheme Guru Pass Game Defense T1–T2', type: '2 tiers × 12', cost: 24,
        gate: null, requires: [], requiresNote: 'Requires Scheme Guru (owned, dormant).',
        components: [T('Tactician · Elite · Pass Game Defense · T1 — Puncher\'s Chance', 'Scheme Guru', 'Pass Game Defense', 1, 12), T('Tactician · Elite · Pass Game Defense · T2 — No Mid Here', 'Scheme Guru', 'Pass Game Defense', 2, 12)],
        effect: 'Knockout boosts — playoff insurance. Scheme Guru is currently dormant (20 coins spent, zero benefit realized).',
        outOfOrder: 'Win-now pivot — strengthens the current run but delays the Motivator bank.',
        pivot: { name: 'Win-now pivot', consequence: 'Strengthens the current run but delays the Motivator bank.' }, risks: ['R9'] },
      { id: 'masterMot', order: 9, phase: 'C', name: 'Master Motivator (unlock + LB tiers)', type: 'Unlock UNREAD + 2 × 12', cost: 24,
        priceNote: 'Unlock price never screen-read; only the two LB tiers (2 × 12) are counted.',
        gate: null, requires: ['motivator'],
        components: [U('Motivator · Elite — Master Motivator', 'Master Motivator', null), T('Motivator · Elite · LB · T3 — Everybody Eats', 'Master Motivator', 'LB', 3, 12), T('Motivator · Elite · LB · T2 — Family Atmosphere', 'Master Motivator', 'LB', 2, 12)],
        effect: 'Everybody Eats (all-XP multiplier) + Family Atmosphere (transfer retention) on the young defensive core.',
        outOfOrder: 'Retention/XP compounding ahead of Phase A/B drains the draft-window bank.',
        pivot: { name: 'Retention-compounding pivot', consequence: 'Drains the draft-window bank ahead of Phase A/B.' }, risks: [] },
      { id: 'gainz', order: 10, phase: 'C', name: 'CEO Gainz Getter', type: 'CEO tier', cost: 16,
        gate: null, requires: ['ceo'],
        components: [{ label: 'CEO — Gainz Getter', kind: 'ability', cost: 16 }],
        effect: 'Dev trait upgrades — the priority CEO tier once CEO is owned.',
        outOfOrder: 'Cannot precede CEO; after CEO it competes with Master Motivator tiers for the same coins.',
        pivot: { name: 'CEO-tier pull-forward', consequence: 'Competes with Master Motivator tiers for the same coins.' }, risks: [] },
      { id: 'motWR', order: 11, phase: 'D', name: 'Motivator WR to T3', type: '16 per column to T3', cost: 16,
        priceNote: 'Roadmap prices this column at 16 to T3 (two tiers). T1 is not priced in the roadmap and is excluded from totals.',
        gate: null, requires: ['motivator'],
        components: [T('Motivator · WR · T1 — Reach Your Potential', 'Motivator', 'WR', 1, null, { unpriced: 'Not priced in roadmap v01' }), T('Motivator · WR · T2 — Hot Hand', 'Motivator', 'WR', 2, 8), T('Motivator · WR · T3 — Put In Work', 'Motivator', 'WR', 3, 8)],
        effect: 'First offensive development coverage staff-wide — the Critical-rated gap.',
        outOfOrder: 'Phase D pulled forward: offensive compounding now at the cost of defensive depth timing.',
        pivot: { name: 'Phase D pulled forward', consequence: 'Offensive compounding now at the cost of defensive depth timing.' }, risks: ['R6'] },
      { id: 'motOL', order: 12, phase: 'D', name: 'Motivator OL to T3', type: '16 per column to T3', cost: 16,
        priceNote: 'Roadmap prices this column at 16 to T3 (two tiers). T1 is not priced in the roadmap and is excluded from totals.',
        gate: null, requires: ['motivator'],
        components: [T('Motivator · OL · T1 — Reach Your Potential', 'Motivator', 'OL', 1, null, { unpriced: 'Not priced in roadmap v01' }), T('Motivator · OL · T2 — Hot Hand', 'Motivator', 'OL', 2, 8), T('Motivator · OL · T3 — Put In Work', 'Motivator', 'OL', 3, 8)],
        effect: 'OL development coverage — protects the offense’s foundation after the 84–86 interior graduates.',
        outOfOrder: 'Phase D pulled forward — same trade as Motivator WR.',
        pivot: { name: 'Phase D pulled forward', consequence: 'Offensive compounding now at the cost of defensive depth timing.' }, risks: ['R8'] },
      { id: 'recQB', order: null, phase: 'D', name: 'Recruiter QB T3 + T4', type: '2 tiers × 8', cost: 16,
        gate: null, requires: [], conditional: 'Conditional per roadmap: only if a QB succession battle looms (a 5-star QB on the board).',
        components: [T('Recruiter · QB · T3 — Portal King', 'Recruiter', 'QB', 3, 8), T('Recruiter · QB · T4 — Persuasive Personality', 'Recruiter', 'QB', 4, 8)],
        effect: 'QB succession support (Kaelin 82 senior window → Jurgensen 77).',
        outOfOrder: 'Only fires early if a 5-star QB lands on the board.',
        pivot: { name: 'QB-succession pull-forward', consequence: 'Only justified if a 5-star QB lands on the board.' }, risks: ['R3'] },
      { id: 'stratDB', order: null, phase: 'Flex', name: 'Strategist DB T1 · Making Friends', type: 'Strategist tier 1', cost: 12,
        gate: null, requires: [], flex: true,
        components: [T('Strategist · DB · T1 — Making Friends', 'Strategist', 'DB', 1, 12)],
        effect: 'Visit/persuade boost on the 2028 corner rebuild — the roadmap’s named first Strategist tier.',
        outOfOrder: 'Flex spend — value only materializes in the 2028 cycle.',
        pivot: { name: 'Flex spend', flex: true, consequence: 'Value only materializes in the 2028 cycle; still draws on the draft-window bank if bought before the pair.' }, risks: ['R2'] },
      { id: 'architect', order: null, phase: 'Blocked', name: 'Architect', type: 'Archetype unlock', cost: null,
        priceNote: 'Price never screen-read.',
        gate: { id: 'rivalryWins' }, requires: [], hardBlock: true,
        components: [U('Architect — Legacy', 'Architect', null)],
        effect: 'DC already owns the Architect lane (LB 3, DB 4, K/P 4); the roadmap parks this permanently.',
        outOfOrder: 'HARD BLOCK — only rivalry wins clear it; cannot be bought through.',
        pivot: { name: 'Hard block', hard: true, consequence: 'Architect is parked by the roadmap and gated by rivalry wins.' }, risks: [] }
    ],

    /* Risk Radar (workbook sheet). Exposure = probability × impact (1–5).
     * P = clamp(startP + swing × (driver − baseDriver), 0.02, 0.95).
     * These are decision-support estimates, not calibrated forecasts. */
    riskClamp: { min: 0.02, max: 0.95 },
    risks: [
      { id: 'R1', name: 'Draft-retention window missed (Best Advice unfunded)', startP: 0.35, swing: 0.6, impact: 5, baseDriver: 0,
        driver: { type: 'pairBank' },
        why: 'Needs 46 coins banked and the Program Builder gate cleared before 3rd–7th round declarations process after the title game. Any spend outside the Program Builder + Best Advice pair eats the bank.' },
      { id: 'R2', name: 'Corner rebuild underpowered (3 senior CBs leave)', lane: 'Recruiter|DB', startP: 0.45, swing: 0.6, impact: 4, baseDriver: 0.75,
        driver: { type: 'laneCoverage', tree: 'Recruiter', lane: 'DB', slots: 8, hcBaseTier: 2 },
        why: 'HC is the sole DB recruiter. T3 + T4 (16 coins) is the roadmap fix; Strategist DB Making Friends (12) adds a visit/persuade boost on top.' },
      { id: 'R3', name: 'QB succession gap after 2029', lane: 'Recruiter|QB', startP: 0.15, swing: 0.5, impact: 4, baseDriver: 0.5,
        driver: { type: 'laneCoverage', tree: 'Recruiter', lane: 'QB', slots: 8, hcBaseTier: 2 },
        why: 'Kaelin (82) → Jurgensen (77) gives a runway; the QB pipeline is stable through 2029, so a tier here is low urgency unless a 5-star QB battle appears.' },
      { id: 'R4', name: 'No featured back — HB-by-committee ceiling', lane: 'Recruiter|RB', startP: 0.5, swing: 0.5, impact: 3, baseDriver: 0.5,
        driver: { type: 'laneCoverage', tree: 'Recruiter', lane: 'RB', slots: 8, hcBaseTier: 3 },
        why: 'Crosswalk prefers the portal / a featured back over tiers, so a recruiter tier is a weak lever here.' },
      { id: 'R5', name: 'Thin 2028 WR class', lane: 'Recruiter|WR', startP: 0.25, swing: 0.5, impact: 3, baseDriver: 0.625,
        driver: { type: 'laneCoverage', tree: 'Recruiter', lane: 'WR', slots: 8, hcBaseTier: 2 },
        why: 'Young WRs are producing; 4-star battles need T3/T4. Matters when the current group graduates.' },
      { id: 'R6', name: 'Offensive development stall (Motivator WR = 0)', lane: 'Motivator|WR', startP: 0.4, swing: 0.5, impact: 4, baseDriver: 1,
        driver: { type: 'laneCoverage', tree: 'Motivator', lane: 'WR', slots: 8, hcBaseTier: 0 },
        why: 'Phase D. Zero Motivator coverage on offense staff-wide: no compounding, transfer risk unmitigated. Needs the Motivator unlock first.' },
      { id: 'R7', name: 'LB triangle incomplete (MIKE development)', lane: 'Motivator|LB', startP: 0.3, swing: 0.5, impact: 3, baseDriver: 0.75,
        driver: { type: 'laneCoverage', tree: 'Motivator', lane: 'LB', slots: 8, hcBaseTier: 0 },
        why: 'HC Motivator LB T1–T3 completes the triangle with DC Motivator 2/4 + Architect 3/4 — the roadmap’s highest-leverage future buy.' },
      { id: 'R8', name: 'OL development after the 84–86 interior graduates', lane: 'Motivator|OL', startP: 0.3, swing: 0.5, impact: 3, baseDriver: 1,
        driver: { type: 'laneCoverage', tree: 'Motivator', lane: 'OL', slots: 8, hcBaseTier: 0 },
        why: 'Phase D. Protects the offense foundation once the elite interior line leaves.' },
      { id: 'R9', name: 'Scheme tiers stay dormant through the playoff run', startP: 0.3, swing: 0.5, impact: 3, baseDriver: 0,
        driver: { type: 'itemOwned', itemId: 'sgPGD', value: -0.6 },
        why: '20 coins sunk, zero benefit realized. Pass Game Defense T1–T2 (Phase C, 24 coins) is the activation.' },
      { id: 'R10', name: 'Spend outruns the coin bank', startP: 0.1, swing: 0.8, impact: 4, baseDriver: 0,
        driver: { type: 'bankDeficit', divisor: 50 },
        why: 'Coins below zero means the plan cannot execute as queued; bank levels first (+10 coins per level).' },
      { id: 'R11', name: 'Queued picks are gated, blocked or unpriced', startP: 0.05, swing: 0.9, impact: 3, baseDriver: 0,
        driver: { type: 'gatedPicks', divisor: 3 },
        why: 'Program Builder (playoff wins), CEO (natty + 200 CP), Architect (rivalry) and unread prices (Talent Developer, Master Motivator) cannot be bought as written.' }
    ],

    /* Documented XP events (reference only). null amount = READ IN GAME. */
    xpEvents: [
      { event: 'Playoff win', xp: 1500, owner: 'Strategist · Show Don’t Tell (HC)', owned: true, note: 'Active now.' },
      { event: 'National championship', xp: 750, owner: 'Base game', owned: true, note: 'Natty #2 also clears half the CEO gate.' },
      { event: 'Player drafted', xp: 3000, owner: 'Talent Developer · Draft Dividends', needsItem: 'td', note: 'Needs the Talent Developer purchase.' },
      { event: 'Signee', xp: 100, owner: 'Program Builder tree', needsItem: 'pb', note: 'Fires on signing day.' },
      { event: 'Graduation', xp: 75, owner: 'Program Builder tree', needsItem: 'pb', note: 'Fires per graduating player.' },
      { event: 'Playoff win (Big Game Bonus)', xp: 12500, owner: 'CEO · Big Game Bonus', needsItem: 'ceo', note: 'From 2028 on, once CEO is owned.' },
      { event: 'Coordinator win', xp: 450, owner: 'Tactician · Winner (OC/DC)', owned: true, coordinatorOnly: true, note: 'Coordinator XP — does not level the HC.' },
      { event: 'Coach of the Year', xp: null, owner: 'Read in game', note: 'Amount not documented — record it when it lands.' },
      { event: 'Top-25 / Top-5 win bonus', xp: null, owner: 'Read in game', note: 'Amount not documented.' },
      { event: 'Bowl / playoff berth', xp: null, owner: 'Read in game', note: 'Amount not documented.' },
      { event: 'Conference championship', xp: null, owner: 'Read in game', note: 'Amount not documented.' }
    ],

    /* Conflicts between sources. FLAGGED for the Principal — never applied automatically. */
    conflicts: [
      { id: 'state', topic: 'HC level / coin balance',
        values: [['Roadmap v01 (2026-12-11)', 'L27 · 7 coins'], ['Governing tracker', 'L28 · 17 coins'], ['Workbook Coin Math / Read Me', 'L29 · 15 coins'], ['Workbook War Room sheet (2028 preseason)', 'L31 · 11 coins'], ['App Crosswalk snapshot (2026-12-16)', 'L32 · 21 coins']],
        handling: 'No balance is assumed. The roadmap uses the app ledger for the head coach, or a balance you enter from the screen.' },
      { id: 'lifetimeCP', topic: 'Lifetime CP spent toward the CEO 200 gate',
        values: [['Out-of-Order Ledger', '≈138'], ['Workbook Coin Math', '150 (138 + 12 Strategist DB T1)'], ['Workbook Buys sheet', 'est. 200/200']],
        handling: 'Entered by the Principal as an estimate; purchases logged in this app are added on top. About 3 coins of pre-2026-12-11 history are unreconciled.' },
      { id: 'ceoGate', topic: 'CEO gate — national titles',
        values: [['Roadmap v01 / Events sheet', '1/2'], ['Workbook Buys sheet', '2/2']],
        handling: 'Roadmap count (1/2) is the default; adjust the gate counter when natty #2 is confirmed.' },
      { id: 'architectGate', topic: 'Architect gate — rivalry wins',
        values: [['Roadmap v01 / Events sheet', '2/4'], ['Workbook Buys sheet', '4/4']],
        handling: 'Roadmap count (2/4) is the default. Architect stays parked either way.' },
      { id: 'tdPrice', topic: 'Talent Developer unlock price', catalogLabel: 'Talent Developer — Max Gains',
        values: [['Roadmap v01', 'UNREAD — read price first']],
        handling: 'Stays UNREAD and excluded from totals until read on screen.' },
      { id: 'motivatorPrice', topic: 'Motivator unlock price', catalogLabel: 'Motivator — Grow Together',
        values: [['Roadmap v01', '50 (moved 40 → 50; re-read)']],
        handling: 'Roadmap price (50) is used; re-read at purchase.' },
      { id: 'masterMotPrice', topic: 'Master Motivator unlock price', catalogLabel: 'Motivator · Elite — Master Motivator',
        values: [['Roadmap v01', 'UNREAD']],
        handling: 'Stays UNREAD and excluded from totals until read on screen.' },
      { id: 'architectPrice', topic: 'Architect unlock price', catalogLabel: 'Architect — Legacy',
        values: [['Roadmap v01', 'UNREAD']],
        handling: 'Stays UNREAD; Architect is hard-blocked.' },
      { id: 'masterMotTiers', topic: 'Master Motivator LB tier order',
        values: [['Roadmap v01', 'Everybody Eats (12) + Family Atmosphere (12) = 24'], ['App ability catalog', 'Quick Recovery T1 → Family Atmosphere T2 → Everybody Eats T3']],
        handling: 'Roadmap total (24) is used. If tiers must be bought in order, T1 Quick Recovery would add 12 — verify on screen.' },
      { id: 'motColumns', topic: 'Motivator WR / OL column cost to T3',
        values: [['Roadmap v01 Phase D', '16 per column to T3'], ['Roadmap v01 Phase B (LB)', 'T1–T3 = 24 (3 × 8)']],
        handling: 'Roadmap figure (16) is used for WR and OL; T1 is flagged as not priced.' },
      { id: 'dbState', topic: 'HC Recruiter DB / Strategist DB tiers already owned',
        values: [['Roadmap v01', 'Recruiter DB 2/4; Strategist tier not yet bought'], ['App Crosswalk snapshot (2026-12-16)', 'Recruiter DB T3; Strategist DB T1']],
        handling: 'Ownership follows the app ledger and Crosswalk snapshot (reports of tree state are current state). Order of those buys is not recorded unless logged as purchase events.' }
    ]
  };

  root.WAR_ROOM_ROADMAP = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
