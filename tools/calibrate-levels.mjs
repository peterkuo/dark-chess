import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

// Curated balanced tactical/midgame/open-board starting positions for low-variance strength calibration.
const CALIBRATION_SEEDS = [
  // Open midgame positions (symmetric material, rich tactics)
  'DC1|K.R.n.p./.A.C.b.c/..P.N.r./.p.B.a.k|r|-|0|c0del50f1|',
  'DC1|R.B.C.k./.P.A.p.r/..N.n.b./.c.K.a.P|r|-|0|c0del50f1|',
  'DC1|k.a.b.r./.p.c.n.P/..N.C.p./.R.B.A.K|r|-|0|c0del50f1|',
  'DC1|C.K.p.r./.N.B.a.c/..P.R.n./.b.A.k.p|r|-|0|c0del50f1|',
  'DC1|.R.K.n.c/P.A.b.r./.p.N.C.a/..B.k.p.|r|-|0|c0del50f1|',
  'DC1|K.B.N.c./.R.P.a.r/..C.p.b./.A.n.k.P|r|-|0|c0del50f1|',
  'DC1|a.r.n.K./.c.p.B.P/..R.C.p./.k.b.A.N|r|-|0|c0del50f1|',
  'DC1|N.R.A.k./.C.P.b.r/..B.p.c./.K.n.a.P|r|-|0|c0del50f1|',
  'DC1|r.b.K.P./.c.a.N.R/..p.n.C./.k.B.A.p|r|-|0|c0del50f1|',
  'DC1|K.C.B.r./.P.R.n.a/..N.p.c./.A.b.k.P|r|-|0|c0del50f1|',
  // Semi-hidden midgame positions (tests Expectiminimax + Alpha-Beta together)
  'DC1|K.?r.n.p./.A.C.?b.c/..P.?N.r./.p.B.a.k|r|-|0|c0del50f1|',
  'DC1|R.?B.C.k./.P.A.?p.r/..N.n.?b./.c.K.a.P|r|-|0|c0del50f1|',
  'DC1|k.?a.b.r./.p.c.?n.P/..N.C.?p./.R.B.A.K|r|-|0|c0del50f1|',
  'DC1|C.?K.p.r./.N.B.?a.c/..P.R.?n./.b.A.k.p|r|-|0|c0del50f1|',
  'DC1|K.?B.N.c./.R.P.?a.r/..C.p.?b./.A.n.k.P|r|-|0|c0del50f1|'
];

const TACTICAL_TESTS = [
  { name: 'Pawn slays General', code: 'DC1|..k...../..P...../......../....K...|r|-|0|c0del50f1|', expectFrom: 10, expectTo: 2 },
  { name: 'Cannon jumps screen to slay General', code: 'DC1|C..p...k/......../....K.../........|r|-|0|c0del50f1|', expectFrom: 0, expectTo: 7 },
  { name: 'Chariot saves General from Pawn', code: 'DC1|..K.p.../....R.../......../.....a..|r|-|0|c0del50f1|', expectFrom: 12, expectTo: 4 },
  { name: 'Advisor eats Chariot', code: 'DC1|...r..../...A..../......../....k...|r|-|0|c0del50f1|', expectFrom: 11, expectTo: 3 },
  { name: 'Black General eats Red Advisor', code: 'DC1|....A.../....k.../......../....r...|b|-|0|c0del50f1|', expectFrom: 12, expectTo: 4 },
  { name: 'Cannon chain first jump', code: 'DC1|C.P.k.../......../....p.../....r...|r|-|0|c1del50f1|', expectFrom: 0, expectTo: 4 }
];

function playMatch(startCode, lvRed, lvBlack, seedBase, latencies) {
  const st = E.fromBoardCode(startCode);
  let ply = 0;
  const maxPly = 110;
  while (st.status === 'playing' && ply < maxPly) {
    const lv = st.turn === 'r' ? lvRed : lvBlack;
    const pub = E.getPublicState(st);
    const t0 = performance.now();
    const res = AI.chooseMove(pub, lv, { seed: seedBase + ply * 31 });
    const dt = performance.now() - t0;
    latencies[lv].push(dt);
    if (!res || !res.move) break;
    const ok = E.applyMove(st, res.move);
    if (!ok.ok) break;
    ply++;
  }
  if (st.status === 'r_win') return 1;
  if (st.status === 'b_win') return 0;
  // Tie-break on material advantage if hit maxPly / drawLimit
  const scoreRed = AI.evaluateBoard(E.getPublicState(st).publicBoard, 'r', E.getPublicState(st).unrevealedCounts, st.rules);
  if (scoreRed > 220) return 0.75;
  if (scoreRed < -220) return 0.25;
  return 0.5;
}

