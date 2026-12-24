import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');
const Classics = require('../classics.js');
const PvP = require('../pvp.js');

test('first flip determines colors and switches turn', () => {
  const st = E.createInitialState({ seed: 12345 });
  assert.equal(st.turn, null);
  assert.equal(st.firstColor, null);
  const targetPiece = st.board[5];
  const expectedColor = E.colorOf(targetPiece);
  const res = E.applyMove(st, { type: 'flip', from: 5, to: 5 });
  assert.equal(res.ok, true);
  assert.equal(st.hidden[5], 0);
  assert.equal(st.firstColor, expectedColor);
  assert.equal(st.turn, E.opposite(expectedColor));
});

test('General cannot eat Pawn, Pawn eats General, Cannon jumps exactly 1 piece', () => {
  assert.equal(E.canRankCapture(7, 1), false);
  assert.equal(E.canRankCapture(1, 7), true);
  assert.equal(E.canRankCapture(6, 5), true);
  assert.equal(E.canRankCapture(5, 6), false);
  assert.equal(E.canRankCapture(2, 1), false); // Cannon cannot adjacent-eat
  assert.equal(E.canRankCapture(2, 7), false);

  const st = E.fromBoardCode('DC1|C.p.k.../......../......../........|r|-|0|c0del50f1|');
  const legal = E.getLegalMoves(st);
  assert.ok(legal.some(m => m.type === 'capture' && m.from === 0 && m.to === 4));
  // Cannot jump over 2 pieces
  const st2 = E.fromBoardCode('DC1|C.p.P.k./......../......../........|r|-|0|c0del50f1|');
  const legal2 = E.getLegalMoves(st2);
  assert.ok(!legal2.some(m => m.from === 0 && m.to === 6));
});

test('Cannon darkCapture modes: enemy vs off vs always', () => {
  // enemy mode: dark_capture own piece flips it in place, cannon does not move
  const stOwn = E.fromBoardCode('DC1|C.p.?R.../......../....k.../........|r|-|0|c0del50f1|');
  const rOwn = E.applyMove(stOwn, { type: 'dark_capture', from: 0, to: 4 });
  assert.equal(rOwn.ok, true);
  assert.equal(stOwn.board[0], 2);  // Cannon stayed at A1
  assert.equal(stOwn.board[4], 4);  // Red Chariot revealed at E1
  assert.equal(stOwn.hidden[4], 0);
  assert.equal(stOwn.turn, 'b');

  // enemy mode: dark_capture enemy piece eats it
  const stEn = E.fromBoardCode('DC1|C.p.?r.../......../....k.../........|r|-|0|c0del50f1|');
  const rEn = E.applyMove(stEn, { type: 'dark_capture', from: 0, to: 4 });
  assert.equal(rEn.ok, true);
  assert.equal(stEn.board[0], 0);
  assert.equal(stEn.board[4], 2);
  assert.equal(stEn.captured.includes(-4), true);

  // off mode: dark_capture not legal
  const stOff = E.fromBoardCode('DC1|C.p.?r.../......../....k.../........|r|-|0|c0dol50f1|');
  assert.ok(!E.getLegalMoves(stOff).some(m => m.type === 'dark_capture'));

  // always mode: dark_capture own piece still eats it
  const stAlw = E.fromBoardCode('DC1|C.p.?R.../......../....k.../........|r|-|0|c0dal50f1|');
  const rAlw = E.applyMove(stAlw, { type: 'dark_capture', from: 0, to: 4 });
  assert.equal(rAlw.ok, true);
  assert.equal(stAlw.board[0], 0);
  assert.equal(stAlw.board[4], 2);
  assert.equal(stAlw.captured.includes(4), true);
});

test('Cannon chain capture option works and allows end_chain', () => {
  const st = E.fromBoardCode('DC1|C.P.k.../......../....p.../....r...|r|-|0|c1del50f1|');
  const r1 = E.applyMove(st, { type: 'capture', from: 0, to: 4 });
  assert.equal(r1.ok, true);
  assert.equal(st.turn, 'r');
  assert.equal(st.chainSquare, 4);

  const chainMoves = E.getLegalMoves(st);
  assert.ok(chainMoves.some(m => m.type === 'capture' && m.from === 4 && m.to === 28));
  assert.ok(chainMoves.some(m => m.type === 'end_chain'));

  const r2 = E.applyMove(st, { type: 'capture', from: 4, to: 28 });
  assert.equal(r2.ok, true);
  assert.equal(st.chainSquare, -1);
  assert.equal(st.turn, 'b');
});

