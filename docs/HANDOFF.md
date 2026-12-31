# 專案交接｜dark-chess（台灣暗棋）

> 家族共通規則與踩坑請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md) 與 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md)。

## 目前狀態（v004 · Wave 2 對齊棋類 v2 憲法與 R163 護眼配色）
- **v004 更新重點（2026-12-27）**：
  - 補齊全域 `[hidden] { display: none !important; }`（R105）、`#helpDialog` 移為首個 `<dialog>`（R168）、`t(key)` 安全 fallback（R095）、`classics.js` `en` 優先 fallback（R123），`stability-lint` 達成 **0 error / 0 warn**。
  - 新增 **R163 護眼背景與功能區配色**（6 組校準預設色票＋自訂 `<input type="color">`，WCAG 亮度自動推導 `--surface`/`--btn`/`--line`/`--ink`/`--red` 等並持久化於 `dark-chess:prefs`），深色模式同步轉暗並微降棋盤亮度（`brightness(0.93)`），補齊 18 語系翻譯。
  - 新增 `#evalBar` 細長勝率條（不擠移棋盤 `0px`）、猜招自動暫停評估防洩題、`#boardSvg` Pointer 拖曳雙模式（觸控上偏 `30px` 防遮指）與 `pvpResignBtn` / `setupClearBtn` 3 秒二次確認（R099）；未改動 `engine.js` / `ai.js`。
  - 重建 `offline.html`（`v004`），`verify.mjs`＋`tests/dark-chess.test.mjs` **25/25 PASS**、`stability-lint` **0 error / 0 warn**、`stability-smoke` **8/8 gates PASS**。

## 前版狀態（v003 · 已依 REVIEW.md 完成 Top 3 與關鍵 Bug 修繕）
- **專案路徑**：`C:\projects\webApp\dark-chess`
- **授權**：MIT（純 JS 輕量版，無須大師版）
- **版本**：`v003`（`v001` 已封存至 `history/v001.html` 並登錄於 `history/index.json`）
- **GitHub 儲存庫**：`https://github.com/peterkuo/dark-chess`（分支：`main`）
- **正式網址（GitHub Pages）**：`https://peterkuo.github.io/dark-chess/`
- **GitHub 公開目錄（`webApps`）**：已排入 `directory-queue`（待總控統一同步公開清單）。

## v003 修繕重點（依 `docs/REVIEW.md`）
- **Top 1 死鈕修復與防誤觸**：
  - 補齊 `#pvpRulesBtn` 點擊事件，於線上／觀戰模式點擊可透過 Top Layer Toast 顯示目前房間完整規則摘要（砲連跳、砲暗吃、無進度判和、禁長捉、電腦輔助）。
  - 修正 `#swapBtn` 於同機雙人（`local`）模式可點卻無反應的死鈕問題，改為僅在單人對電腦（`solo`）模式啟用。
  - `#newGameBtn` 新增兩段式防誤觸確認（對局進行中／連線中／打譜中／擺殘局時，首次點擊進入警示待確認並彈出 Toast，3.5 秒內再按才清空重開；任何棋步或模式切換自動復原），避免誤觸清空盤面或靜默斷線。
  - 移除 `#modeMenuBtn` 搶焦的 `.primary-btn`，並為 `#evalBtn` 補上 `.is-active` 與 `aria-pressed` 啟用態回饋。
- **Top 2 首屏 80/20 減法與手機視口重排**：
  - 將低頻 `#language` 移入 `#helpDialog` 頂部，手機 `.topbar` 穩住單列不換行。
  - 將 `#evalStrengthSelect` 從 `#playBar` 移至 `#evalPanel` 標題列右側，精簡主操作列為 4 高頻（`悔棋 / 評估 / 新一局 / 模式`）＋ 2 次頻（`前進 / 換手`）。
  - 手機斷點（`≤ 820px`）透過 CSS `display: contents` + `order` 重排為 `棋盤 → 評估面板 → 主操作列 → 未翻暗子記牌格 → 棋譜`，讓操作列緊貼棋盤下方。
- **Top 3 去符號暗語、零跳動記牌格與細節補齊**：
  - `#statusMeta` 的 `⛓`／`⚡`／`◎` 改為 18 語系可讀規則微膠囊標籤（如 `砲連跳`、`強制盲吃`、`禁暗吃`）。
  - `#poolBar` 改為紅黑兩列固定 7 欄 Grid（歸零降透明度保留格子），徹底消除翻子過程中版面高度跳動。
  - 補齊打譜模式鍵盤快捷鍵（`←` / `→` / `Space`）、`#pvpDialog` 防火牆／對稱式 NAT 連線提醒，以及 18 語系共 9 組新增鍵值。
  - 重建 `offline.html`（`v003`）維持 100% 單檔離線獨立運作。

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

## 已驗收項目（v003）
- `node --test tools/verify.mjs tests/dark-chess.test.mjs`：25/25 PASS（含 18 語系完整性、`offline.html` 一致性、`history/v001.html` 儲存隔離檢查）。
- `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs dark-chess`：PASS（0 error, 0 warn）。
- `node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs dark-chess`：PASS（5/5 gates）。
- AI 校準：`engine.js` 與 `ai.js` 未異動，沿用 `v001` 校準結果（見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)）。

## 待補與後續事項
- 待總控統一批次同步 `dark-chess` `v003` 至公開目錄（`webApps`）。

## v005 回歸檢查

進入連線房時撤銷舊 AI 計時器。R252 再核對棋局與控制權，避免延遲動作干擾新局。

## 2026-12-29 · wave2 DARK-CHESS-P1-001

全明盤的公開未翻池清空，局部殘局若缺公開組成則以問號顯示，不推測暗子。 Chrome 桌機及手機尺寸離線檔、專案測試 16 項通過，靜態檢查無新增錯誤或警告。v006 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v006

已處理 moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 16 項及 strict 通過。沿用本機候選，未提交、未發布。