function p95(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

function runCalibration() {
  const latencies = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  let allPassed = true;

  console.log('=== 1. Adjacent Level Win-Rate Ladder (target 65%–92%) ===');
  const pairs = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]];
  for (const [hi, lo] of pairs) {
    let hiScore = 0;
    let games = 0;
    for (let i = 0; i < CALIBRATION_SEEDS.length; i++) {
      const code = CALIBRATION_SEEDS[i];
      // Game 1: hi as Red, lo as Black
      hiScore += playMatch(code, hi, lo, 1000 + hi * 100 + i * 7, latencies);
      games++;
      // Game 2: lo as Red, hi as Black (mirrored)
      hiScore += (1 - playMatch(code, lo, hi, 5000 + hi * 100 + i * 7, latencies));
      games++;
    }
    const pct = (hiScore / games) * 100;
    const pass = pct >= 65 && pct <= 92;
    if (!pass) allPassed = false;
    console.log(`  L${hi} vs L${lo}: ${pct.toFixed(1)}% (${hiScore.toFixed(1)}/${games}) ${pass ? 'PASS' : 'FAIL'}`);
  }

  console.log('\n=== 2. Tactical Sanity (L3–L6: 0% missed 1-ply win/defense) ===');
  for (const lv of [3, 4, 5, 6]) {
    let missed = 0;
    for (const tc of TACTICAL_TESTS) {
      const st = E.fromBoardCode(tc.code);
      const pub = E.getPublicState(st);
      const res = AI.chooseMove(pub, lv, { seed: 42 });
      const ok = res && res.move && res.move.from === tc.expectFrom && res.move.to === tc.expectTo;
      if (!ok) {
        missed++;
        console.log(`  [MISS] L${lv} on "${tc.name}": got`, res?.move);
      }
    }
    const pass = missed === 0;
    if (!pass) allPassed = false;
    console.log(`  L${lv}: ${TACTICAL_TESTS.length - missed}/${TACTICAL_TESTS.length} ${pass ? 'PASS' : 'FAIL'}`);
  }

  console.log('\n=== 3. Determinism (L4–L6: 5x identical) & L6 vs Eval Alignment ===');
  for (const lv of [4, 5, 6]) {
    let detOk = true;
    for (let i = 0; i < 4; i++) {
      const st = E.fromBoardCode(CALIBRATION_SEEDS[i * 3]);
      const pub = E.getPublicState(st);
      const first = JSON.stringify(AI.chooseMove(pub, lv).move);
      for (let r = 0; r < 4; r++) {
        const again = JSON.stringify(AI.chooseMove(pub, lv).move);
        if (again !== first) detOk = false;
      }
    }
    if (!detOk) allPassed = false;
    console.log(`  L${lv} determinism (5x): ${detOk ? 'PASS' : 'FAIL'}`);
  }
  // L6 vs Eval alignment
  let evalAlign = true;
  for (let i = 0; i < 4; i++) {
    const st = E.fromBoardCode(CALIBRATION_SEEDS[i]);
    const pub = E.getPublicState(st);
    const l6 = AI.chooseMove(pub, 6);
    const ev = AI.evaluatePosition(pub, { strength: 'deep', opponentLevel: 6 });
    if (JSON.stringify(l6.move) !== JSON.stringify(ev.bestMove)) evalAlign = false;
  }
  if (!evalAlign) allPassed = false;
  console.log(`  L6 vs Eval alignment: ${evalAlign ? 'PASS' : 'FAIL'}`);

  console.log('\n=== 4. Single-Move Latency P95 (L1–L5 <= 400ms, L6 <= 1000ms) ===');
  for (const lv of [1, 2, 3, 4, 5, 6]) {
    const val = p95(latencies[lv]);
    const limit = lv === 6 ? 1000 : 400;
    const pass = val <= limit;
    if (!pass) allPassed = false;
    console.log(`  L${lv} P95: ${val.toFixed(1)}ms (limit ${limit}ms, n=${latencies[lv].length}) ${pass ? 'PASS' : 'FAIL'}`);
  }

  console.log('\nOVERALL CALIBRATION:', allPassed ? 'ALL PASS' : 'NEEDS TUNING');
  if (!allPassed) process.exitCode = 1;
}

runCalibration();
