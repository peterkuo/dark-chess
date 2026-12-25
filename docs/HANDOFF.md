# 專案交接｜dark-chess（台灣暗棋）

> 家族共通規則與踩坑請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md) 與 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md)。

## 目前狀態（v002 · 已升級 R2 規範、UI 打磨、CI 與封存 v001）
- **專案路徑**：`C:\projects\webApp\dark-chess`
- **授權**：MIT（純 JS 輕量版，無須大師版）
- **版本**：`v002`（上一版 `v001` 已封存至 `history/v001.html` 並登錄於 `history/index.json`）
- **GitHub 儲存庫**：`https://github.com/peterkuo/dark-chess`（分支：`main`）
- **正式網址（GitHub Pages）**：`https://peterkuo.github.io/dark-chess/`
- **GitHub 公開目錄（`webApps`）**：由協調者統一批次同步（本輪未更動 `webApps`）。

## v002 主要升級與打磨重點
- **對齊最新 `webapp-kit` 規範（`d6540e5`）**：
  - 升級四層 [docs/KNOWLEDGE.md](KNOWLEDGE.md)（願景／憲法／真人原話 → 給人看的技術真相 → 核心決策與踩坑 → 近期收件區，精簡 ≤ 150 行）。
  - 補齊 Open Graph（`og:type`、`og:title`、`og:description`）。
  - 對齊共用 CSS Design Tokens（`--bg`、`--surface`、`--ink`、`--accent`、`--line`、`--radius`、`--tap-min: 44px`）、`:focus-visible`、主要互動觸控目標 ≥ 44×44px、WCAG AA 對比度與 `@media (prefers-reduced-motion: reduce)`。
  - 統一微互動契約：Toast 不擠動版面且 `1.8s` 自動淡出、快捷鍵 `?` 開說明／`Esc` 關彈窗／點擊彈窗遮罩關閉／`Ctrl/⌘+S` 下載離線單檔。
  - 防禦性前端：偏好設定整合為帶 `schemaVersion: 1` 的 JSON（向下相容舊鍵遷移、`try/catch` 包裝、損毀 JSON 安全降級不白屏）；新增全域 `error` / `unhandledrejection` 逃生出口提示條（附「重設設定」／「重新載入」）。
  - R053 分享流程：右上角彎箭頭維持開啟含 QR Code 的分享視窗，彈窗內新增首要按鈕 `#shareNativeBtn`（優先呼叫 `navigator.share`，不支援時降級複製乾淨網址並含 `execCommand` 備援；雙重失敗時自動展開 `#shareUrlBox` 唯讀網址欄供手動複製）。
  - 新增 GitHub Actions CI（`.github/workflows/verify.yml`）與 `tools/smoke.mjs`（桌機 `1280×800`／手機 `390×844` 無頭煙霧測試＋線上 Pages 檢查）。
- **UI 質感打磨**：
  - 棋子純 SVG `<defs>` 徑向漸層立體質感（暖象牙面／胡桃暗子背，零外部素材）、座標深墨對比強化、等寬數字（`tabular-nums`）防止讀數跳動、按鈕微按壓回饋、棋譜與打譜空狀態提示。
- **抓出並修復的 Bug**：
  - 補齊 `locales.js` 中 15 個語系原本殘留英文的 10 個分享／複製鍵，以及 5 個新增鍵（全部 18 語系 100% 在地化）。
  - 修復匯入棋譜（`ioImportBtn`）與 P2P 握手（`dc_hello`）後模式設定控制項未同步顯示實際規則（抽出 `syncControlsFromRules()`）。
  - 修復 `openStudyItem` 未清除猜著高亮按鈕、打譜翻步未清除舊評估箭頭、切換語言時打譜標題未重翻、`online` 模式未禁用 `redoBtn`、進入 `setup`/`spectate` 未隱藏評估面板、`index.html` `#offline` `download` 檔名寫死 `v001`、以及分享複製失敗時提示「下方文字框」卻無文字框的體驗缺口。
  - 維持 Zero CDN Drift（`offline.html` 零外部資源、完整內嵌 MIT 授權）。

## 驗證與建置指令
```powershell
node tools/offline.mjs
node --test tools/verify.mjs tests/dark-chess.test.mjs
node tools/audit-dark-chess.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4193 --lan 192.168.1.25
```

## 已驗收項目（v002）
- `node --test tools/verify.mjs tests/dark-chess.test.mjs`：25/25 PASS（含 `history/v001.html` 儲存隔離與無網路檢查）。
- `node tools/audit-dark-chess.mjs`：Layers 1, 2, 3, 5 全數 PASS。
- `node tools/audit-mutation.mjs`：12/12 (100.0%) KILLED。
- 無頭 Edge CDP 煙霧測試：桌機 `1280×800` 與手機 `390×844` 均 0 console/pageerror、0 失敗請求、0px 水平溢位；翻子、評估、QR `<svg>` 196×196、R053 `navigator.share` 與降級 Toast、`?` 快捷鍵、`schemaVersion: 1` 重整還原、損毀 JSON 降級、錯誤逃生出口與 `offline.html`（`file://`）全數 PASS。
- AI 校準：`engine.js` 與 `ai.js` 未異動，沿用 `v001` 校準結果（見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)）。

## 待補與後續事項
- 待協調者於 `webApps` 寫入鎖空閒後同步 `dark-chess` `v002` 至公開目錄。
