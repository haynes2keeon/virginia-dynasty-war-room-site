/* Virginia Dynasty — KPI definitions for the War Room KPI module.
 *
 * Lane model follows the War Room Ledger workbook (Tier Lab + Model sheets):
 *   lane      = coach tree x position group
 *   stack     = tiers owned on that lane, summed across the staff (HC + OC + DC)
 *   slots     = maximum tiers the staff can hold on that lane (workbook Model sheet, "Tree parameters")
 *   coverage  = stack / slots
 * Code only: no dynasty save data (tiers, ratings, scores) lives in this file.
 */
(function (root) {
  'use strict';
  var DATA = {
    version: 'kpi-2',
    source: 'War Room Ledger workbook · Tier Lab and Model sheets',
    positions: ['QB', 'RB', 'WR', 'OL', 'DL', 'LB', 'DB', 'K/P'],
    sides: [
      { id: 'offense', label: 'Offense', positions: ['QB', 'RB', 'WR', 'OL'] },
      { id: 'defense', label: 'Defense', positions: ['DL', 'LB', 'DB'] },
      { id: 'special', label: 'Special teams', positions: ['K/P'] }
    ],
    maxTier: 4,
    /* Position-lane trees. `catalogTree` + `elite` identify the tree in ability-catalog.js labels
     * ("<Tree> · <Lane> · T<n> — <Ability>" and "<Tree> · Elite · <Lane> · T<n> — <Ability>").
     * `headline: true` trees make up the headline staff lane coverage figure. */
    trees: [
      { id: 'Recruiter', catalogTree: 'Recruiter', elite: false, slots: 8, headline: true, group: 'Talent acquisition', note: 'HC + OC columns' },
      { id: 'Tactician', catalogTree: 'Tactician', elite: false, slots: 12, headline: true, group: 'In-game edge', note: 'HC + OC + DC columns' },
      { id: 'Motivator', catalogTree: 'Motivator', elite: false, slots: 8, headline: true, group: 'Development and retention', note: 'HC (after the unlock) + DC columns' },
      { id: 'Architect', catalogTree: 'Architect', elite: false, slots: 4, headline: true, group: 'Development and retention', note: 'DC only; HC unlock is rivalry-gated' },
      { id: 'Strategist', catalogTree: 'Strategist', elite: false, slots: 4, headline: true, group: 'In-game edge', note: 'HC only' },
      { id: 'Talent Developer', catalogTree: 'Talent Developer', elite: false, slots: 4, headline: false, group: 'Program economy', note: 'HC only; not yet unlocked' },
      { id: 'Elite Recruiter', catalogTree: 'Recruiter', elite: true, slots: 4, headline: false, group: 'Talent acquisition', note: 'Advanced Recruiter tree; not yet unlocked' },
      { id: 'Master Motivator', catalogTree: 'Motivator', elite: true, slots: 4, headline: false, group: 'Development and retention', note: 'Advanced Motivator tree; not yet unlocked' }
    ],
    /* Coverage bands for display (share of slots filled). */
    bands: [
      { id: 'dark', label: 'Dark', min: 0, max: 0 },
      { id: 'thin', label: 'Thin', min: 0.0001, max: 0.3399 },
      { id: 'partial', label: 'Partial', min: 0.34, max: 0.6699 },
      { id: 'strong', label: 'Strong', min: 0.67, max: 0.9999 },
      { id: 'full', label: 'Full', min: 1, max: 1 }
    ]
  };
  /* ---- Part 2 reference tables (workbook formulas, not save data) ---- */

  /* Team scoring, "Sim" side: the War Room model of team OVR / OFF / DEF.
   * Workbook Team Strength sheet: unit grade = sum of the top N starters' OVR per position / starter slots;
   * an empty starter slot counts as `emptySlotOvr`; a unit is graded only when at least `minFilled` of its
   * starter slots are filled; Offense / Defense / Team = weighted average of graded units only. */
  DATA.teamStrength = {
    source: 'War Room Ledger workbook · Team Strength sheet',
    emptySlotOvr: 50,
    minFilled: 0.5,
    positions: [
      { pos: 'QB', unit: 'QB', starters: 1 },
      { pos: 'RB', unit: 'RB/FB', starters: 1 },
      { pos: 'FB', unit: 'RB/FB', starters: 0 },
      { pos: 'WR', unit: 'WR/TE', starters: 3 },
      { pos: 'TE', unit: 'WR/TE', starters: 1 },
      { pos: 'T', unit: 'OL', starters: 2 },
      { pos: 'G', unit: 'OL', starters: 2 },
      { pos: 'C', unit: 'OL', starters: 1 },
      { pos: 'Edge', unit: 'DL', starters: 2 },
      { pos: 'DT', unit: 'DL', starters: 2 },
      { pos: 'OLB', unit: 'LB', starters: 2 },
      { pos: 'MIKE', unit: 'LB', starters: 1 },
      { pos: 'CB', unit: 'DB', starters: 2 },
      { pos: 'FS', unit: 'DB', starters: 1 },
      { pos: 'SS', unit: 'DB', starters: 1 },
      { pos: 'K', unit: 'Special Teams', starters: 1 },
      { pos: 'P', unit: 'Special Teams', starters: 1 }
    ],
    /* Position labels as the game prints them -> workbook position. Not from the workbook: added so a roster
     * typed straight off the game screens (HB, LT, LEDG, SAM ...) lands in the right starter group. */
    aliases: {
      HB: 'RB', LT: 'T', RT: 'T', OT: 'T', LG: 'G', RG: 'G', OG: 'G',
      LEDG: 'Edge', REDG: 'Edge', EDGE: 'Edge', DE: 'Edge', LE: 'Edge', RE: 'Edge', NT: 'DT',
      SAM: 'OLB', WILL: 'OLB', LOLB: 'OLB', ROLB: 'OLB', MLB: 'MIKE', ILB: 'MIKE'
    },
    units: [
      { id: 'QB', side: 'offense', weight: 0.12 },
      { id: 'RB/FB', side: 'offense', weight: 0.06 },
      { id: 'WR/TE', side: 'offense', weight: 0.12 },
      { id: 'OL', side: 'offense', weight: 0.16 },
      { id: 'DL', side: 'defense', weight: 0.18 },
      { id: 'LB', side: 'defense', weight: 0.12 },
      { id: 'DB', side: 'defense', weight: 0.16 },
      { id: 'Special Teams', side: 'special', weight: 0.08 }
    ],
    grades: [
      { grade: 'F', min: 0 }, { grade: 'D', min: 60 }, { grade: 'C', min: 68 }, { grade: 'C+', min: 72 },
      { grade: 'B', min: 76 }, { grade: 'B+', min: 80 }, { grade: 'A', min: 84 }, { grade: 'A+', min: 88 }
    ],
    ratingRange: { min: 40, max: 99 }
  };

  /* Program Strength Index (0-10). Workbook Model + Tier Lab sheets:
   *   lane score      = ratingScore[baseline rating] + tiersAdded x leverage x (10 - score) / max(1, slots - baseline stack), capped at 10
   *   position score  = sum(lane score x tree weight) / sum(tree weights), over all 11 trees (dormant trees count as zero)
   *   index           = average of the 8 position scores
   * `baseline` is the roadmap v01 Crosswalk rating and staff stack per lane as recorded in the workbook; lanes not
   * listed are Dormant with a stack of 0. `rating: null` marks a workbook rating cell that is in error (scores 0). */
  DATA.psi = {
    source: 'War Room Ledger workbook · Model, Tier Lab and Crosswalk sheets (roadmap v01 ratings)',
    ratingScore: { Excellent: 9, Good: 7, Fair: 5, Critical: 2.5, Dormant: 0 },
    trees: [
        { id: "Recruiter", slots: 8, weight: 0.25, leverage: { "QB": 0.5, "RB": 0.4, "WR": 0.6, "OL": 0.2, "DL": 0.4, "LB": 0.3, "DB": 1, "K/P": 0.2 } },
        { id: "Tactician", slots: 12, weight: 0.2, leverage: { "QB": 0.6, "RB": 0.4, "WR": 0.5, "OL": 0.4, "DL": 0.6, "LB": 0.6, "DB": 0.7, "K/P": 0.3 } },
        { id: "Motivator", slots: 8, weight: 0.25, leverage: { "QB": 0.7, "RB": 0.5, "WR": 1, "OL": 1, "DL": 0.5, "LB": 1, "DB": 0.6, "K/P": 0.3 } },
        { id: "Architect", slots: 4, weight: 0.1, leverage: { "QB": 0, "RB": 0, "WR": 0, "OL": 0, "DL": 0, "LB": 0, "DB": 0, "K/P": 0 } },
        { id: "Scheme Guru", slots: 4, weight: 0.1, leverage: { "QB": 0.6, "RB": 0.4, "WR": 0.5, "OL": 0.4, "DL": 0.6, "LB": 0.6, "DB": 0.7, "K/P": 0.3 } },
        { id: "Strategist", slots: 4, weight: 0.1, leverage: { "QB": 0.3, "RB": 0.3, "WR": 0.4, "OL": 0.2, "DL": 0.4, "LB": 0.3, "DB": 1, "K/P": 0.1 } },
        { id: "Elite Recruiter", slots: 4, weight: 0.05, leverage: { "QB": 0.3, "RB": 0.3, "WR": 0.3, "OL": 0.3, "DL": 0.3, "LB": 0.3, "DB": 0.3, "K/P": 0.3 } },
        { id: "Master Motivator", slots: 4, weight: 0.1, leverage: { "QB": 0.3, "RB": 0.3, "WR": 0.3, "OL": 0.3, "DL": 0.3, "LB": 0.3, "DB": 0.3, "K/P": 0.3 } },
        { id: "CEO", slots: 4, weight: 0.1, leverage: { "QB": 0.3, "RB": 0.3, "WR": 0.3, "OL": 0.3, "DL": 0.3, "LB": 0.3, "DB": 0.3, "K/P": 0.3 } },
        { id: "Program Builder", slots: 4, weight: 0.1, leverage: { "QB": 0.3, "RB": 0.3, "WR": 0.3, "OL": 0.3, "DL": 0.3, "LB": 0.3, "DB": 0.3, "K/P": 0.3 } },
        { id: "Talent Developer", slots: 4, weight: 0.15, leverage: { "QB": 0.3, "RB": 0.3, "WR": 0.3, "OL": 0.3, "DL": 0.3, "LB": 0.3, "DB": 0.3, "K/P": 0.3 } }
    ],
    baseline: {
        "Recruiter": { "QB": { stack: 4, rating: "Good" }, "RB": { stack: 4, rating: "Fair" }, "WR": { stack: 3, rating: "Good" }, "OL": { stack: 5, rating: "Excellent" }, "DL": { stack: 4, rating: "Excellent" }, "LB": { stack: 4, rating: "Excellent" }, "DB": { stack: 2, rating: "Fair" }, "K/P": { stack: 1, rating: "Good" } },
        "Tactician": { "QB": { stack: 5, rating: "Excellent" }, "RB": { stack: 3, rating: "Fair" }, "WR": { stack: 4, rating: "Good" }, "OL": { stack: 2, rating: "Fair" }, "DL": { stack: 6, rating: "Excellent" }, "LB": { stack: 5, rating: "Excellent" }, "DB": { stack: 7, rating: "Excellent" }, "K/P": { stack: 5, rating: "Excellent" } },
        "Motivator": { "QB": { stack: 0, rating: "Critical" }, "RB": { stack: 0, rating: "Critical" }, "WR": { stack: 0, rating: "Critical" }, "OL": { stack: 0, rating: "Critical" }, "DL": { stack: 4, rating: "Excellent" }, "LB": { stack: 2, rating: "Good" }, "DB": { stack: 4, rating: "Excellent" }, "K/P": { stack: 4, rating: "Excellent" } },
        "Architect": { "QB": { stack: 1, rating: "Fair" }, "RB": { stack: 1, rating: "Fair" }, "WR": { stack: 0, rating: "Critical" }, "OL": { stack: 0, rating: "Critical" }, "DL": { stack: 1, rating: "Fair" }, "LB": { stack: 3, rating: "Excellent" }, "DB": { stack: 4, rating: "Excellent" }, "K/P": { stack: 4, rating: "Excellent" } },
        "Strategist": { "DB": { stack: 1, rating: null } }
    },
    axes: [
      { id: 'talent', label: 'Talent acquisition', trees: ['Recruiter', 'Elite Recruiter'], target: 8 },
      { id: 'ingame', label: 'In-game edge', trees: ['Tactician', 'Scheme Guru', 'Strategist'], target: 8 },
      { id: 'development', label: 'Development and retention', trees: ['Motivator', 'Master Motivator', 'Architect'], target: 8.5 },
      { id: 'economy', label: 'Program economy', trees: ['CEO', 'Program Builder', 'Talent Developer'], target: 8.5 }
    ],
    sides: [
      { id: 'offense', label: 'Offense', positions: ['QB', 'RB', 'WR', 'OL'] },
      { id: 'defenseSt', label: 'Defense + ST', positions: ['DL', 'LB', 'DB', 'K/P'] }
    ]
  };

  root.WAR_ROOM_KPI = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
