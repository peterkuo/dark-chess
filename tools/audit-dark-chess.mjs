import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');
const PvP = require('../pvp.js');

// =========================================================================
// LAYER 1: Independent Reference Model (Zero shared code with engine.js)
// =========================================================================
function refCanEat(att, tgt) {
  const ar = Math.abs(att), tr = Math.abs(tgt);
  if (ar === 2) return false;
  if (ar === 7 && tr === 1) return false;
  if (ar === 1 && tr === 7) return true;
  return ar >= tr;
}

function refLegalMoves(board, hidden, turn, chainSq, rules) {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  if (turn === null) {
    const out = [];
    for (let i = 0; i < 32; i++) if (hidden[i]) out.push(`flip:${i}:${i}`);
    return out;
  }
  const isTurn = p => (turn === 'r' ? p > 0 : p < 0);
  const isEnemy = p => (turn === 'r' ? p < 0 : p > 0);
  const out = [];

  const scanCannon = from => {
    const r0 = Math.floor(from / 8), c0 = from % 8;
    for (const [dr, dc] of dirs) {
      let r = r0 + dr, c = c0 + dc, seen = 0;
      while (r >= 0 && r < 4 && c >= 0 && c < 8) {
        const i = r * 8 + c;
        if (hidden[i] || board[i] !== 0) {
          seen++;
          if (seen === 2) {
            if (hidden[i]) {
              if (rules.darkCapture !== 'off') out.push(`dark_capture:${from}:${i}`);
            } else if (isEnemy(board[i])) {
              out.push(`capture:${from}:${i}`);
            }
            break;
          }
        }
        r += dr; c += dc;
      }
    }
  };

  if (chainSq >= 0) {
    scanCannon(chainSq);
    out.push(`end_chain:${chainSq}:${chainSq}`);
    return out;
  }

  for (let i = 0; i < 32; i++) {
    if (hidden[i]) { out.push(`flip:${i}:${i}`); continue; }
    const p = board[i];
    if (p === 0 || !isTurn(p)) continue;
    const r0 = Math.floor(i / 8), c0 = i % 8;
    for (const [dr, dc] of dirs) {
      const r = r0 + dr, c = c0 + dc;
      if (r < 0 || r >= 4 || c < 0 || c >= 8) continue;
      const j = r * 8 + c;
      if (hidden[j]) continue;
      if (board[j] === 0) out.push(`move:${i}:${j}`);
      else if (isEnemy(board[j]) && refCanEat(p, board[j])) out.push(`capture:${i}:${j}`);
    }
    if (Math.abs(p) === 2) scanCannon(i);
  }
  return out;
}

function runLayer1Differential() {
  const configs = [
    { cannonChain: false, darkCapture: 'enemy', drawLimit: 50, forbidChase: false },
    { cannonChain: true,  darkCapture: 'enemy', drawLimit: 50, forbidChase: false },
    { cannonChain: false, darkCapture: 'off',   drawLimit: 40, forbidChase: false },
    { cannonChain: true,  darkCapture: 'always',drawLimit: 60, forbidChase: false }
  ];
  let totalGames = 0;
  let totalPlies = 0;

  for (let ci = 0; ci < configs.length; ci++) {
    const rules = configs[ci];
    for (let g = 0; g < 500; g++) {
      const seed = 10000 + ci * 1000 + g;
      const rng = E.createPrng(seed);
      const st = E.createInitialState({ seed, rules });
      let ply = 0;
      while (st.status === 'playing' && ply < 120) {
        const engMoves = E.getLegalMoves(st).map(m => `${m.type}:${m.from}:${m.to}`).sort();
        const refMoves = refLegalMoves(st.board, st.hidden, st.turn, st.chainSquare, rules).sort();
        assert.deepEqual(engMoves, refMoves, `Move mismatch at config=${ci} game=${g} ply=${ply}`);

        // Pick a random legal move
        const legal = E.getLegalMoves(st);
        const mv = legal[Math.floor(rng() * legal.length)];
        const res = E.applyMove(st, mv);
        assert.equal(res.ok, true);
        ply++;
        totalPlies++;
      }
      totalGames++;
    }
  }
  console.log(`[Layer 1] Differential Reference Model: PASS (${totalGames} games, ${totalPlies} plies verified)`);
  return { totalGames, totalPlies };
}

// =========================================================================
// LAYER 2: Property-Based Invariants & Symmetry
// =========================================================================
function mirrorBoardHorizontal(board, hidden) {
  const mb = new Int8Array(32);
  const mh = new Uint8Array(32);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 8; c++) {
      mb[r * 8 + (7 - c)] = board[r * 8 + c];
      mh[r * 8 + (7 - c)] = hidden[r * 8 + c];
    }
  }
  return { board: mb, hidden: mh };
}

