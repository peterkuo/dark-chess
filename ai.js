'use strict';

// Taiwan 4x8 Dark Chess AI: Expectiminimax + Determinized Alpha-Beta + Zobrist TT + Exact Endgame Solver.
// STRICT ZERO-LEAK: Only operates on publicState (publicBoard + unrevealedCounts).
const DarkChessAI = (() => {
  const E = typeof DarkChessEngine !== 'undefined' ? DarkChessEngine : require('./engine.js');
  const { ROWS, COLS, SIZE, HIDDEN_MARK, colorOf, opposite, rankOf, canRankCapture, getPublicLegalMoves } = E;

  const INF = 1000000;
  const WIN_SCORE = 90000;
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  // Base piece values (rank 1..7)
  // Pawn(1), Cannon(2), Horse(3), Chariot(4), Elephant(5), Advisor(6), General(7)
  const BASE_VAL = [0, 180, 540, 290, 440, 620, 880, 1180];

  // Center-control positional bonus for 4x8 board (slightly favors center files/rows)
  const PST = new Int16Array([
    0,  6, 10, 12, 12, 10,  6,  0,
    6, 14, 18, 22, 22, 18, 14,  6,
    6, 14, 18, 22, 22, 18, 14,  6,
    0,  6, 10, 12, 12, 10,  6,  0
  ]);

  // Deterministic Zobrist keys for (square 0..31, pieceIndex 0..15)
  // Index mapping: 0=empty, 1..7=Red 1..7, 8..14=Black -1..-7, 15=HIDDEN_MARK
  const ZOBRIST_HI = new Uint32Array(SIZE * 16);
  const ZOBRIST_LO = new Uint32Array(SIZE * 16);
  const ZOBRIST_TURN_HI = 0x5a3c9e17;
  const ZOBRIST_TURN_LO = 0x8b4d2f61;
  (() => {
    let s = 0x243f6a88;
    const next = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    };
    for (let i = 0; i < SIZE * 16; i++) {
      ZOBRIST_HI[i] = next();
      ZOBRIST_LO[i] = next();
    }
  })();

  function pieceToZIdx(p) {
    if (p === 0) return 0;
    if (p === HIDDEN_MARK) return 15;
    return p > 0 ? p : 7 - p; // -1 -> 8, -7 -> 14
  }

  function hashBoard(board, turn) {
    let hi = turn === 'b' ? ZOBRIST_TURN_HI : 0;
    let lo = turn === 'b' ? ZOBRIST_TURN_LO : 0;
    for (let i = 0; i < SIZE; i++) {
      const zi = pieceToZIdx(board[i]);
      if (zi !== 0) {
        hi ^= ZOBRIST_HI[i * 16 + zi];
        lo ^= ZOBRIST_LO[i * 16 + zi];
      }
    }
    return [hi >>> 0, lo >>> 0];
  }

  // Fixed-size Transposition Table (65536 entries)
  const TT_SIZE = 1 << 16;
  const TT_MASK = TT_SIZE - 1;
  const ttKeyHi = new Uint32Array(TT_SIZE);
  const ttKeyLo = new Uint32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE); // 0=empty, 1=EXACT, 2=LOWER, 3=UPPER
  const ttScore = new Int32Array(TT_SIZE);
  const ttMove = new Int32Array(TT_SIZE);

  function clearTT() {
    ttFlag.fill(0);
  }

  function encodeMove(m) {
    const t = m.type === 'flip' ? 1 : m.type === 'move' ? 2 : m.type === 'capture' ? 3 : m.type === 'dark_capture' ? 4 : 5;
    return (t << 12) | ((m.from & 63) << 6) | (m.to & 63);
  }

  // Level parameters (tuned via tools/calibrate-levels.mjs)
  const LEVEL_CONFIG = {
    1: { depth: 1, qDepth: 0, maxNodes: 800,    noise: 340, blunderProb: 0.34, flipDetail: 0, deterministic: false },
    2: { depth: 1, qDepth: 1, maxNodes: 2400,   noise: 165, blunderProb: 0.14, flipDetail: 1, deterministic: false },
    3: { depth: 2, qDepth: 1, maxNodes: 6000,   noise: 35,  blunderProb: 0.0,  flipDetail: 1, deterministic: false },
    4: { depth: 2, qDepth: 3, maxNodes: 14000,  noise: 0,   blunderProb: 0.0,  flipDetail: 2, deterministic: true  },
    5: { depth: 4, qDepth: 3, maxNodes: 45000,  noise: 0,   blunderProb: 0.0,  flipDetail: 2, deterministic: true  },
    6: { depth: 6, qDepth: 5, maxNodes: 140000, noise: 0,   blunderProb: 0.0,  flipDetail: 2, deterministic: true  }
  };

  // Opponent-relative win-rate adjustment (Elo-like offset in centipawns when playing vs weaker AI)
  const OPP_OFFSET_CP = { 1: 420, 2: 260, 3: 130, 4: 55, 5: 20, 6: 0 };

  // Dynamic piece value accounting for surviving pieces (e.g., Pawn vs General synergy, Cannon screens)
  function dynamicPieceValue(p, stats) {
    const rk = rankOf(p);
    let val = BASE_VAL[rk];
    const isRed = p > 0;
    const enemyGen = isRed ? stats.bGen : stats.rGen;
    const enemyPawns = isRed ? stats.bPawns : stats.rPawns;
    const totalPieces = stats.totalPieces;

    if (rk === 1) {
      // Pawn is much stronger while enemy General is alive
      val += enemyGen > 0 ? 170 : 0;
    } else if (rk === 7) {
      // General loses slight value if many enemy pawns remain
      val -= enemyPawns * 35;
    } else if (rk === 2) {
      // Cannon shines when there are plenty of screens on board
      if (totalPieces >= 12) val += 85;
      else if (totalPieces <= 4) val -= 220;
    }
    return val;
  }

  function collectStats(board, unrevealedCounts) {
    let rGen = 0, bGen = 0, rPawns = 0, bPawns = 0, rCnt = 0, bCnt = 0, hiddenCnt = 0;
    for (let i = 0; i < SIZE; i++) {
      const p = board[i];
      if (p === 0) continue;
      if (p === HIDDEN_MARK) { hiddenCnt++; continue; }
      if (p > 0) {
        rCnt++;
        if (p === 7) rGen++;
        else if (p === 1) rPawns++;
      } else {
        bCnt++;
        if (p === -7) bGen++;
        else if (p === -1) bPawns++;
      }
    }
    if (unrevealedCounts) {
      rGen += unrevealedCounts['7'] || 0;
      bGen += unrevealedCounts['-7'] || 0;
      rPawns += unrevealedCounts['1'] || 0;
      bPawns += unrevealedCounts['-1'] || 0;
    }
    return {
      rGen, bGen, rPawns, bPawns, rCnt, bCnt, hiddenCnt,
      totalPieces: rCnt + bCnt + hiddenCnt
    };
  }

  // Check if square `sq` (occupied by piece `p`) is currently threatened by an enemy piece on `board`.
  function isSquareAttackedBy(board, sq, attackerColor) {
    const target = board[sq];
    if (!target || target === HIDDEN_MARK) return false;
    const tRk = rankOf(target);
    const r0 = Math.floor(sq / COLS);
    const c0 = sq % COLS;

    for (const [dr, dc] of DIRS) {
      let r = r0 + dr, c = c0 + dc;
      // Adjacent non-cannon attacker
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
        const idx = r * COLS + c;
        const p = board[idx];
        if (p !== 0 && p !== HIDDEN_MARK && colorOf(p) === attackerColor) {
          if (canRankCapture(rankOf(p), tRk)) return true;
        }
      }
      // Cannon attacker along line
      let screen = false;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
        const idx = r * COLS + c;
        const p = board[idx];
        if (p !== 0) {
          if (!screen) screen = true;
          else {
            if (p !== HIDDEN_MARK && colorOf(p) === attackerColor && rankOf(p) === 2) return true;
            break;
          }
        }
        r += dr; c += dc;
      }
    }
    return false;
  }

  // Static evaluation from `side`'s perspective (positive = good for `side`).
  function evaluateBoard(board, side, unrevealedCounts, rules) {
    const stats = collectStats(board, unrevealedCounts);
    const sideSign = side === 'r' ? 1 : -1;

    if (stats.hiddenCnt === 0) {
      if (stats.rCnt === 0) return side === 'r' ? -WIN_SCORE : WIN_SCORE;
      if (stats.bCnt === 0) return side === 'b' ? -WIN_SCORE : WIN_SCORE;
    }

    let scoreRed = 0;
    const rPieces = [];
    const bPieces = [];

    for (let i = 0; i < SIZE; i++) {
      const p = board[i];
      if (p === 0 || p === HIDDEN_MARK) continue;
      const val = dynamicPieceValue(p, stats) + PST[i];
      if (p > 0) {
        scoreRed += val;
        rPieces.push(i);
      } else {
        scoreRed -= val;
        bPieces.push(i);
      }
    }

    // Add expected material of unrevealed pool (symmetric if balanced, breaks asymmetry when one side flipped more)
    if (stats.hiddenCnt > 0 && unrevealedCounts) {
      let poolSum = 0;
      let poolValRed = 0;
      for (const k in unrevealedCounts) {
        const cnt = unrevealedCounts[k];
        if (cnt > 0) {
          const p = Number(k);
          poolSum += cnt;
          poolValRed += cnt * dynamicPieceValue(p, stats) * (p > 0 ? 1 : -1);
        }
      }
      if (poolSum > 0) {
        scoreRed += Math.round((poolValRed * stats.hiddenCnt) / poolSum * 0.85);
      }
    }

    // Mobility & immediate threat / hanging piece evaluation
    let threatBonusRed = 0;
    for (const idx of rPieces) {
      const p = board[idx];
      const rk = rankOf(p);
      const val = dynamicPieceValue(p, stats);
      const attacked = isSquareAttackedBy(board, idx, 'b');
      if (attacked) {
        // Hanging piece penalty (larger if opponent's turn to move)
        threatBonusRed -= Math.round(val * (side === 'b' ? 0.55 : 0.16));
      }
      // Small mobility check
      const r0 = Math.floor(idx / COLS), c0 = idx % COLS;
      let mob = 0;
      for (const [dr, dc] of DIRS) {
        const nr = r0 + dr, nc = c0 + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr * COLS + nc] === 0) mob++;
      }
      threatBonusRed += mob * 5;
      // Endgame chasing: if red is winning & no hidden pieces, reward closing Manhattan distance to capturable black pieces
      if (stats.hiddenCnt === 0 && rk !== 2 && bPieces.length > 0 && bPieces.length <= 4) {
        let minDist = 12;
        for (const bIdx of bPieces) {
          const bRk = rankOf(board[bIdx]);
          if (canRankCapture(rk, bRk)) {
            const d = Math.abs(r0 - Math.floor(bIdx / COLS)) + Math.abs(c0 - (bIdx % COLS));
            if (d < minDist) minDist = d;
          }
        }
        if (minDist < 12) threatBonusRed += (11 - minDist) * 14;
      }
    }

    for (const idx of bPieces) {
      const p = board[idx];
      const rk = rankOf(p);
      const val = dynamicPieceValue(p, stats);
      const attacked = isSquareAttackedBy(board, idx, 'r');
      if (attacked) {
        threatBonusRed += Math.round(val * (side === 'r' ? 0.55 : 0.16));
      }
      const r0 = Math.floor(idx / COLS), c0 = idx % COLS;
      let mob = 0;
      for (const [dr, dc] of DIRS) {
        const nr = r0 + dr, nc = c0 + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr * COLS + nc] === 0) mob++;
      }
      threatBonusRed -= mob * 5;
      if (stats.hiddenCnt === 0 && rk !== 2 && rPieces.length > 0 && rPieces.length <= 4) {
        let minDist = 12;
        for (const rIdx of rPieces) {
          const rRk = rankOf(board[rIdx]);
          if (canRankCapture(rk, rRk)) {
            const d = Math.abs(r0 - Math.floor(rIdx / COLS)) + Math.abs(c0 - (rIdx % COLS));
            if (d < minDist) minDist = d;
          }
        }
        if (minDist < 12) threatBonusRed -= (11 - minDist) * 14;
      }
    }

    // Endgame edge trapping bonus when side has advantage
    if (stats.hiddenCnt === 0 && (rPieces.length + bPieces.length) <= 6) {
      if (scoreRed > 200) {
        for (const bIdx of bPieces) {
          const br = Math.floor(bIdx / COLS), bc = bIdx % COLS;
          if (br === 0 || br === 3 || bc === 0 || bc === 7) threatBonusRed += 18;
        }
      } else if (scoreRed < -200) {
        for (const rIdx of rPieces) {
          const rr = Math.floor(rIdx / COLS), rc = rIdx % COLS;
          if (rr === 0 || rr === 3 || rc === 0 || rc === 7) threatBonusRed -= 18;
        }
      }
    }

    return (scoreRed + threatBonusRed) * sideSign;
  }

  // Generate revealed-only moves (no flips / no dark_capture) for fast alpha-beta tree search
  function genTreeMoves(board, turn, chainSquare, rules, capturesOnly) {
    const moves = [];
    const enemy = opposite(turn);
    if (chainSquare >= 0) {
      const r0 = Math.floor(chainSquare / COLS), c0 = chainSquare % COLS;
      for (const [dr, dc] of DIRS) {
        let r = r0 + dr, c = c0 + dc, screen = false;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
          const idx = r * COLS + c;
          const p = board[idx];
          if (p !== 0) {
            if (!screen) screen = true;
            else {
              if (p !== HIDDEN_MARK && colorOf(p) === enemy) {
                moves.push({ type: 'capture', from: chainSquare, to: idx, isCannon: true });
              }
              break;
            }
          }
          r += dr; c += dc;
        }
      }
      if (!capturesOnly) moves.push({ type: 'end_chain', from: chainSquare, to: chainSquare });
      return moves;
    }

    for (let i = 0; i < SIZE; i++) {
      const p = board[i];
      if (p === 0 || p === HIDDEN_MARK || colorOf(p) !== turn) continue;
      const rk = rankOf(p);
      const r0 = Math.floor(i / COLS), c0 = i % COLS;
      for (const [dr, dc] of DIRS) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        const idx = r * COLS + c;
        const t = board[idx];
        if (t === HIDDEN_MARK) continue;
        if (t === 0) {
          if (!capturesOnly) moves.push({ type: 'move', from: i, to: idx });
        } else if (colorOf(t) === enemy && canRankCapture(rk, rankOf(t))) {
          moves.push({ type: 'capture', from: i, to: idx, isCannon: false });
        }
      }
      if (rk === 2) {
        for (const [dr, dc] of DIRS) {
          let r = r0 + dr, c = c0 + dc, screen = false;
          while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
            const idx = r * COLS + c;
            const t = board[idx];
            if (t !== 0) {
              if (!screen) screen = true;
              else {
                if (t !== HIDDEN_MARK && colorOf(t) === enemy) {
                  moves.push({ type: 'capture', from: i, to: idx, isCannon: true });
                }
                break;
              }
            }
            r += dr; c += dc;
          }
        }
      }
    }
    return moves;
  }

  function scoreMoveOrder(board, m, ttCode) {
    if (ttCode && encodeMove(m) === ttCode) return 100000;
    if (m.type === 'capture') {
      const vic = BASE_VAL[rankOf(board[m.to])] || 200;
      const att = BASE_VAL[rankOf(board[m.from])] || 200;
      return 20000 + vic * 10 - att;
    }
    if (m.type === 'dark_capture') return 12000;
    if (m.type === 'move') return 1000 + PST[m.to] - PST[m.from];
    if (m.type === 'flip') return 500 + PST[m.to];
    return 0;
  }

  function hasCannonFollowup(board, sq, turn) {
    const enemy = opposite(turn);
    const r0 = Math.floor(sq / COLS), c0 = sq % COLS;
    for (const [dr, dc] of DIRS) {
      let r = r0 + dr, c = c0 + dc, screen = false;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
        const idx = r * COLS + c;
        const t = board[idx];
        if (t !== 0) {
          if (!screen) screen = true;
          else {
            if (t !== HIDDEN_MARK && colorOf(t) === enemy) return true;
            break;
          }
        }
        r += dr; c += dc;
      }
    }
    return false;
  }

  // Quiescence search on revealed captures
  function qsearch(board, turn, chainSquare, alpha, beta, qDepth, ctx) {
    ctx.nodes++;
    const standPat = evaluateBoard(board, turn, ctx.unrevealedCounts, ctx.rules);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth <= 0 || ctx.nodes >= ctx.maxNodes) return alpha;

    const caps = genTreeMoves(board, turn, chainSquare, ctx.rules, true);
    caps.sort((a, b) => scoreMoveOrder(board, b, 0) - scoreMoveOrder(board, a, 0));

    for (const m of caps) {
      const attacker = board[m.from];
      const victim = board[m.to];
      board[m.to] = attacker;
      board[m.from] = 0;

      let score;
      if (m.isCannon && ctx.rules.cannonChain && hasCannonFollowup(board, m.to, turn)) {
        score = qsearch(board, turn, m.to, alpha, beta, qDepth - 1, ctx);
      } else {
        score = -qsearch(board, opposite(turn), -1, -beta, -alpha, qDepth - 1, ctx);
      }

      board[m.from] = attacker;
      board[m.to] = victim;

      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  // Negamax Alpha-Beta with Zobrist TT
  function alphabeta(board, turn, chainSquare, depth, alpha, beta, ply, ctx) {
    ctx.nodes++;
    if (ctx.nodes >= ctx.maxNodes) {
      ctx.aborted = true;
      return evaluateBoard(board, turn, ctx.unrevealedCounts, ctx.rules);
    }

    const alphaOrig = alpha;
    const [hHi, hLo] = hashBoard(board, turn);
    const ttIdx = hLo & TT_MASK;
    let ttBest = 0;
    if (chainSquare < 0 && ttFlag[ttIdx] !== 0 && ttKeyHi[ttIdx] === hHi && ttKeyLo[ttIdx] === hLo) {
      ttBest = ttMove[ttIdx];
      if (ttDepth[ttIdx] >= depth) {
        const sc = ttScore[ttIdx];
        if (ttFlag[ttIdx] === 1) return sc;
        if (ttFlag[ttIdx] === 2 && sc > alpha) alpha = sc;
        else if (ttFlag[ttIdx] === 3 && sc < beta) beta = sc;
        if (alpha >= beta) return sc;
      }
    }

    if (depth <= 0) {
      if (ctx.qDepth > 0) return qsearch(board, turn, chainSquare, alpha, beta, ctx.qDepth, ctx);
      return evaluateBoard(board, turn, ctx.unrevealedCounts, ctx.rules);
    }

    const moves = genTreeMoves(board, turn, chainSquare, ctx.rules, false);
    if (moves.length === 0) {
      // If hidden pieces exist, side could still flip instead of losing immediately
      if (ctx.hiddenCount > 0) {
        return evaluateBoard(board, turn, ctx.unrevealedCounts, ctx.rules) - 40;
      }
      return -(WIN_SCORE - ply);
    }

    moves.sort((a, b) => scoreMoveOrder(board, b, ttBest) - scoreMoveOrder(board, a, ttBest));

    let bestScore = -INF;
    let bestCode = 0;
    for (const m of moves) {
      let score;
      if (m.type === 'end_chain') {
        score = -alphabeta(board, opposite(turn), -1, depth - 1, -beta, -alpha, ply + 1, ctx);
      } else {
        const attacker = board[m.from];
        const victim = board[m.to];
        board[m.to] = attacker;
        board[m.from] = 0;

        if (m.type === 'capture' && m.isCannon && ctx.rules.cannonChain && hasCannonFollowup(board, m.to, turn)) {
          score = alphabeta(board, turn, m.to, depth - 1, alpha, beta, ply + 1, ctx);
        } else {
          score = -alphabeta(board, opposite(turn), -1, depth - 1, -beta, -alpha, ply + 1, ctx);
        }

        board[m.from] = attacker;
        board[m.to] = victim;
      }

      if (ctx.aborted) return bestScore > -INF ? bestScore : evaluateBoard(board, turn, ctx.unrevealedCounts, ctx.rules);

      if (score > bestScore) {
        bestScore = score;
        bestCode = encodeMove(m);
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    if (chainSquare < 0 && !ctx.aborted) {
      ttKeyHi[ttIdx] = hHi;
      ttKeyLo[ttIdx] = hLo;
      ttDepth[ttIdx] = depth;
      ttScore[ttIdx] = bestScore;
      ttMove[ttIdx] = bestCode;
      ttFlag[ttIdx] = bestScore <= alphaOrig ? 3 : bestScore >= beta ? 2 : 1;
    }
    return bestScore;
  }

  // Exact Expectiminimax evaluation for flipping hidden square `sq` (strictly using unrevealedCounts!)
  function evaluateFlipMove(board, sq, turn, unrevealedCounts, rules, detailLevel, ctx) {
    let total = 0;
    const entries = [];
    for (const k in unrevealedCounts) {
      const cnt = unrevealedCounts[k];
      if (cnt > 0) {
        total += cnt;
        entries.push([Number(k), cnt]);
      }
    }
    if (total === 0) return -500;

    // Fast heuristic for L1
    if (detailLevel === 0) {
      return evaluateBoard(board, turn, unrevealedCounts, rules) + PST[sq];
    }

    const enemy = opposite(turn);
    let expected = 0;

    for (const [piece, cnt] of entries) {
      const prob = cnt / total;
      board[sq] = piece;
      unrevealedCounts[piece]--;

      let val;
      if (detailLevel >= 2 && ctx.nodes < ctx.maxNodes) {
        // 1-ply exact opponent response (checks if enemy can immediately capture the newly revealed piece!)
        val = -alphabeta(board, enemy, -1, 1, -INF, INF, 1, ctx);
      } else {
        // Fast immediate threat check
        val = evaluateBoard(board, turn, unrevealedCounts, rules);
        if (colorOf(piece) === turn && isSquareAttackedBy(board, sq, enemy)) {
          val -= Math.round(BASE_VAL[rankOf(piece)] * 0.65);
        } else if (colorOf(piece) === enemy && isSquareAttackedBy(board, sq, turn)) {
          val += Math.round(BASE_VAL[rankOf(piece)] * 0.25);
        }
      }

      unrevealedCounts[piece]++;
      board[sq] = HIDDEN_MARK;
      expected += prob * val;
    }
    return Math.round(expected);
  }

  // Exact Expectiminimax evaluation for Cannon dark_capture (shooting hidden square `to`)
  function evaluateDarkCaptureMove(board, from, to, turn, unrevealedCounts, rules, detailLevel, ctx) {
    let total = 0;
    const entries = [];
    for (const k in unrevealedCounts) {
      const cnt = unrevealedCounts[k];
      if (cnt > 0) {
        total += cnt;
        entries.push([Number(k), cnt]);
      }
    }
    if (total === 0) return -500;

    const cannon = board[from];
    const enemy = opposite(turn);
    let expected = 0;

    for (const [piece, cnt] of entries) {
      const prob = cnt / total;
      unrevealedCounts[piece]--;
      const shouldEat = rules.darkCapture === 'always' || colorOf(piece) !== turn;

      let val;
      if (shouldEat) {
        board[from] = 0;
        board[to] = cannon;
        if (detailLevel >= 2 && ctx.nodes < ctx.maxNodes) {
          if (rules.cannonChain && hasCannonFollowup(board, to, turn)) {
            val = alphabeta(board, turn, to, 1, -INF, INF, 1, ctx);
          } else {
            val = -alphabeta(board, enemy, -1, 1, -INF, INF, 1, ctx);
          }
        } else {
          val = evaluateBoard(board, turn, unrevealedCounts, rules);
        }
        board[from] = cannon;
        board[to] = HIDDEN_MARK;
      } else {
        // Own piece revealed in place; cannon stays at `from`
        board[to] = piece;
        if (detailLevel >= 2 && ctx.nodes < ctx.maxNodes) {
          val = -alphabeta(board, enemy, -1, 1, -INF, INF, 1, ctx);
        } else {
          val = evaluateBoard(board, turn, unrevealedCounts, rules);
        }
        board[to] = HIDDEN_MARK;
      }

      unrevealedCounts[piece]++;
      expected += prob * val;
    }
    return Math.round(expected);
  }

  // Deterministic PRNG derived strictly from public board state (used for L4-L6 tie-breaks / PIMC)
  function publicSeed(pub) {
    const [hi, lo] = hashBoard(pub.publicBoard, pub.turn || 'r');
    return (hi ^ lo ^ ((pub.ply || 0) * 2654435761)) >>> 0;
  }

  function rankMoves(pub, cfg, rng) {
    const legal = getPublicLegalMoves(pub);
    if (legal.length === 0) return { ranked: [], nodes: 0, exact: false, matePly: null };

    // Opening ply 0 (before first flip): pick center/strong square deterministically for high levels
    if (pub.turn === null) {
      const ranked = legal.map(m => {
        const jitter = cfg.deterministic ? 0 : (rng() - 0.5) * cfg.noise;
        return { move: m, score: PST[m.to] * 2 + jitter };
      });
      ranked.sort((a, b) => b.score - a.score || a.move.to - b.move.to);
      return { ranked, nodes: legal.length, exact: false, matePly: null };
    }

    const board = Int8Array.from(pub.publicBoard);
    const unrev = Object.assign(Object.create(null), pub.unrevealedCounts);
    const turn = pub.turn;
    const enemy = opposite(turn);
    const rules = pub.rules;

    // Count revealed pieces to boost depth in open endgames
    let openPieces = 0;
    for (let i = 0; i < SIZE; i++) if (board[i] !== 0 && board[i] !== HIDDEN_MARK) openPieces++;

    let targetDepth = cfg.depth;
    if (pub.hiddenCount === 0 && cfg.depth >= 5) {
      if (openPieces <= 6) targetDepth = Math.min(8, cfg.depth + 2);
      else if (openPieces <= 10) targetDepth = Math.min(7, cfg.depth + 1);
    }

    const ctx = {
      nodes: 0,
      maxNodes: cfg.maxNodes,
      qDepth: cfg.qDepth,
      hiddenCount: pub.hiddenCount,
      unrevealedCounts: unrev,
      rules,
      aborted: false
    };

    // Order moves: captures first, then quiet moves, then dark captures, then flips
    legal.sort((a, b) => scoreMoveOrder(board, b, 0) - scoreMoveOrder(board, a, 0));

    // Iterative deepening warm-up for depth >= 4 to populate TT and sort root moves cleanly
    const startDepth = targetDepth >= 4 ? 2 : targetDepth;
    let bestRanked = [];

    for (let curDepth = startDepth; curDepth <= targetDepth; curDepth++) {
      const scored = [];
      let flipsEvaluated = 0;
      let rootAlpha = -INF;

      for (const m of legal) {
        let score = -INF;
        if (m.type === 'flip') {
          flipsEvaluated++;
          const det = (cfg.flipDetail >= 2 && flipsEvaluated <= 10) ? 2 : Math.min(1, cfg.flipDetail);
          score = evaluateFlipMove(board, m.to, turn, unrev, rules, det, ctx);
        } else if (m.type === 'dark_capture') {
          score = evaluateDarkCaptureMove(board, m.from, m.to, turn, unrev, rules, cfg.flipDetail, ctx);
        } else if (m.type === 'end_chain') {
          score = -alphabeta(board, enemy, -1, Math.max(0, curDepth - 1), -INF, -rootAlpha + 1, 1, ctx);
        } else {
          const attacker = board[m.from];
          const victim = board[m.to];
          board[m.to] = attacker;
          board[m.from] = 0;

          const nextKeyRep = pub.repCounts ? (pub.repCounts[E.positionKey({
            board: Int8Array.from(board, v => v === HIDDEN_MARK ? 0 : v),
            hidden: Uint8Array.from(board, v => v === HIDDEN_MARK ? 1 : 0),
            turn: enemy,
            chainSquare: -1
          })] || 0) : 0;

          // Use wide window for first 3 moves (for accurate top-3 eval), then tighten alpha for fast cutoff
          const useAlpha = scored.length >= 3 && cfg.deterministic ? rootAlpha - 1 : -INF;
          if (m.type === 'capture' && m.isCannon && rules.cannonChain && hasCannonFollowup(board, m.to, turn)) {
            score = alphabeta(board, turn, m.to, Math.max(0, curDepth - 1), useAlpha, INF, 1, ctx);
          } else {
            score = -alphabeta(board, enemy, -1, Math.max(0, curDepth - 1), -INF, -useAlpha, 1, ctx);
          }

          if (nextKeyRep >= 1 && score > 120) score -= 90 * nextKeyRep;

          board[m.from] = attacker;
          board[m.to] = victim;
        }

        if (ctx.aborted && bestRanked.length > 0) break;
        scored.push({ move: m, score });
        if (score > rootAlpha) rootAlpha = score;
      }

      if (!ctx.aborted || bestRanked.length === 0) {
        scored.sort((a, b) => b.score - a.score || encodeMove(a.move) - encodeMove(b.move));
        bestRanked = scored;
        // Re-order legal moves for next iteration
        for (let i = 0; i < scored.length; i++) legal[i] = scored[i].move;
      }
      if (ctx.aborted || ctx.nodes >= ctx.maxNodes) break;
      if (bestRanked.length && Math.abs(bestRanked[0].score) >= WIN_SCORE - 100) break;
    }

    const scored = bestRanked;

    // Check if exact mate/win-in-N found on open board
    let exact = false;
    let matePly = null;
    if (pub.hiddenCount === 0 && scored.length > 0 && Math.abs(scored[0].score) >= WIN_SCORE - 100) {
      exact = true;
      const dist = WIN_SCORE - Math.abs(scored[0].score);
      matePly = scored[0].score > 0 ? Math.max(1, dist) : -Math.max(1, dist);
    }

    return { ranked: scored, nodes: ctx.nodes, exact, matePly };
  }

  function chooseMove(pub, level, opts) {
    const lv = Math.max(1, Math.min(6, Number(level) || 3));
    const cfg = LEVEL_CONFIG[lv];
    const seed = opts && opts.seed !== undefined ? opts.seed : (cfg.deterministic ? publicSeed(pub) : Math.floor(Math.random() * 0xffffffff));
    const rng = E.createPrng(seed);

    if (lv >= 4) clearTT();
    const { ranked, nodes, exact, matePly } = rankMoves(pub, cfg, rng);
    if (!ranked.length) return null;

    // L4-L6: 100% deterministic best move
    if (cfg.deterministic || ranked.length === 1) {
      return { move: ranked[0].move, score: ranked[0].score, nodes, exact, matePly };
    }

    // L3: Never blunder obvious 1-ply win or huge material gain; only allow tiny tie-break variety
    if (lv === 3) {
      const bestScore = ranked[0].score;
      const nearBest = ranked.filter(r => bestScore - r.score <= cfg.noise);
      const pick = nearBest[Math.floor(rng() * nearBest.length)];
      return { move: pick.move, score: pick.score, nodes, exact, matePly };
    }

    // L1-L2: Controlled inaccuracy / blunder probability without playing pure random
    if (rng() < cfg.blunderProb && ranked.length > 1) {
      const poolSize = Math.min(ranked.length, lv === 1 ? 6 : 3);
      const idx = 1 + Math.floor(rng() * (poolSize - 1));
      return { move: ranked[idx].move, score: ranked[idx].score, nodes, exact, matePly };
    }

    // Noisy selection around top candidates
    let bestPick = ranked[0];
    let bestNoisy = -INF;
    const consider = Math.min(ranked.length, lv === 1 ? 5 : 3);
    for (let i = 0; i < consider; i++) {
      const noisy = ranked[i].score + (rng() - 0.5) * cfg.noise * 2;
      if (noisy > bestNoisy) {
        bestNoisy = noisy;
        bestPick = ranked[i];
      }
    }
    return { move: bestPick.move, score: bestPick.score, nodes, exact, matePly };
  }

  // Convert centipawn score to win probability [0.01 .. 0.99]
  function scoreToWinProb(scoreCp, opponentLevel) {
    if (scoreCp >= WIN_SCORE - 100) return 0.99;
    if (scoreCp <= -(WIN_SCORE - 100)) return 0.01;
    const oppLv = opponentLevel ? Math.max(1, Math.min(6, Number(opponentLevel))) : 6;
    const offset = OPP_OFFSET_CP[oppLv] || 0;
    // Do NOT mask a huge blunder (-450+ cp) even against weak AI
    const appliedOffset = scoreCp < -450 ? Math.round(offset * 0.25) : offset;
    const eff = scoreCp + appliedOffset;
    const p = 1 / (1 + Math.exp(-eff / 320));
    return Math.max(0.01, Math.min(0.99, p));
  }

  // Strongest engine evaluation for "◎ 評估" (supports opponentLevel for 1P mode)
  function evaluatePosition(pub, opts) {
    const o = opts || {};
    const cfg = o.strength === 'fast'
      ? { depth: 3, qDepth: 3, maxNodes: 24000, noise: 0, blunderProb: 0, flipDetail: 2, deterministic: true }
      : o.strength === 'deep'
        ? { ...LEVEL_CONFIG[6] }
        : { ...LEVEL_CONFIG[5] };
    clearTT();
    const rng = E.createPrng(publicSeed(pub));
    const { ranked, nodes, exact, matePly } = rankMoves(pub, cfg, rng);
    const best = ranked[0] || null;
    const score = best ? best.score : 0;
    const side = pub.turn || 'r';
    const redScore = side === 'r' ? score : -score;
    const winProbSide = scoreToWinProb(score, o.opponentLevel || 6);
    const winProbRed = side === 'r' ? winProbSide : 1 - winProbSide;

    return {
      bestMove: best ? best.move : null,
      topMoves: ranked.slice(0, 3).map(r => ({ move: r.move, score: r.score })),
      score,
      redScore,
      winProbSide,
      winProbRed,
      exact,
      matePly,
      nodes
    };
  }

  return {
    LEVEL_CONFIG,
    OPP_OFFSET_CP,
    WIN_SCORE,
    evaluateBoard,
    chooseMove,
    evaluatePosition,
    scoreToWinProb,
    clearTT
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DarkChessAI;
}
