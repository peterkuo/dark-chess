# 台灣暗棋（dark-chess）專案知識庫

> 跨棋種共通憲法與踩坑請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md)。本檔僅記錄 `dark-chess` 專屬設計與經驗。

## 🏛️ 第一層：專案憲法原則
1. **嚴格隱藏資訊隔離**：AI 決策（`DarkChessAI.chooseMove`）、評估（`evaluatePosition`）與 P2P 觀戰封包（`buildSpectatorSnapshot`）僅允許存取 `getPublicState(state)`（`publicBoard` 與由已翻／已吃推算的 `unrevealedCounts`），架構上杜絕偷看未翻底牌。
2. **全規則變體一體連動**：`cannonChain`、`darkCapture ('enemy'|'off'|'always')`、`drawLimit`、`forbidChase` 統一由 `engine.js` 規範化並同步至 `ai.js`、DC1 盤面碼、文字棋譜與 P2P 開房握手。

## ⭐ 第二層：核心重點與現行決策
- **AI 校準表現**：透過迭代加深＋根節點 Alpha 剪枝＋Zobrist TT，L1–L6 相鄰勝率落於 `65.8%–86.7%`，L3–L6 一步必勝／必防 0% 漏殺，L4–L6 100% 確定性，L6 P95 延遲僅 `187.9ms`。
- **`qr.js` 呼叫細節**：複製自 `xiangqi` 的 `@paulmillr/qr` 包裝須匯出為 `QrEncode`，且 `ecc` 參數須用 `'medium'`（非 `'M'`），否則會在 `try/catch` 中靜默退回純文字。
- **DC1 盤面碼格式**：每列固定 8 格（`.` 空位、字母為明子、`?` 或 `?字母` 為暗子），不含換行、方便 URL `#pos=` 與貼上匯入。

## 📥 第三層：近期討論收件區
- 2026-12-25：使用者拍板將台灣暗棋常見變體（砲連吃、暗吃三態、無翻無吃步數、長捉禁手）全部做成開局選項；單一純 JS 版（MIT）不上大師版；完成 v001 建置與全自動 6 道驗收。