test('No-progress draw limit and forbidChase rule', () => {
  const stDraw = E.fromBoardCode('DC1|K......./......../......../.......k|r|-|49|c0del50f1|');
  const r = E.applyMove(stDraw, { type: 'move', from: 0, to: 1 });
  assert.equal(r.ok, true);
  assert.equal(stDraw.status, 'draw');
  assert.equal(stDraw.reason, 'no_progress');

  // Perpetual chase forbidden on 3rd repetition
  const stChase = E.fromBoardCode('DC1|R.n...../......../......../.......k|r|-|0|c0del50f1|');
  // Repeat R chasing n back and forth
  assert.equal(E.applyMove(stChase, { type: 'move', from: 0, to: 1 }).ok, true); // R to B1 chasing C1(n)
  assert.equal(E.applyMove(stChase, { type: 'move', from: 2, to: 3 }).ok, true); // n to D1
  assert.equal(E.applyMove(stChase, { type: 'move', from: 1, to: 0 }).ok, true); // R to A1
  assert.equal(E.applyMove(stChase, { type: 'move', from: 3, to: 2 }).ok, true); // n to C1 (rep 2)
  assert.equal(E.applyMove(stChase, { type: 'move', from: 0, to: 1 }).ok, true); // R to B1
  assert.equal(E.applyMove(stChase, { type: 'move', from: 2, to: 3 }).ok, true); // n to D1
  assert.equal(E.applyMove(stChase, { type: 'move', from: 1, to: 0 }).ok, true); // R to A1
  assert.equal(E.applyMove(stChase, { type: 'move', from: 3, to: 2 }).ok, true); // n to C1 (rep 3 -> draw because n isn't chasing)
  // Now test direct 3rd repetition by chasing side
  const stCh2 = E.fromBoardCode('DC1|R.n...../......../......../.......k|r|-|0|c0del50f1|');
  // Pre-seed repCounts so moving R A1->B1 triggers 3rd repetition while chasing n at C1
  const sim = E.cloneState(stCh2);
  E.applyMove(sim, { type: 'move', from: 0, to: 1 });
  const chaseKey = E.positionKey(sim);
  stCh2.repCounts[chaseKey] = 2;
  const blocked = E.applyMove(stCh2, { type: 'move', from: 0, to: 1 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'forbidden_chase');
});

test('Undo/Redo restores hidden state and record export/import roundtrips', () => {
  const st = E.createInitialState({ seed: 999 });
  const snap0 = E.toBoardCode(st, true);
  E.applyMove(st, { type: 'flip', from: 10, to: 10 });
  E.applyMove(st, { type: 'flip', from: 11, to: 11 });
  const rec = E.exportRecord(st, true);
  const imported = E.importRecord(rec);
  assert.ok(imported);
  assert.equal(E.toBoardCode(imported.state, true), E.toBoardCode(st, true));

  E.undoMove(st);
  E.undoMove(st);
  assert.equal(E.toBoardCode(st, true), snap0);
  assert.equal(st.hidden[10], 1);
  E.redoMove(st);
  assert.equal(st.hidden[10], 0);
});

test('All classics.js study items have 100% legal move sequences', () => {
  assert.ok(Classics.ITEMS.length >= 8);
  for (const item of Classics.ITEMS) {
    const st = E.fromBoardCode(item.startCode);
    assert.ok(st, 'Valid startCode for ' + item.id);
    for (const tok of item.moves) {
      const mFlip = /^F:([A-H][1-4])/i.exec(tok);
      const mMove = /^([A-H][1-4])([-x×*])([A-H][1-4])/i.exec(tok);
      let mv = null;
      if (mFlip) { const s = E.parseSq(mFlip[1]); mv = { type: 'flip', from: s, to: s }; }
      else if (mMove) {
        mv = {
          type: mMove[2] === '-' ? 'move' : mMove[2] === '*' ? 'dark_capture' : 'capture',
          from: E.parseSq(mMove[1]), to: E.parseSq(mMove[3])
        };
      }
      assert.ok(mv, 'Parsed token ' + tok + ' in ' + item.id);
      const res = E.applyMove(st, mv);
      assert.equal(res.ok, true, `Illegal move ${tok} in ${item.id}: ${res.error}`);
    }
  }
});

test('opponentLevel adjusts win probability without hiding blunders', () => {
  const st = E.fromBoardCode('DC1|K.R.n.p./.A.C.b.c/..P.N.r./.p.B.a.k|r|-|0|c0del50f1|');
  const pub = E.getPublicState(st);
  const evL1 = AI.evaluatePosition(pub, { strength: 'fast', opponentLevel: 1 });
  const evL6 = AI.evaluatePosition(pub, { strength: 'fast', opponentLevel: 6 });
  assert.ok(evL1.winProbRed > evL6.winProbRed, 'Expected higher win prob against Lv.1 than Lv.6');
  assert.deepEqual(evL1.bestMove, evL6.bestMove, 'Best move recommendation must not weaken');
});

test('Spectator snapshot & Commit-Reveal protocol zero-leak checks', () => {
  const st = E.createInitialState({ seed: 777 });
  const snap = E.buildSpectatorSnapshot(st);
  assert.ok(snap.publicBoard.every(v => v === E.HIDDEN_MARK));
  assert.equal(snap.hiddenCount, 32);

  const pHost = PvP.createDarkChessProtocol('4821', 'm1', 'host', E);
  const pGuest = PvP.createDarkChessProtocol('4821', 'm1', 'guest', E);
  const cH = pHost.beginRound(1);
  const cG = pGuest.beginRound(1);
  const rG = pGuest.receiveCommit(cH);
  const rH = pHost.receiveCommit(cG);
  assert.equal(rG.ok, true);
  assert.equal(rH.ok, true);
  const bH = pHost.receiveReveal(rG.revealPacket);
  const bG = pGuest.receiveReveal(rH.revealPacket);
  assert.equal(bH.ok, true);
  assert.equal(bG.ok, true);
  assert.deepEqual(Array.from(bH.board), Array.from(bG.board));

  // Negative Commit-Reveal & Replay checks (kills M10 & M12)
  assert.equal(E.verifyCommit(cH.commit, '4821', 'm1', 1, 'host', 'tampered-seed', 'bad-nonce'), false);
  assert.equal(pHost.validateMovePacket({ type: 'dc_move', matchId: 'm1', round: 1, seq: 1, move: { type: 'flip', from: 0, to: 0 } }).ok, true);
  const dupRes = pHost.validateMovePacket({ type: 'dc_move', matchId: 'm1', round: 1, seq: 1, move: { type: 'flip', from: 0, to: 0 } });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.error, 'duplicate_seq');
});
