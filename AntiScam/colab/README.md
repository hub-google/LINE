# AntiScam — Colab 互動驗收版

- [直接在 Google Colab 開啟 Notebook](https://colab.research.google.com/github/hub-google/LINE/blob/main/AntiScam/colab/AntiScam_Colab.ipynb)
- [Notebook 原始碼](./AntiScam_Colab.ipynb)
- [Node API 自動 smoke test](./smoke.mjs)

## 完成內容

1. Colab 啟動器自行準備 Node.js 22+（必要時校驗官方 Node 24 檔案）、稀疏下載 `AntiScam/`。
2. 自動執行既有語法檢查、回歸測試，再啟動 Node API。後台密碼由使用者在 Notebook 中輸入，不印出、不提交；管理頁面使用 Colab 內建 kernel port window 開啟，不使用第三方公開 tunnel。
3. 使用真實 API 分析合成詐騙訊息，確認 `DRY_RUN=true`。
4. **可選**：從固定上游 Git SHA 安裝實驗性 LINE.js，開啟登入 QR 視窗，掃碼後以已授權的測試 OpenChat `m...` 內部 ID 啟動只監控模式。沿用 Windows pilot 的 `run-local.mjs` 與現有安全開關。
5. 一鍵停止啟動程序；測試完成後應「中斷連線並刪除執行階段」。

## 尚未通過的驗收

- 尚未在真實 Google Colab 執行階段確認 QR 登入、反向代理視窗、LINE.js WebSocket 及完整生命週期。
- 尚未對真實 LINE OpenChat 測試訊息收取、共同管理員權限、刪文、移出成員；**不可宣稱已具備自動踢人服務**。
- 不支援 `blockMember`（踢出不等於禁止重新加入）；`readJoin` 未驗證。
- Colab 執行階段可能閒置中斷且有服務政策限制，不是 24 小時正式部署。真實登入涉及非官方 LINE.js，請僅用專用測試帳號及已同意測試的社群。

## 部署原則

只在 `main` 測試分支；不碰 `release`。Notebook 不會把登入 session、環境變數、密碼寫回 GitHub 或雲端硬碟。測試使用的 `AntiScam/.env` 與 `bridge/.env` 在 Colab VM 暫存；如果把整個 VM 分享給他人，資訊仍可能暴露。**真實刪文、踢人、封鎖預設全部關閉**。

CI 驗證 `npm run check`、`npm test`、Notebook JSON 與 Python 語法、`colab/smoke.mjs`；CI 不代表 Colab 或 LINE 實機驗收。
