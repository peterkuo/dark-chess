# 台灣暗棋（dark-chess）專案規範

- 遵循 [webapp-kit 共用規範](../webapp-kit/AGENTS.md) 與 [二人對戰類共通規範](../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md)。
- 授權：MIT（單一純 JS 輕量版即可達人類天花板，無需拆出 `dark-chess-master`）。
- 嚴守隱藏資訊零洩漏原則：`ai.js`（含 `evaluatePosition`）與 P2P 觀戰封包僅可讀取 `DarkChessEngine.getPublicState(state)` / `buildSpectatorSnapshot(state)`，禁止存取未翻暗子底牌。
- 驗證與建置指令：
  - `node tools/offline.mjs`
  - `node --test tools/verify.mjs tests/dark-chess.test.mjs`
  - `node tools/audit-dark-chess.mjs`
  - `node tools/audit-mutation.mjs`
  - `node tools/calibrate-levels.mjs`
  - `node tools/preview.mjs 4193 --lan 192.168.1.25`
