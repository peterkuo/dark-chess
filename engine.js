'use strict';

// Taiwan 4x8 Dark Chess (Banqi) core engine, rule variants, notation, and FIPS 180-4 SHA-256 Commit-Reveal.
const DarkChessEngine = (() => {
  const ROWS = 4;
  const COLS = 8;
  const SIZE = 32;
  const HIDDEN_MARK = 99;

  // Piece codes: +1..+7 Red, -1..-7 Black
  // 1: Pawn (兵/卒), 2: Cannon (炮/包), 3: Horse (傌/馬), 4: Chariot (俥/車),
  // 5: Elephant (相/象), 6: Advisor (仕/士), 7: General (帥/將)
  const FULL_DECK = [
    7, 6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1, 1,
    -7, -6, -6, -5, -5, -4, -4, -3, -3, -2, -2, -1, -1, -1, -1, -1
  ];

  const PIECE_COUNTS = {
    7: 1, 6: 2, 5: 2, 4: 2, 3: 2, 2: 2, 1: 5,
    '-7': 1, '-6': 2, '-5': 2, '-4': 2, '-3': 2, '-2': 2, '-1': 5
  };

  const CHAR_MAP = {
    7: '帥', 6: '仕', 5: '相', 4: '俥', 3: '傌', 2: '炮', 1: '兵',
    '-7': '將', '-6': '士', '-5': '象', '-4': '車', '-3': '馬', '-2': '包', '-1': '卒'
  };

  const CODE_TO_LETTER = {
    7: 'K', 6: 'A', 5: 'B', 4: 'R', 3: 'N', 2: 'C', 1: 'P',
    '-7': 'k', '-6': 'a', '-5': 'b', '-4': 'r', '-3': 'n', '-2': 'c', '-1': 'p'
  };
  const LETTER_TO_CODE = Object.fromEntries(Object.entries(CODE_TO_LETTER).map(([k, v]) => [v, Number(k)]));

  const DEFAULT_RULES = Object.freeze({
    cannonChain: false,     // false: single jump capture; true: multi-jump chain
    darkCapture: 'enemy',   // 'enemy' (flip: eat enemy, reveal own in place) | 'off' | 'always' (eat both)
    drawLimit: 50,          // ply without flip or capture (0 = disabled)
    forbidChase: true       // true: unilateral 3-fold perpetual chase forbidden; false: 3-fold always draw
  });

  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function normalizeRules(rules) {
    const r = rules || {};
    const darkCapture = (r.darkCapture === 'off' || r.darkCapture === 'always' || r.darkCapture === 'enemy')
      ? r.darkCapture : DEFAULT_RULES.darkCapture;
    const dl = Number(r.drawLimit);
    const drawLimit = Number.isFinite(dl) && dl >= 0 ? Math.floor(dl) : DEFAULT_RULES.drawLimit;
    return {
      cannonChain: Boolean(r.cannonChain),
      darkCapture,
      drawLimit,
      forbidChase: r.forbidChase === undefined ? DEFAULT_RULES.forbidChase : Boolean(r.forbidChase)
    };
  }

  function colorOf(piece) {
    if (piece > 0 && piece <= 7) return 'r';
    if (piece < 0 && piece >= -7) return 'b';
    return null;
  }

  function opposite(color) {
    return color === 'r' ? 'b' : color === 'b' ? 'r' : null;
  }

  function rankOf(piece) {
    return Math.abs(piece);
  }

  function pieceLabel(piece) {
    return CHAR_MAP[piece] || '';
  }

  function sqName(idx) {
    const r = Math.floor(idx / COLS);
    const c = idx % COLS;
    return String.fromCharCode(65 + c) + (r + 1);
  }

  function parseSq(str) {
    if (typeof str !== 'string' || str.length !== 2) return -1;
    const c = str.toUpperCase().charCodeAt(0) - 65;
    const r = str.charCodeAt(1) - 49;
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return -1;
    return r * COLS + c;
  }

  // Standard Taiwan Dark Chess capture hierarchy (non-cannon adjacent capture).
  function canRankCapture(attackerRank, targetRank) {
    if (attackerRank === 2) return false; // Cannon cannot capture orthogonally adjacent without screen
    if (attackerRank === 7 && targetRank === 1) return false; // General cannot capture Pawn
    if (attackerRank === 1 && targetRank === 7) return true;  // Pawn captures General
    return attackerRank >= targetRank;
  }

  function canPieceCapture(attacker, target, isCannonJump) {
    if (!attacker || !target || attacker === HIDDEN_MARK || target === HIDDEN_MARK) return false;
    if (colorOf(attacker) === colorOf(target)) return false;
    if (isCannonJump) return rankOf(attacker) === 2;
    return canRankCapture(rankOf(attacker), rankOf(target));
  }

  // ---------------- Pure JS FIPS 180-4 SHA-256 ----------------
  const SHA_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  function sha256Hex(input) {
    const bytes = typeof input === 'string' ? utf8Bytes(input) : input;
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ ((~e) & g);
        const t1 = (h + S1 + ch + SHA_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(v => v.toString(16).padStart(8, '0')).join('');
  }

  function randomHex(bytesLen) {
    const arr = new Uint8Array(bytesLen || 16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }

  function makeCommit(roomCode, matchId, round, role, payload, nonce) {
    return sha256Hex([
      String(roomCode || ''),
      String(matchId || ''),
      String(round ?? 0),
      String(role || ''),
      String(payload || ''),
      String(nonce || '')
    ].join('|'));
  }

  function verifyCommit(commitHex, roomCode, matchId, round, role, payload, nonce) {
    if (typeof commitHex !== 'string' || !/^[0-9a-f]{64}$/i.test(commitHex)) return false;
    return makeCommit(roomCode, matchId, round, role, payload, nonce) === commitHex.toLowerCase();
  }

  // Deterministic Fisher-Yates shuffle from combined seeds via SHA-256 counter mode.
  function deriveBoardFromSeeds(seedA, seedB) {
    const deck = Int8Array.from(FULL_DECK);
    for (let i = SIZE - 1; i > 0; i--) {
      const hash = sha256Hex(String(seedA) + ':' + String(seedB) + ':' + i);
      const val = parseInt(hash.slice(0, 8), 16) >>> 0;
      const j = val % (i + 1);
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  }

  // Deterministic Mulberry32 PRNG for local seeded games & tests.
  function createPrng(seed) {
    let s = (Number(seed) >>> 0) || 0x9e3779b9;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleDeck(seed) {
    const deck = Int8Array.from(FULL_DECK);
    const rng = seed !== undefined && seed !== null ? createPrng(seed) : Math.random;
    for (let i = SIZE - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  }

  // ---------------- State Creation & Cloning ----------------
  function createInitialState(opts) {
    const o = opts || {};
    const rules = normalizeRules(o.rules);
    let board, hidden;
    if (o.board) {
      board = Int8Array.from(o.board);
      hidden = o.hidden ? Uint8Array.from(o.hidden) : new Uint8Array(SIZE);
    } else if (o.seedA !== undefined && o.seedB !== undefined) {
      board = deriveBoardFromSeeds(o.seedA, o.seedB);
      hidden = new Uint8Array(SIZE).fill(1);
    } else {
      board = shuffleDeck(o.seed);
      hidden = new Uint8Array(SIZE).fill(1);
    }

    const state = {
      board,
      hidden,
      turn: o.turn || null,           // null before first flip; 'r' or 'b' once assigned
      firstColor: o.firstColor || null,
      chainSquare: o.chainSquare !== undefined ? o.chainSquare : -1,
      noProgressPly: o.noProgressPly || 0,
      ply: o.ply || 0,
      rules,
      captured: o.captured ? o.captured.slice() : [],
      history: [],
      redoStack: [],
      repCounts: Object.create(null),
      chaseStreak: { r: 0, b: 0, lastTarget: { r: -1, b: -1 } },
      status: 'playing',              // 'playing' | 'r_win' | 'b_win' | 'draw'
      reason: null,                   // 'captured_all' | 'no_moves' | 'no_progress' | 'repetition' | 'chase_loss' | 'resign' | 'timeout' | 'agreement'
      initialSnapshot: null
    };

    const key = positionKey(state);
    state.repCounts[key] = 1;
    state.initialSnapshot = snapshotBase(state);
    evaluateTerminal(state);
    return state;
  }

  function snapshotBase(state) {
    return {
      board: Array.from(state.board),
      hidden: Array.from(state.hidden),
      turn: state.turn,
      firstColor: state.firstColor,
      chainSquare: state.chainSquare,
      noProgressPly: state.noProgressPly,
      rules: { ...state.rules },
      captured: state.captured.slice()
    };
  }

  function cloneState(state) {
    return {
      board: Int8Array.from(state.board),
      hidden: Uint8Array.from(state.hidden),
      turn: state.turn,
      firstColor: state.firstColor,
      chainSquare: state.chainSquare,
      noProgressPly: state.noProgressPly,
      ply: state.ply,
      rules: { ...state.rules },
      captured: state.captured.slice(),
      history: state.history.map(h => ({ ...h })),
      redoStack: state.redoStack.map(h => ({ ...h })),
      repCounts: Object.assign(Object.create(null), state.repCounts),
      chaseStreak: {
        r: state.chaseStreak.r,
        b: state.chaseStreak.b,
        lastTarget: { ...state.chaseStreak.lastTarget }
      },
      status: state.status,
      reason: state.reason,
      initialSnapshot: state.initialSnapshot ? {
        ...state.initialSnapshot,
        board: state.initialSnapshot.board.slice(),
        hidden: state.initialSnapshot.hidden.slice(),
        rules: { ...state.initialSnapshot.rules },
        captured: state.initialSnapshot.captured.slice()
      } : null
    };
  }

  function positionKey(state) {
    let s = '';
    for (let i = 0; i < SIZE; i++) {
      if (state.hidden[i]) s += '?';
      else if (state.board[i] === 0) s += '.';
      else s += CODE_TO_LETTER[state.board[i]];
    }
    return s + '|' + (state.turn || '-') + '|' + state.chainSquare;
  }

  // Strictly public view: zero secret hidden piece information.
  function getPublicState(state) {
    const publicBoard = new Int8Array(SIZE);
    const revealedCounts = Object.create(null);
    const capturedCounts = Object.create(null);
    let hiddenTotal = 0;

    for (let i = 0; i < SIZE; i++) {
      if (state.hidden[i]) {
        publicBoard[i] = HIDDEN_MARK;
        hiddenTotal++;
      } else {
        const p = state.board[i];
        publicBoard[i] = p;
        if (p !== 0) revealedCounts[p] = (revealedCounts[p] || 0) + 1;
      }
    }
    for (const p of state.captured) {
      capturedCounts[p] = (capturedCounts[p] || 0) + 1;
    }

    // Remaining unrevealed pool inferred strictly from standard 32-piece set minus revealed minus captured.
    const unrevealedCounts = Object.create(null);
    let inferredSum = 0;
    for (const [k, maxCnt] of Object.entries(PIECE_COUNTS)) {
      const rem = Math.max(0, maxCnt - (revealedCounts[k] || 0) - (capturedCounts[k] || 0));
      if (rem > 0) {
        unrevealedCounts[k] = rem;
        inferredSum += rem;
      }
    }
    // Missing pieces in a composed position are not face-down pieces.
    const poolKnown = hiddenTotal === 0 || inferredSum === hiddenTotal;
    if (!hiddenTotal) {
      for (const key of Object.keys(unrevealedCounts)) delete unrevealedCounts[key];
      inferredSum = 0;
    }
    return {
      publicBoard,
      hiddenCount: hiddenTotal,
      poolKnown,
      unrevealedCounts,
      unrevealedSum: inferredSum,
      turn: state.turn,
      firstColor: state.firstColor,
      chainSquare: state.chainSquare,
      noProgressPly: state.noProgressPly,
      ply: state.ply,
      rules: { ...state.rules },
      captured: state.captured.slice(),
      repCounts: Object.assign(Object.create(null), state.repCounts),
      status: state.status,
      reason: state.reason
    };
  }

  function buildSpectatorSnapshot(state) {
    const pub = getPublicState(state);
    return {
      publicBoard: Array.from(pub.publicBoard),
      hiddenCount: pub.hiddenCount,
      unrevealedCounts: pub.unrevealedCounts,
      turn: pub.turn,
      firstColor: pub.firstColor,
      chainSquare: pub.chainSquare,
      noProgressPly: pub.noProgressPly,
      ply: pub.ply,
      rules: pub.rules,
      captured: pub.captured,
      status: pub.status,
      reason: pub.reason,
      lastMove: state.history.length ? sanitizeMoveForPublic(state.history[state.history.length - 1]) : null
    };
  }

  function sanitizeMoveForPublic(entry) {
    return {
      type: entry.type,
      from: entry.from,
      to: entry.to,
      piece: entry.piece,
      captured: entry.captured || 0,
      revealed: entry.revealed || 0,
      color: entry.color,
      notation: entry.notation
    };
  }

  // ---------------- Legal Move Generation (works on both full state & publicBoard) ----------------
  function getCannonTargets(boardOrPub, isHiddenFn, from, turn, rules) {
    const moves = [];
    const r0 = Math.floor(from / COLS);
    const c0 = from % COLS;
    for (const [dr, dc] of DIRS) {
      let r = r0 + dr, c = c0 + dc;
      let screenFound = false;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
        const idx = r * COLS + c;
        const p = boardOrPub[idx];
        const hid = isHiddenFn(idx);
        if (p !== 0 || hid) {
          if (!screenFound) {
            screenFound = true;
          } else {
            if (hid) {
              if (rules.darkCapture !== 'off') {
                moves.push({ type: 'dark_capture', from, to: idx });
              }
            } else if (colorOf(p) === opposite(turn)) {
              moves.push({ type: 'capture', from, to: idx, isCannon: true });
            }
            break;
          }
        }
        r += dr;
        c += dc;
      }
    }
    return moves;
  }

  // Check if moving piece at `from` to `to` (quiet move) attacks an enemy piece that cannot safely counter-capture.
  function findChasedTarget(board, hidden, from, to, turn) {
    const piece = board[from];
    const rk = rankOf(piece);
    const enemy = opposite(turn);
    const r0 = Math.floor(to / COLS);
    const c0 = to % COLS;

    if (rk === 2) {
      // Simulate cannon at `to`
      const origFrom = board[from];
      board[from] = 0;
      board[to] = origFrom;
      const targets = [];
      for (const [dr, dc] of DIRS) {
        let r = r0 + dr, c = c0 + dc, screen = false;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
          const idx = r * COLS + c;
          if (board[idx] !== 0 || hidden[idx]) {
            if (!screen) screen = true;
            else {
              if (!hidden[idx] && colorOf(board[idx]) === enemy) targets.push(idx);
              break;
            }
          }
          r += dr; c += dc;
        }
      }
      board[to] = 0;
      board[from] = origFrom;
      return targets.length ? targets[0] : -1;
    }

    for (const [dr, dc] of DIRS) {
      const r = r0 + dr, c = c0 + dc;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
      const idx = r * COLS + c;
      if (hidden[idx] || board[idx] === 0) continue;
      if (colorOf(board[idx]) === enemy) {
        const tRk = rankOf(board[idx]);
        // Chasing = can capture target, and target cannot capture back
        if (canRankCapture(rk, tRk) && !canRankCapture(tRk, rk)) {
          return idx;
        }
      }
    }
    return -1;
  }

  function generatePseudoMoves(state) {
    if (state.status !== 'playing') return [];
    const { board, hidden, turn, chainSquare, rules } = state;
    const isHidden = idx => hidden[idx] === 1;

    // Before first flip: any hidden square can be flipped.
    if (turn === null) {
      const flips = [];
      for (let i = 0; i < SIZE; i++) {
        if (hidden[i]) flips.push({ type: 'flip', from: i, to: i });
      }
      return flips;
    }

    // In the middle of a cannon chain capture: only further cannon jump captures or end_chain.
    if (chainSquare >= 0) {
      const jumps = getCannonTargets(board, isHidden, chainSquare, turn, rules);
      jumps.push({ type: 'end_chain', from: chainSquare, to: chainSquare });
      return jumps;
    }

    const moves = [];
    for (let i = 0; i < SIZE; i++) {
      if (hidden[i]) {
        moves.push({ type: 'flip', from: i, to: i });
        continue;
      }
      const p = board[i];
      if (p === 0 || colorOf(p) !== turn) continue;
      const rk = rankOf(p);
      const r0 = Math.floor(i / COLS);
      const c0 = i % COLS;

      // Orthogonal adjacent move / non-cannon capture
      for (const [dr, dc] of DIRS) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        const idx = r * COLS + c;
        if (hidden[idx]) continue;
        const target = board[idx];
        if (target === 0) {
          moves.push({ type: 'move', from: i, to: idx });
        } else if (colorOf(target) !== turn && canRankCapture(rk, rankOf(target))) {
          moves.push({ type: 'capture', from: i, to: idx, isCannon: false });
        }
      }

      // Cannon jump captures
      if (rk === 2) {
        const cMoves = getCannonTargets(board, isHidden, i, turn, rules);
        for (const m of cMoves) moves.push(m);
      }
    }
    return moves;
  }

  function isForbiddenChaseMove(state, move) {
    if (!state.rules.forbidChase || move.type !== 'move' || !state.turn) return false;
    const chased = findChasedTarget(state.board, state.hidden, move.from, move.to, state.turn);
    if (chased < 0) return false;
    // Simulate next position key to see if this quiet chasing move triggers 3rd repetition
    const piece = state.board[move.from];
    state.board[move.from] = 0;
    state.board[move.to] = piece;
    const origTurn = state.turn;
    state.turn = opposite(origTurn);
    const nextKey = positionKey(state);
    state.turn = origTurn;
    state.board[move.to] = 0;
    state.board[move.from] = piece;

    const nextCount = (state.repCounts[nextKey] || 0) + 1;
    // Forbid if repeating 3rd time while actively chasing
    return nextCount >= 3;
  }

  function getLegalMoves(state) {
    const pseudo = generatePseudoMoves(state);
    if (!state.rules.forbidChase) return pseudo;
    return pseudo.filter(m => !isForbiddenChaseMove(state, m));
  }

  // Generate legal moves strictly from a publicBoard (used by AI and UI highlights).
  function getPublicLegalMoves(pub) {
    if (pub.status !== 'playing') return [];
    const board = pub.publicBoard;
    const isHidden = idx => board[idx] === HIDDEN_MARK;
    const turn = pub.turn;

    if (turn === null) {
      const flips = [];
      for (let i = 0; i < SIZE; i++) if (isHidden(i)) flips.push({ type: 'flip', from: i, to: i });
      return flips;
    }
    if (pub.chainSquare >= 0) {
      const jumps = getCannonTargets(board, isHidden, pub.chainSquare, turn, pub.rules);
      jumps.push({ type: 'end_chain', from: pub.chainSquare, to: pub.chainSquare });
      return jumps;
    }

    const moves = [];
    for (let i = 0; i < SIZE; i++) {
      if (isHidden(i)) {
        moves.push({ type: 'flip', from: i, to: i });
        continue;
      }
      const p = board[i];
      if (p === 0 || colorOf(p) !== turn) continue;
      const rk = rankOf(p);
      const r0 = Math.floor(i / COLS);
      const c0 = i % COLS;
      for (const [dr, dc] of DIRS) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        const idx = r * COLS + c;
        if (isHidden(idx)) continue;
        const target = board[idx];
        if (target === 0) {
          moves.push({ type: 'move', from: i, to: idx });
        } else if (colorOf(target) !== turn && canRankCapture(rk, rankOf(target))) {
          moves.push({ type: 'capture', from: i, to: idx, isCannon: false });
        }
      }
      if (rk === 2) {
        const cMoves = getCannonTargets(board, isHidden, i, turn, pub.rules);
        for (const m of cMoves) moves.push(m);
      }
    }
    if (!pub.rules.forbidChase) return moves;
    // Filter out forbidden 3-fold chase moves using publicBoard
    const hiddenArr = new Uint8Array(SIZE);
    for (let i = 0; i < SIZE; i++) if (isHidden(i)) hiddenArr[i] = 1;
    const tempBoard = Int8Array.from(board);
    for (let i = 0; i < SIZE; i++) if (hiddenArr[i]) tempBoard[i] = 0;
    const fakeState = {
      board: tempBoard,
      hidden: hiddenArr,
      turn: pub.turn,
      chainSquare: pub.chainSquare,
      rules: pub.rules,
      repCounts: pub.repCounts || Object.create(null)
    };
    return moves.filter(m => !isForbiddenChaseMove(fakeState, m));
  }

  function formatNotation(entry) {
    if (entry.type === 'flip') {
      return 'F:' + sqName(entry.to) + '(' + pieceLabel(entry.revealed) + ')';
    }
    if (entry.type === 'end_chain') {
      return 'END:' + sqName(entry.from);
    }
    if (entry.type === 'move') {
      return pieceLabel(entry.piece) + ' ' + sqName(entry.from) + '-' + sqName(entry.to);
    }
    if (entry.type === 'capture') {
      return pieceLabel(entry.piece) + ' ' + sqName(entry.from) + '×' + sqName(entry.to) + '(' + pieceLabel(entry.captured) + ')';
    }
    if (entry.type === 'dark_capture') {
      if (entry.captured) {
        return pieceLabel(entry.piece) + ' ' + sqName(entry.from) + '*×' + sqName(entry.to) + '(' + pieceLabel(entry.captured) + ')';
      }
      return pieceLabel(entry.piece) + ' ' + sqName(entry.from) + '*' + sqName(entry.to) + '(' + pieceLabel(entry.revealed) + ')';
    }
    return '';
  }

  function evaluateTerminal(state) {
    if (state.status !== 'playing') return;
    if (state.turn === null) return; // Game not yet started (waiting for first flip)

    // Check piece counts when no hidden pieces remain
    let hiddenCnt = 0, redCnt = 0, blackCnt = 0;
    for (let i = 0; i < SIZE; i++) {
      if (state.hidden[i]) hiddenCnt++;
      else if (state.board[i] > 0) redCnt++;
      else if (state.board[i] < 0) blackCnt++;
    }
    if (hiddenCnt === 0) {
      if (redCnt === 0 && blackCnt === 0) {
        state.status = 'draw';
        state.reason = 'no_moves';
        return;
      }
      if (redCnt === 0) {
        state.status = 'b_win';
        state.reason = 'captured_all';
        return;
      }
      if (blackCnt === 0) {
        state.status = 'r_win';
        state.reason = 'captured_all';
        return;
      }
    }

    // No-progress draw rule
    if (state.rules.drawLimit > 0 && state.noProgressPly >= state.rules.drawLimit && state.chainSquare < 0) {
      state.status = 'draw';
      state.reason = 'no_progress';
      return;
    }

    // Check legal moves for side to move
    const legal = getLegalMoves(state);
    if (legal.length === 0) {
      const pseudo = generatePseudoMoves(state);
      state.status = state.turn === 'r' ? 'b_win' : 'r_win';
      state.reason = pseudo.length > 0 ? 'chase_loss' : 'no_moves';
      return;
    }

    // Threefold repetition draw (for non-forbidden repetitions)
    const key = positionKey(state);
    if ((state.repCounts[key] || 0) >= 3 && state.chainSquare < 0) {
      state.status = 'draw';
      state.reason = 'repetition';
    }
  }

  function applyMove(state, move) {
    if (state.status !== 'playing') return { ok: false, error: 'game_over' };
    const legal = getLegalMoves(state);
    const matched = legal.find(m => m.type === move.type && m.from === move.from && m.to === move.to);
    if (!matched) {
      // Check if it was specifically blocked by perpetual chase
      const pseudo = generatePseudoMoves(state);
      if (pseudo.some(m => m.type === move.type && m.from === move.from && m.to === move.to)) {
        return { ok: false, error: 'forbidden_chase' };
      }
      return { ok: false, error: 'illegal_move' };
    }

    const prevTurn = state.turn;
    const prevFirstColor = state.firstColor;
    const prevChain = state.chainSquare;
    const prevNoProgress = state.noProgressPly;
    const prevChase = {
      r: state.chaseStreak.r,
      b: state.chaseStreak.b,
      lastTarget: { ...state.chaseStreak.lastTarget }
    };

    const entry = {
      type: matched.type,
      from: matched.from,
      to: matched.to,
      piece: 0,
      captured: 0,
      revealed: 0,
      color: prevTurn,
      prevTurn,
      prevFirstColor,
      prevChain,
      prevNoProgress,
      prevChase,
      posKeyAfter: '',
      notation: ''
    };

    if (matched.type === 'flip') {
      const revealed = state.board[matched.to];
      state.hidden[matched.to] = 0;
      entry.revealed = revealed;
      entry.piece = revealed;
      if (state.turn === null) {
        const c = colorOf(revealed);
        state.firstColor = c;
        entry.color = c;
        state.turn = opposite(c);
      } else {
        state.turn = opposite(state.turn);
      }
      state.noProgressPly = 0;
      state.chainSquare = -1;
      state.chaseStreak = { r: 0, b: 0, lastTarget: { r: -1, b: -1 } };
    } else if (matched.type === 'end_chain') {
      entry.piece = state.board[matched.from];
      state.chainSquare = -1;
      state.turn = opposite(state.turn);
    } else if (matched.type === 'move') {
      const piece = state.board[matched.from];
      const chased = findChasedTarget(state.board, state.hidden, matched.from, matched.to, state.turn);
      entry.piece = piece;
      state.board[matched.to] = piece;
      state.board[matched.from] = 0;
      state.noProgressPly++;
      state.chainSquare = -1;
      if (chased >= 0) {
        state.chaseStreak[state.turn]++;
        state.chaseStreak.lastTarget[state.turn] = chased;
      } else {
        state.chaseStreak[state.turn] = 0;
        state.chaseStreak.lastTarget[state.turn] = -1;
      }
      state.turn = opposite(state.turn);
    } else if (matched.type === 'capture') {
      const piece = state.board[matched.from];
      const target = state.board[matched.to];
      entry.piece = piece;
      entry.captured = target;
      state.board[matched.to] = piece;
      state.board[matched.from] = 0;
      state.captured.push(target);
      state.noProgressPly = 0;
      state.chaseStreak = { r: 0, b: 0, lastTarget: { r: -1, b: -1 } };

      if (matched.isCannon && state.rules.cannonChain) {
        const nextJumps = getCannonTargets(state.board, idx => state.hidden[idx] === 1, matched.to, state.turn, state.rules);
        if (nextJumps.length > 0) {
          state.chainSquare = matched.to;
        } else {
          state.chainSquare = -1;
          state.turn = opposite(state.turn);
        }
      } else {
        state.chainSquare = -1;
        state.turn = opposite(state.turn);
      }
    } else if (matched.type === 'dark_capture') {
      const piece = state.board[matched.from];
      const target = state.board[matched.to];
      state.hidden[matched.to] = 0;
      entry.piece = piece;
      entry.revealed = target;
      state.noProgressPly = 0;
      state.chaseStreak = { r: 0, b: 0, lastTarget: { r: -1, b: -1 } };

      const shouldEat = state.rules.darkCapture === 'always' || colorOf(target) !== state.turn;
      if (shouldEat) {
        entry.captured = target;
        state.board[matched.to] = piece;
        state.board[matched.from] = 0;
        state.captured.push(target);
        if (state.rules.cannonChain) {
          const nextJumps = getCannonTargets(state.board, idx => state.hidden[idx] === 1, matched.to, state.turn, state.rules);
          if (nextJumps.length > 0) {
            state.chainSquare = matched.to;
          } else {
            state.chainSquare = -1;
            state.turn = opposite(state.turn);
          }
        } else {
          state.chainSquare = -1;
          state.turn = opposite(state.turn);
        }
      } else {
        // Flip own piece in place; cannon stays put and turn passes.
        entry.captured = 0;
        state.chainSquare = -1;
        state.turn = opposite(state.turn);
      }
    }

    entry.notation = formatNotation(entry);
    const key = positionKey(state);
    entry.posKeyAfter = key;
    state.repCounts[key] = (state.repCounts[key] || 0) + 1;
    state.ply++;
    state.history.push(entry);
    state.redoStack.length = 0;

    evaluateTerminal(state);
    return { ok: true, entry };
  }

  function undoMove(state) {
    if (!state.history.length) return { ok: false, error: 'no_history' };
    const entry = state.history.pop();

    // Decrement repetition map
    if (entry.posKeyAfter && state.repCounts[entry.posKeyAfter]) {
      state.repCounts[entry.posKeyAfter]--;
      if (state.repCounts[entry.posKeyAfter] <= 0) delete state.repCounts[entry.posKeyAfter];
    }

    if (entry.type === 'flip') {
      state.hidden[entry.to] = 1;
    } else if (entry.type === 'move') {
      state.board[entry.from] = entry.piece;
      state.board[entry.to] = 0;
    } else if (entry.type === 'capture') {
      state.board[entry.from] = entry.piece;
      state.board[entry.to] = entry.captured;
      state.captured.pop();
    } else if (entry.type === 'dark_capture') {
      if (entry.captured) {
        state.board[entry.from] = entry.piece;
        state.board[entry.to] = entry.captured;
        state.captured.pop();
      }
      state.hidden[entry.to] = 1;
    }
    // end_chain doesn't alter board

    state.turn = entry.prevTurn;
    state.firstColor = entry.prevFirstColor;
    state.chainSquare = entry.prevChain;
    state.noProgressPly = entry.prevNoProgress;
    state.chaseStreak = {
      r: entry.prevChase.r,
      b: entry.prevChase.b,
      lastTarget: { ...entry.prevChase.lastTarget }
    };
    state.ply--;
    state.status = 'playing';
    state.reason = null;
    state.redoStack.push(entry);
    return { ok: true, entry };
  }

  function redoMove(state) {
    if (!state.redoStack.length) return { ok: false, error: 'no_redo' };
    const next = state.redoStack.pop();
    const savedRedo = state.redoStack.slice();
    const res = applyMove(state, { type: next.type, from: next.from, to: next.to });
    if (res.ok) state.redoStack = savedRedo;
    return res;
  }

  function resign(state, color) {
    if (state.status !== 'playing') return false;
    const loser = color || state.turn || 'r';
    state.status = loser === 'r' ? 'b_win' : 'r_win';
    state.reason = 'resign';
    return true;
  }

  function agreeDraw(state) {
    if (state.status !== 'playing') return false;
    state.status = 'draw';
    state.reason = 'agreement';
    return true;
  }

  // ---------------- Board Code & Text Record Serialization ----------------
  function rulesToCode(rules) {
    const r = normalizeRules(rules);
    const dc = r.darkCapture === 'off' ? 'o' : r.darkCapture === 'always' ? 'a' : 'e';
    return 'c' + (r.cannonChain ? 1 : 0) + 'd' + dc + 'l' + r.drawLimit + 'f' + (r.forbidChase ? 1 : 0);
  }

  function parseRulesCode(str) {
    const m = /^c([01])d([eoa])l(\d+)f([01])$/.exec(String(str || ''));
    if (!m) return { ...DEFAULT_RULES };
    return normalizeRules({
      cannonChain: m[1] === '1',
      darkCapture: m[2] === 'o' ? 'off' : m[2] === 'a' ? 'always' : 'enemy',
      drawLimit: Number(m[3]),
      forbidChase: m[4] === '1'
    });
  }

  // Export board code. `includeHidden = false` produces zero-leak public code.
  function toBoardCode(state, includeHidden) {
    const rows = [];
    for (let r = 0; r < ROWS; r++) {
      let rowStr = '';
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        if (state.hidden[idx]) {
          rowStr += includeHidden && state.board[idx] ? '?' + CODE_TO_LETTER[state.board[idx]] : '?';
        } else if (state.board[idx] === 0) {
          rowStr += '.';
        } else {
          rowStr += CODE_TO_LETTER[state.board[idx]];
        }
      }
      rows.push(rowStr);
    }
    const turnStr = state.turn || '-';
    const chainStr = state.chainSquare >= 0 ? sqName(state.chainSquare) : '-';
    const capStr = state.captured.map(p => CODE_TO_LETTER[p]).join('');
    return [
      'DC1',
      rows.join('/'),
      turnStr,
      chainStr,
      String(state.noProgressPly),
      rulesToCode(state.rules),
      capStr
    ].join('|');
  }

  function fromBoardCode(codeStr) {
    const clean = String(codeStr || '').trim();
    const parts = clean.split('|');
    if (parts.length < 3 || parts[0] !== 'DC1') return null;
    const rowStrs = parts[1].split('/');
    if (rowStrs.length !== ROWS) return null;

    const board = new Int8Array(SIZE);
    const hidden = new Uint8Array(SIZE);
    const usedCounts = Object.create(null);
    const unknownHiddenIndices = [];

    for (let r = 0; r < ROWS; r++) {
      const s = rowStrs[r];
      let c = 0;
      for (let i = 0; i < s.length && c < COLS; i++) {
        const ch = s[i];
        const idx = r * COLS + c;
        if (ch === '.') {
          board[idx] = 0;
          hidden[idx] = 0;
          c++;
        } else if (ch === '?') {
          hidden[idx] = 1;
          const next = s[i + 1];
          if (next && LETTER_TO_CODE[next] !== undefined) {
            const pc = LETTER_TO_CODE[next];
            board[idx] = pc;
            usedCounts[pc] = (usedCounts[pc] || 0) + 1;
            i++;
          } else {
            unknownHiddenIndices.push(idx);
          }
          c++;
        } else if (LETTER_TO_CODE[ch] !== undefined) {
          const pc = LETTER_TO_CODE[ch];
          board[idx] = pc;
          hidden[idx] = 0;
          usedCounts[pc] = (usedCounts[pc] || 0) + 1;
          c++;
        } else {
          return null;
        }
      }
      if (c !== COLS) return null;
    }

    const captured = [];
    const capStr = parts[6] || '';
    for (const ch of capStr) {
      if (LETTER_TO_CODE[ch] !== undefined) {
        const pc = LETTER_TO_CODE[ch];
        captured.push(pc);
        usedCounts[pc] = (usedCounts[pc] || 0) + 1;
      }
    }

    // If public code had anonymous `?` squares, populate them randomly from remaining pool
    if (unknownHiddenIndices.length > 0) {
      const pool = [];
      for (const [k, maxCnt] of Object.entries(PIECE_COUNTS)) {
        const rem = Math.max(0, maxCnt - (usedCounts[k] || 0));
        for (let t = 0; t < rem; t++) pool.push(Number(k));
      }
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
      for (let i = 0; i < unknownHiddenIndices.length; i++) {
        board[unknownHiddenIndices[i]] = pool[i] !== undefined ? pool[i] : 1;
      }
    }

    const turn = parts[2] === 'r' ? 'r' : parts[2] === 'b' ? 'b' : null;
    const chainSquare = parts[3] && parts[3] !== '-' ? parseSq(parts[3]) : -1;
    const noProgressPly = Number(parts[4]) || 0;
    const rules = parseRulesCode(parts[5]);

    return createInitialState({
      board,
      hidden,
      turn,
      firstColor: turn,
      chainSquare,
      noProgressPly,
      rules,
      captured
    });
  }

  function exportRecord(state, includeHidden) {
    const base = state.initialSnapshot
      ? createInitialState(state.initialSnapshot)
      : state;
    const lines = [
      '[Game "Taiwan Dark Chess"]',
      '[Rules "' + rulesToCode(state.rules) + '"]',
      '[Start "' + toBoardCode(base, includeHidden) + '"]',
      '[Current "' + toBoardCode(state, includeHidden) + '"]',
      ''
    ];
    const tokens = state.history.map((h, i) => {
      let tok = '';
      if (h.type === 'flip') tok = 'F:' + sqName(h.to);
      else if (h.type === 'end_chain') tok = 'END:' + sqName(h.from);
      else if (h.type === 'move') tok = sqName(h.from) + '-' + sqName(h.to);
      else if (h.type === 'capture') tok = sqName(h.from) + 'x' + sqName(h.to);
      else if (h.type === 'dark_capture') tok = sqName(h.from) + '*' + sqName(h.to);
      return (i + 1) + '.' + tok;
    });
    if (tokens.length) lines.push(tokens.join(' '));
    return lines.join('\n');
  }

  function importRecord(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    // Direct board code?
    if (raw.startsWith('DC1|')) {
      const st = fromBoardCode(raw.split(/\s+/)[0]);
      return st ? { state: st } : null;
    }
    const startMatch = /\[Start\s+"([^"]+)"\]/.exec(raw);
    const curMatch = /\[Current\s+"([^"]+)"\]/.exec(raw);
    const baseCode = startMatch ? startMatch[1] : curMatch ? curMatch[1] : null;
    if (!baseCode) return null;
    const st = fromBoardCode(baseCode);
    if (!st) return null;

    // Extract move tokens after header lines
    const moveBody = raw.replace(/\[[^\]]*\]/g, ' ').trim();
    if (startMatch && moveBody) {
      const toks = moveBody.split(/\s+/).map(t => t.replace(/^\d+\./, '')).filter(Boolean);
      for (const tok of toks) {
        let mv = null;
        const mFlip = /^F:([A-H][1-4])/i.exec(tok);
        const mEnd = /^END:([A-H][1-4])/i.exec(tok);
        const mMove = /^([A-H][1-4])([-x×*])([A-H][1-4])/i.exec(tok);
        if (mFlip) {
          const sq = parseSq(mFlip[1]);
          mv = { type: 'flip', from: sq, to: sq };
        } else if (mEnd) {
          const sq = parseSq(mEnd[1]);
          mv = { type: 'end_chain', from: sq, to: sq };
        } else if (mMove) {
          const from = parseSq(mMove[1]);
          const to = parseSq(mMove[3]);
          const sym = mMove[2];
          mv = {
            type: sym === '-' ? 'move' : sym === '*' ? 'dark_capture' : 'capture',
            from,
            to
          };
        }
        if (mv) {
          const r = applyMove(st, mv);
          if (!r.ok) break;
        }
      }
    }
    return { state: st };
  }

  // Reconstruct state at any ply index (0..history.length) cleanly.
  function stateAtPly(state, targetPly) {
    const base = state.initialSnapshot ? createInitialState(state.initialSnapshot) : cloneState(state);
    const limit = Math.max(0, Math.min(targetPly, state.history.length));
    for (let i = 0; i < limit; i++) {
      const h = state.history[i];
      applyMove(base, { type: h.type, from: h.from, to: h.to });
    }
    return base;
  }

  return {
    ROWS, COLS, SIZE, HIDDEN_MARK,
    FULL_DECK, PIECE_COUNTS, CHAR_MAP, CODE_TO_LETTER, LETTER_TO_CODE,
    DEFAULT_RULES,
    normalizeRules, colorOf, opposite, rankOf, pieceLabel,
    sqName, parseSq, canRankCapture, canPieceCapture,
    sha256Hex, randomHex, makeCommit, verifyCommit, deriveBoardFromSeeds,
    createPrng, shuffleDeck,
    createInitialState, cloneState, positionKey,
    getPublicState, buildSpectatorSnapshot,
    getLegalMoves, getPublicLegalMoves,
    applyMove, undoMove, redoMove, resign, agreeDraw,
    rulesToCode, parseRulesCode, toBoardCode, fromBoardCode,
    exportRecord, importRecord, stateAtPly
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DarkChessEngine;
}
