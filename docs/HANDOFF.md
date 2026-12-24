# 專案交接｜dark-chess（台灣暗棋）

> 家族共通規則與踩坑請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md) 與 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md)。

## 目前狀態（v001 · 已正式發布至 GitHub Pages）
- **專案路徑**：`C:\projects\webApp\dark-chess`
- **授權**：MIT（純 JS 輕量版，無須大師版）
- **版本**：`v001`
- **GitHub 儲存庫**：`https://github.com/peterkuo/dark-chess`（分支：`main`，首發提交：`08df3e18b3dcf2720ddfe2f446346d007222f629`）
- **正式網址（GitHub Pages）**：`https://peterkuo.github.io/dark-chess/`（Pages 部署 `#8832447855` `state: success`）
- **Local 測試清單**：已透過 `catalog.mjs --add dark-chess 台灣暗棋` 登記並刷新。
- **GitHub 公開目錄（`webApps`）**：因發布當下 `webApps` 寫入鎖有 13+ 個跨案維護工作排隊中，本次未強行搶鎖，待佇列清空後再補登 `dark-chess`（18 語系名稱已備妥於 `tools/directory-names.json`）。

## 使用者已確認的規則與設計
- 支援全部常見台灣暗棋變體為開局選項（記於 `localStorage`、棋譜與 P2P 握手）：
  - 砲連跳吃：預設關閉（可切換開啟，含「結束連吃」按鈕）
  - 砲暗吃：預設「翻打：敵吃己留」（可切換「關閉」或「強制盲吃」）
  - 無翻無吃判和步數：預設 `50`（可選 `40 / 60 / 不限`）
  - 長捉規則：預設「禁止單方長捉」（可切換「重複 3 次皆判和」）
- 完整保留憲法 9 項核對清單，零省略。

## 檔案分工
- `engine.js`：4×8 暗棋核心規則、全部變體、長捉與重複判和、純 JS FIPS 180-4 SHA-256 Commit-Reveal、DC1 盤面碼與文字棋譜匯出入、`getPublicState` / `buildSpectatorSnapshot` 零洩漏介面。
- `ai.js`：L1–L6 校準 AI（Expectiminimax ＋ 迭代加深 Alpha-Beta ＋ Zobrist TT ＋ 明盤算殺）與 `opponentLevel` 勝率評估。
- `classics.js`：8 組台灣暗棋經典殘局／戰術／實戰名局打譜。
- `pvp.js`：WebRTC PeerJS 4 碼開房、8 人唯讀觀戰、`createDarkChessProtocol` Commit-Reveal 與防重放／亂序驗證。
- `app.js` / `style.css` / `index.html` / `locales.js`：完整 UI（護眼 3 配色、18 語系、獨立分享與 SVG QR、打譜、擺殘局、存讀譜）。
- `tools/`：`offline.mjs`、`verify.mjs`、`preview.mjs`、`calibrate-levels.mjs`、`audit-dark-chess.mjs`、`audit-mutation.mjs`、`icons.mjs`。

## 驗證與建置指令
```powershell
node tools/offline.mjs
node --test tools/verify.mjs tests/dark-chess.test.mjs
node tools/audit-dark-chess.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4193 --lan 192.168.1.25
```

## 已驗收項目
- `tools/verify.mjs`：16/16 PASS；`tests/dark-chess.test.mjs`：9/9 PASS。
- 6 道品質驗收與 L1–L6 校準全數通過（詳見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)）。
- 桌機 `1280×800` 與手機 `390×844` 實機瀏覽器 E2E：0 Console Error、0px 水平溢出、QR `<svg>` 196×196 實機渲染通過。

## 待補項目
- 待 `webApps` 寫入鎖空閒後，將 `dark-chess` 補登至公開目錄 `webApps` 並同步主站 Sitemap。
