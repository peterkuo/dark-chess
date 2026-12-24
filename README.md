# 台灣暗棋（Dark Chess / Banqi）

線上立即遊玩：**https://peterkuo.github.io/dark-chess/**  
公開工具目錄：https://peterkuo.github.io/webApps/

純靜態、零依賴、可離線執行的台灣 4×8 暗棋 Web App（MIT 授權，by TaiOne）。支援桌機與行動裝置，可加入主畫面安裝為 PWA，或透過 `Ctrl+S` / 問號說明頁下載單檔離線版（`offline.html`）。

## 主要特色
- **完整台灣暗棋規則選項**：首翻定紅黑、兵卒吃將帥／將帥不可吃兵卒、砲隔一子跳吃；支援切換「砲連跳吃（開／關）」、「砲暗吃（翻打敵吃己留／關閉／強制盲吃）」、「無翻無吃判和步數（50/40/60/不限）」、「禁止單方長捉」。
- **6 級校準 AI 與公開資訊評估**：Expectiminimax 期望搜尋 ＋ 迭代加深 Alpha-Beta ＋ Zobrist 置換表 ＋ 明盤殘局精確算殺；嚴格不偷看未翻底牌；單人「◎ 評估」依 `opponentLevel` 換算勝率。
- **對齊象棋母版完整體驗**：名局打譜／經典殘局（`classics.js`）、擺殘局、存／讀棋譜（含手動貼上匯入）、二人電腦輔助、護眼盤面配色、獨立分享／QR 彈窗、18 語系與單檔 `offline.html`。
- **免伺服器線上 P2P ＋ 最多 8 人唯讀觀戰**：採純 JS FIPS 180-4 SHA-256 Commit-Reveal 共同洗牌協議，觀戰封包嚴格屏蔽未翻暗子。

## 隱私與離線
- 遊戲紀錄、規則偏好與語言設定僅保存在本機 `localStorage`，不需登入、不上傳個人資料。
- 僅在正式站線上開啟時送出單次匿名頁面瀏覽計數（GoatCounter），不含網址參數、房號或棋譜資料；離線開啟與單檔 HTML 零網路連線。

## 本機開發與驗收指令
```powershell
node tools/offline.mjs
node --test tools/verify.mjs tests/dark-chess.test.mjs
node tools/audit-dark-chess.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4193 --lan 192.168.1.25
```
