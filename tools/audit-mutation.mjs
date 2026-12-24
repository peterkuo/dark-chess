import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const MUTANTS = [
  {
    id: 'M01', file: 'engine.js', desc: 'General allowed to eat Pawn',
    find: 'if (attackerRank === 7 && targetRank === 1) return false;',
    replace: 'if (attackerRank === 7 && targetRank === 1) return true;'
  },
  {
    id: 'M02', file: 'engine.js', desc: 'Pawn unable to eat General',
    find: 'if (attackerRank === 1 && targetRank === 7) return true;',
    replace: 'if (attackerRank === 1 && targetRank === 7) return false;'
  },
  {
    id: 'M03', file: 'engine.js', desc: 'Cannon allowed adjacent capture without screen',
    find: 'if (attackerRank === 2) return false;',
    replace: 'if (attackerRank === 2) return attackerRank >= targetRank;'
  },
  {
    id: 'M04', file: 'engine.js', desc: 'Cannon darkCapture off still allowed',
    find: "if (rules.darkCapture !== 'off') {",
    replace: "if (true) {"
  },
  {
    id: 'M05', file: 'engine.js', desc: 'darkCapture enemy mode eats own piece instead of revealing',
    find: "const shouldEat = state.rules.darkCapture === 'always' || colorOf(target) !== state.turn;",
    replace: "const shouldEat = true;"
  },
  {
    id: 'M06', file: 'engine.js', desc: 'Cannon chain fails to continue same player turn',
    find: 'if (matched.isCannon && state.rules.cannonChain) {',
    replace: 'if (false) {'
  },
  {
    id: 'M07', file: 'engine.js', desc: 'No-progress draw limit disabled',
    find: 'if (state.rules.drawLimit > 0 && state.noProgressPly >= state.rules.drawLimit && state.chainSquare < 0) {',
    replace: 'if (false) {'
  },
  {
    id: 'M08', file: 'engine.js', desc: 'Forbidden perpetual chase check bypassed',
    find: 'if (!state.rules.forbidChase) return pseudo;',
    replace: 'return pseudo;'
  },
  {
    id: 'M09', file: 'engine.js', desc: 'Undo flip fails to re-hide piece',
    find: "if (entry.type === 'flip') {\n      state.hidden[entry.to] = 1;",
    replace: "if (entry.type === 'flip') {\n      state.hidden[entry.to] = 0;"
  },
  {
    id: 'M10', file: 'engine.js', desc: 'SHA-256 verifyCommit always returns true',
    find: 'return makeCommit(roomCode, matchId, round, role, payload, nonce) === commitHex.toLowerCase();',
    replace: 'return true;'
  },
  {
    id: 'M11', file: 'engine.js', desc: 'Spectator snapshot leaks hidden piece values',
    find: 'if (state.hidden[i]) {\n        publicBoard[i] = HIDDEN_MARK;',
    replace: 'if (state.hidden[i]) {\n        publicBoard[i] = state.board[i];'
  },
  {
    id: 'M12', file: 'pvp.js', desc: 'P2P protocol accepts duplicate move seq replay',
    find: "if (seenSeqs.has(seq)) return { ok: false, error: 'duplicate_seq' };",
    replace: "if (false) return { ok: false, error: 'duplicate_seq' };"
  }
];

const workDir = mkdtempSync(join(tmpdir(), 'dark-chess-mut-'));
let killed = 0;
const survived = [];

try {
  // Copy minimal isolated test environment
  for (const f of ['engine.js', 'ai.js', 'classics.js', 'pvp.js']) {
    cpSync(f, join(workDir, f));
  }
  cpSync('tests', join(workDir, 'tests'), { recursive: true });

  for (const m of MUTANTS) {
    const targetPath = join(workDir, m.file);
    const orig = readFileSync(targetPath, 'utf8').replaceAll('\r\n', '\n');
    if (!orig.includes(m.find)) {
      throw Error(`Mutant ${m.id} target not found in ${m.file}`);
    }
    writeFileSync(targetPath, orig.replace(m.find, m.replace), 'utf8');
    let isKilled = false;
    try {
      execFileSync(process.execPath, ['--test', join(workDir, 'tests', 'dark-chess.test.mjs')], {
        cwd: workDir,
        stdio: 'pipe',
        timeout: 15000
      });
    } catch {
      isKilled = true;
    }
    // Restore original in isolated dir
    writeFileSync(targetPath, orig, 'utf8');

    if (isKilled) {
      killed++;
      console.log(`  [KILLED]   ${m.id}: ${m.desc}`);
    } else {
      survived.push(m);
      console.log(`  [SURVIVED] ${m.id}: ${m.desc}`);
    }
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

console.log(`\n[Layer 4] Mutation Testing: ${killed}/${MUTANTS.length} (${((killed / MUTANTS.length) * 100).toFixed(1)}%) KILLED`);
if (survived.length > 0) process.exitCode = 1;