function runLayer2Invariants() {
  let gamesChecked = 0;
  for (let g = 0; g < 200; g++) {
    const seed = 70000 + g;
    const rng = E.createPrng(seed);
    const st = E.createInitialState({ seed, rules: { cannonChain: g % 2 === 0, darkCapture: 'enemy', drawLimit: 50, forbidChase: true } });
    const historyCodes = [E.toBoardCode(st, true)];

    for (let step = 0; step < 30 && st.status === 'playing'; step++) {
      // Piece conservation: revealed + hidden + captured === 32
      let rev = 0, hid = 0;
      for (let i = 0; i < 32; i++) {
        if (st.hidden[i]) hid++;
        else if (st.board[i] !== 0) rev++;
      }
      assert.equal(rev + hid + st.captured.length, 32, 'Piece conservation violated');

      // Zero-leak public state invariant
      const pub = E.getPublicState(st);
      assert.equal(pub.hiddenCount, hid);
      for (let i = 0; i < 32; i++) {
        if (st.hidden[i]) assert.equal(pub.publicBoard[i], E.HIDDEN_MARK);
      }

      const legal = E.getLegalMoves(st);
      if (!legal.length) break;
      const mv = legal[Math.floor(rng() * legal.length)];
      assert.equal(E.applyMove(st, mv).ok, true);
      historyCodes.push(E.toBoardCode(st, true));
    }

    // Terminal lock check if finished
    if (st.status !== 'playing') {
      assert.equal(E.getLegalMoves(st).length, 0);
      assert.equal(E.applyMove(st, { type: 'flip', from: 0, to: 0 }).ok, false);
    }

    // Undo all the way back to ply 0 and check exact symmetry
    for (let step = historyCodes.length - 2; step >= 0; step--) {
      assert.equal(E.undoMove(st).ok, true);
      assert.equal(E.toBoardCode(st, true), historyCodes[step], 'Undo state mismatch');
    }
    // Redo all the way forward
    for (let step = 1; step < historyCodes.length; step++) {
      assert.equal(E.redoMove(st).ok, true);
      assert.equal(E.toBoardCode(st, true), historyCodes[step], 'Redo state mismatch');
    }
    gamesChecked++;
  }

  // Horizontal mirror symmetry on legal moves & static evaluation
  const symSt = E.fromBoardCode('DC1|K.R.n.p./.A.C.b.c/..P.N.r./.p.B.a.k|r|-|0|c0del50f1|');
  const mirrored = mirrorBoardHorizontal(symSt.board, symSt.hidden);
  const symSt2 = E.createInitialState({ board: mirrored.board, hidden: mirrored.hidden, turn: 'r', rules: symSt.rules });
  assert.equal(E.getLegalMoves(symSt).length, E.getLegalMoves(symSt2).length, 'Mirror legal move count mismatch');
  const ev1 = AI.evaluateBoard(E.getPublicState(symSt).publicBoard, 'r', {}, symSt.rules);
  const ev2 = AI.evaluateBoard(E.getPublicState(symSt2).publicBoard, 'r', {}, symSt2.rules);
  assert.equal(ev1, ev2, 'Mirror static evaluation asymmetry');

  console.log(`[Layer 2] Property Invariants & Symmetry: PASS (${gamesChecked} full undo/redo games + mirror symmetry)`);
}

// =========================================================================
// LAYER 3: AI Tactical & Endgame Regression
// =========================================================================
function runLayer3Tactics() {
  const cases = [
    { name: 'Pawn slays General', code: 'DC1|..k...../..P...../......../....K...|r|-|0|c0del50f1|', from: 10, to: 2 },
    { name: 'Cannon jumps screen to slay General', code: 'DC1|C..p...k/......../....K.../........|r|-|0|c0del50f1|', from: 0, to: 7 },
    { name: 'Chariot rescues General from Pawn', code: 'DC1|..K.p.../....R.../......../.....a..|r|-|0|c0del50f1|', from: 12, to: 4 },
    { name: 'Exact solved endgame detection', code: 'DC1|..k...../..P...../......../........|r|-|0|c0del50f1|', from: 10, to: 2, expectExact: true }
  ];
  for (const tc of cases) {
    const st = E.fromBoardCode(tc.code);
    const pub = E.getPublicState(st);
    const res = AI.chooseMove(pub, 6);
    assert.equal(res.move.from, tc.from, `L6 failed ${tc.name}`);
    assert.equal(res.move.to, tc.to, `L6 failed ${tc.name}`);
    if (tc.expectExact) {
      const ev = AI.evaluatePosition(pub, { strength: 'deep', opponentLevel: 6 });
      assert.equal(ev.exact, true, 'Expected exact solved endgame flag');
    }
  }
  console.log(`[Layer 3] AI Tactical & Endgame Regression: PASS (${cases.length}/${cases.length})`);
}

