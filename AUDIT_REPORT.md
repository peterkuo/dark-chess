# 台灣暗棋（Dark Chess）v001 品質審計與 6 道驗收報告

日期：2026-12-25  
版本：`v001`（MIT 授權，純 JS 輕量版）

## 一、6 道強制品質驗收總表

| 層級 | 驗收項目 | 驗證工具 | 結果 | 量化證據 |
|---|---|---|---|---|
| 1 | 獨立 Reference Model 差分測試 | `node tools/audit-dark-chess.mjs` | **PASS** | 2,000 局（涵蓋標準／砲連吃／暗吃關閉／強制盲吃 4 組規則），共 **239,968 plies** 零分歧 |
| 2 | Property-Based 不變量與對稱性 | `node tools/audit-dark-chess.mjs` | **PASS** | 200 局完整子數守恆（32 子）、Undo/Redo 嚴格可逆、終局鎖定、水平鏡射盤面與靜態評估對稱、公開狀態零洩漏 |
| 3 | AI 棋力與明盤殘局回歸 | `node tools/audit-dark-chess.mjs` | **PASS** | 兵吃將、砲隔子狙殺、以俥護帥、明盤算透偵測 4/4 全過 |
| 4 | 隔離環境定向 Mutation Testing | `node tools/audit-mutation.mjs` | **PASS** | 12/12（**100.0% KILLED**），含規則、長捉、悔棋、SHA-256 驗證、觀戰防洩漏、P2P 防重放 |
| 5 | P2P 故障注入與 SHA-256 防作弊 | `node tools/audit-dark-chess.mjs` | **PASS** | 250 組 FIPS 180-4 SHA-256 向量與 Node `crypto` 100% 吻合；14 項攻擊模擬（竄改種子／nonce、重放、亂序、觀戰偷看）全數攔截 |
| 6 | `webapp-kit` 驗證＋實機雙視窗 E2E | `tools/verify.mjs` ＋ Edge Chromium | **PASS** | `verify.mjs` **16/16 PASS**（18 語系、`offline.html`、SW 隔離）；`1280×800` 與 `390×844` **0 Console Error、0px 溢出、QR `<svg>` 196×196 實機渲染可見** |

## 二、L1–L6 分級穩定性校準（`node tools/calibrate-levels.mjs`）

| 指標 | 門檻 | 實測結果 | 狀態 |
|---|---|---|---|
| L2 vs L1 | 65%–92% | **86.7%** (26.0/30) | PASS |
| L3 vs L2 | 65%–92% | **74.2%** (22.3/30) | PASS |
| L4 vs L3 | 65%–92% | **65.8%** (19.8/30) | PASS |
| L5 vs L4 | 65%–92% | **75.0%** (22.5/30) | PASS |
| L6 vs L5 | 65%–92% | **77.5%** (23.3/30) | PASS |
| L3–L6 一步必勝／必防 | 0% 漏殺 | L3–L6 皆 **6/6 (0% 漏殺)** | PASS |
| L4–L6 確定性 (5x) & L6↔評估對齊 | 100% | 全數一致 | PASS |
| 單步 P95 延遲 | L1–L5 ≤ 400ms / L6 ≤ 1000ms | L1: 0.4ms / L2: 0.6ms / L3: 2.1ms / L4: 1.4ms / L5: 14.0ms / L6: **187.9ms** | PASS |
