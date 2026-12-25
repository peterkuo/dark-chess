# dark-chess（台灣暗棋）專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `dark-chess` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後建議 ≤ 150 行）。跨棋種共通規則見 `../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md`。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 提供純靜態、秒開、零外部 CDN 依賴且可離線執行的台灣 4×8 暗棋 Web App，兼顧人類天花板級純 JS AI、完整象棋母版打譜／擺盤體驗與防作弊線上對戰。

### 🏛️ 不可動憲法原則
1. **嚴格隱藏資訊隔離**：AI 決策（`DarkChessAI.chooseMove`）、評估（`evaluatePosition`）與 P2P 觀戰封包（`buildSpectatorSnapshot`）僅允許存取 `getPublicState(state)`（`publicBoard` 與由已翻／已吃推算的 `unrevealedCounts`），架構上杜絕偷看未翻底牌。
2. **全規則變體一體連動**：`cannonChain`、`darkCapture ('enemy'|'off'|'always')`、`drawLimit`、`forbidChase` 統一由 `engine.js` 規範化並同步至 `ai.js`、UI 設定控制項、DC1 盤面碼、文字棋譜與 P2P 開房握手。
3. **純 JS 輕量版一次到位（MIT）**：台灣暗棋在純 JS 下已可達人類天花板與快速計算，不另拆出 `dark-chess-master`。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- `2026-12-25`：拍板將台灣暗棋常見變體（砲連吃、暗吃三態、無翻無吃步數、長捉禁手）全部做成開局選項；單一純 JS 版（MIT）不上大師版；完整保留二人對戰母版 9 項核對清單，零省略。
- `2026-12-25`：授權全面對齊最新 `webapp-kit` 規範（`d6540e5`）、補齊 R053 分享、打磨 UI/微互動、補 CI、封存 `v001` 並發布 `v002`。

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

> 專門用白話記錄「AI 知道、但真人未必清楚」的平台限制、隱藏假設、技術取捨代價與未來升級選項。

- `2026-12-25`｜離線單檔與 P2P 邊界｜畫面與 AI 零外部 CDN 依賴，離線開啟 `offline.html` 可完整單人／同機／打譜／擺盤；唯獨「線上雙人 P2P」需要連上 PeerJS 公開訊令伺服器（`wss://0.peerjs.com/peerjs`）與 STUN 完成握手，若對方防火牆嚴格（Symmetric NAT）可能需自建 TURN 中繼。
- `2026-12-25`｜歷史版本封存的儲存隔離規則｜`tools/history.mjs` 會以正則自動將封存版 `history/vXXX.html` 內的儲存呼叫加上 `archive:dark-chess:vXXX:` 前綴，並拒絕任何未處理的裸儲存字樣、`clear()`、`fetch(`、`href=`/`src=`；因此在 `app.js` 中（含註解）不可出現 `localStorage.clear()` 或裸 API 名稱。
- `2026-12-25`｜單檔離線版永不自動更新｜`offline.html` 設計為定格快照（連網也不自更），確保可收藏與復現；若瀏覽器線上開正式站，會自動檢查更新；主畫面安裝版則透過 `?` 內「檢查更新並安裝」手動更新。
- `2026-12-25`｜R053 分享設計取捨｜依二人對戰憲法，右上角彎箭頭固定開啟含 QR Code 的分享視窗；同時將 `shareNative` 作為彈窗內首要按鈕，優先呼叫 `navigator.share`、不支援時降級複製乾淨正式網址並顯示 1.8 秒不擠動版面的 Toast（`file://` 亦提供 `execCommand` 複製備援）。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- **AI 校準表現**：透過迭代加深＋根節點 Alpha 剪枝＋Zobrist TT，L1–L6 相鄰勝率落於 `65.8%–86.7%`，L3–L6 一步必勝／必防 0% 漏殺，L4–L6 100% 確定性，L6 P95 延遲僅 `187.9ms`。
- **DC1 盤面碼格式**：每列固定 8 格（`.` 空位、字母為明子、`?` 或 `?字母` 為暗子），不含換行，方便 URL `#pos=` 與手動貼上匯入。
- **防禦性偏好儲存**：偏好統一存於帶 `schemaVersion: 1` 的單一 JSON 鍵（`dark-chess:prefs`），讀取包 `try/catch` 並向下相容舊版 `dark-chess:*` 單鍵自動遷移；全域掛載 `window.error` / `unhandledrejection` 逃生提示條（附「重設設定」與「重新載入」）。

### 踩坑與解法（防重踩）
- **`qr.js` 參數坑**：複製自 `xiangqi` 的 `@paulmillr/qr` 包裝匯出為 `QrEncode`，`ecc` 須用 `'medium'`（非 `'M'`），否則會在 `try/catch` 中靜默退回純文字。
- **`locales.js` 非中日英分享文案殘留英文**：`v001` 時 15 個語系的 `share*`／`copied*` 鍵仍為英文；`v002` 已全數補齊 18 語系在地翻譯與新增的逃生條／空狀態鍵。
- **規則匯入／P2P 握手後 UI 控制項未同步**：`ioImportBtn` 與 `dc_hello` 改動 `rules` 後原本漏呼 UI 同步，導致模式視窗顯示舊規則；`v002` 已收斂為 `syncControlsFromRules()`。
- **打譜切換步驟與猜著按鈕狀態殘留**：`openStudyItem` 未清除猜著高亮、`study` 翻步未清舊評估箭頭、`applyLanguage` 未重翻打譜標題與摘要；`v002` 已一併修復。

## 📥 第四層：近期討論收件區（待壓縮）

- `2026-12-25`：完成 `v002` 升級（對齊 `webapp-kit` `d6540e5`：四層知識庫、OG tags、CSS Design Tokens＋44px 觸控目標＋`:focus-visible`＋`prefers-reduced-motion`、1.8s Toast、R053 `navigator.share`、全域錯誤逃生出口、`schemaVersion: 1` 偏好遷移、純 SVG 漸層棋子質感打磨、18 語系分享文案補齊、`.github/workflows/verify.yml`＋`tools/smoke.mjs`、封存 `v001`）。待 `webApps` 寫入鎖空閒後由協調者補登公開目錄。