// =========================================================================
// LAYER 5: P2P Fault Injection & FIPS 180-4 SHA-256 Anti-Cheat Adversarial
// =========================================================================
function runLayer5P2pSecurity() {
  // 1. 250 SHA-256 FIPS 180-4 vectors vs Node crypto
  const vectors = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), '台灣暗棋|SHA-256|測試🔥'];
  for (let i = 0; i < 244; i++) vectors.push(`room-${i}|seed-${i * 7919}|nonce-${i.toString(36)}`);
  for (const v of vectors) {
    const expected = crypto.createHash('sha256').update(v, 'utf8').digest('hex');
    const actual = E.sha256Hex(v);
    assert.equal(actual, expected, `SHA-256 mismatch on vector length ${v.length}`);
  }

  // 2. Adversarial Commit-Reveal & Replay/Tamper Fault Injection
  const host = PvP.createDarkChessProtocol('7392', 'matchA', 'host', E);
  const guest = PvP.createDarkChessProtocol('7392', 'matchA', 'guest', E);
  const cH = host.beginRound(1);
  const cG = guest.beginRound(1);

  // Attack 1: Reveal before commit
  assert.equal(host.receiveReveal({ type: 'dc_reveal', matchId: 'matchA', round: 1, role: 'guest', seed: 'aa', nonce: 'bb' }).ok, false);
  // Attack 2: Malformed commit hash
  assert.equal(host.receiveCommit({ ...cG, commit: 'not-a-hex-hash' }).ok, false);
  // Attack 3: Wrong role spoofing
  assert.equal(host.receiveCommit({ ...cG, role: 'host' }).ok, false);
  // Attack 4: Stale round / matchId
  assert.equal(host.receiveCommit({ ...cG, matchId: 'oldMatch' }).ok, false);
  assert.equal(host.receiveCommit({ ...cG, round: 99 }).ok, false);

  // Legitimate commit exchange
  const rH = host.receiveCommit(cG);
  const rG = guest.receiveCommit(cH);
  assert.equal(rH.ok, true);
  assert.equal(rG.ok, true);

  // Attack 5: Duplicate commit
  assert.equal(host.receiveCommit(cG).ok, false);
  // Attack 6: Tampered seed on reveal
  assert.equal(host.receiveReveal({ ...rG.revealPacket, seed: rG.revealPacket.seed + 'f' }).ok, false);
  // Attack 7: Tampered nonce on reveal
  assert.equal(host.receiveReveal({ ...rG.revealPacket, nonce: '0000' }).ok, false);

  // Legitimate reveal exchange -> bit-identical boards
  const bH = host.receiveReveal(rG.revealPacket);
  const bG = guest.receiveReveal(rH.revealPacket);
  assert.equal(bH.ok, true);
  assert.equal(bG.ok, true);
  assert.deepEqual(Array.from(bH.board), Array.from(bG.board));

  // Attack 8: Duplicate reveal
  assert.equal(host.receiveReveal(rG.revealPacket).ok, false);

  // Attack 9–13: Move packet fault injection (out-of-order, duplicate, stale match, bad coords, bad type)
  assert.equal(host.validateMovePacket({ type: 'dc_move', matchId: 'matchA', round: 1, seq: 2, move: { type: 'flip', from: 0, to: 0 } }).ok, false);
  assert.equal(host.validateMovePacket({ type: 'dc_move', matchId: 'matchA', round: 1, seq: 1, move: { type: 'flip', from: 0, to: 0 } }).ok, true);
  assert.equal(host.validateMovePacket({ type: 'dc_move', matchId: 'matchA', round: 1, seq: 1, move: { type: 'flip', from: 0, to: 0 } }).ok, false);
  assert.equal(host.validateMovePacket({ type: 'dc_move', matchId: 'stale', round: 1, seq: 2, move: { type: 'flip', from: 1, to: 1 } }).ok, false);
  assert.equal(host.validateMovePacket({ type: 'dc_move', matchId: 'matchA', round: 1, seq: 2, move: { type: 'flip', from: 99, to: 0 } }).ok, false);
  assert.equal(host.validateMovePacket({ type: 'dc_move', matchId: 'matchA', round: 1, seq: 2, move: { type: 'hack', from: 0, to: 0 } }).ok, false);

  // Attack 14: Spectator snapshot zero-leak audit
  const st = E.createInitialState({ board: bH.board, hidden: new Uint8Array(32).fill(1) });
  E.applyMove(st, { type: 'flip', from: 0, to: 0 });
  const snap = E.buildSpectatorSnapshot(st);
  const snapJson = JSON.stringify(snap);
  assert.equal(snap.hiddenCount, 31);
  assert.equal(snap.publicBoard[0], bH.board[0]);
  for (let i = 1; i < 32; i++) assert.equal(snap.publicBoard[i], E.HIDDEN_MARK);
  assert.ok(!snapJson.includes('"board"'), 'Spectator snapshot must never include raw board');

  console.log(`[Layer 5] P2P Fault Injection & SHA-256 Anti-Cheat: PASS (250 SHA-256 vectors + 14 attack simulations)`);
}

runLayer1Differential();
runLayer2Invariants();
runLayer3Tactics();
runLayer5P2pSecurity();
console.log('ALL AUDIT LAYERS (1, 2, 3, 5) PASSED!');
