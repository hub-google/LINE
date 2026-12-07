# Queue Monster｜排隊怪獸（原 LINE 預約）

## 店家與客人的全站驗收清單（2026-12-07）

範圍是本目錄發布的網站，以店家從開店到打烊、客人從找店到服務結束為主線。[專案需求](../PRD.md)／[對外入口清單](PUBLIC-ROUTE-AUDIT-20261113.md)。總部管理員是獨立第三種權限；本輪不以總部管理員身分操作，**未操作總部、正式門市、共用資料庫或真實 LINE／Email**。獨立 Mini App、舊 Next.js 範例與未上線 Arena 不屬於本站驗收。付款金額不等於已收款。

**讀法：**「UI」指實際 Chromium 在本機原碼或 build 上操作，依賴以虛構回應取代；「示範」指本站互動示範店，不代表營運站寫入；「契約」指執行既有邏輯或原碼測試，不能取代操作或證明後端權限。「待測」指尚無對應實測。每列可能包含多步；只把實際做過的寫在結果欄，未列的步驟一律待測。

### 店家：以一位店主與一位權限較低的店員核對

| ID／入口 | 怎麼測 → 預期 | 本輪結果 |
|---|---|---|
| M01 註冊、登入、復原 | 從店家介紹／教學註冊，測無效 Email、重複送出、登入、登出、忘記密碼、過期連結、復原後重新登入；首次補齊資料前不能跳過開店。 | 有登入／註冊契約；真正驗證信、密碼重設和登入後返回待測。 |
| M02 工作台 | 準備一筆候位、一筆預約及不同狀態訂單；對照摘要與清單，按「叫號管理」應到同店並找到同號。桌機與手機均可返回。 | UI：兩種尺寸均從工作台點到叫號管理，看到同一張 Q-019。 |
| M03 門市資料／分店 | 設店名、品牌圖、地址、營業類別；建立總店群、連結自己有權的分店，逐店核對預約、候位、有效訂單、金額、動作；移出前先核對門市。 | UI：分店原有 7 個欄名、只有 5 格資料。修後測試分店的 2 筆、NT$358、移出按鈕各在正確欄位。未真的新增或移除門市。 |
| M04 營業排程／窗口 | 選星期套用與複製營業方案；加特殊日、公休、跨休息時間、各窗口／診間場次及名額。核對顧客端相同日期，刪除或縮量前要說明既有預約影響。 | UI：48 組特殊日期可完整翻頁，遠期日期可進入編輯，換頁不清草稿；日期／容量有契約，正式寫入與顧客端讀回待測。 |
| M05 服務、菜單／優惠碼 | 獨立切換預約、取號、點餐；新增及編輯品項價格、規格、服務時長、緩衝、售完，設取餐間隔／容量；新增有日期、額度限制的優惠碼。關閉後舊紀錄仍可看。 | UI：服務設定可開；有菜單與容量契約。儲存後跨身分驗證、折扣／售完競爭待測。 |
| M06 通路／公告／OA | 改首頁文字與曝光、門市公告／照片；分別複製預約、抽號、點餐及兩種看板連結和 QR，以另一身分開啟，核對同店同功能；驗證 OA 連線成功和拒絕時的提示。 | UI：顧客通路可開；連結有契約。實機掃碼、店家 OA 綁定、實際送達待測。 |
| M07 預約處理／歷史 | 比對待處理與已處理預約，核對編號、時分、人數；報到、完成、未到、取消、還原／隱藏，取消促發前要能放棄；搜尋、狀態與日期篩選後，逐頁 CSV 和螢幕逐筆對帳。 | UI：完整歷史已核對查詢後兩頁資料與 CSV、未送出新篩選時不能下載舊資料；完整寫入、取消通知待測。 |
| M08 叫號／服務狀態 | 不同場次各排兩組；按下一位、指定、重叫、過號、保留／恢復、入場／服務／完成、復原。核對工作台、客人及看板一致；無待客不得叫號，兩位店員同按不能誤叫。 | UI：候位 Q-019 可見；一般隊列及分場最後一張保留票到期後都可叫號，未到期及其他場次不會開啟。完整跨裝置並發及通知待測。 |
| M09 訂單／廚房 | 立即與指定時間各下一筆；核對品項快照、金額、聯絡與預定時間；接單、製作、待取、取走、拒單、修正，核對廚房模式／提示音、歷史搜尋、分頁及取餐看板。 | UI：取餐歷史失敗可單獨重試，讀取與真正無資料不混淆，翻頁／切換篩選不重抓現場訂單；完整雙端接單／取走與實際音效待測。 |
| M10 預約與取餐日曆 | 切日／週／月及日期篩選、兩種分頁；讓兩種查詢分別失敗，確認另一份資料不被吞掉、錯誤不冒充零、可重試。同日換店後不可沿用舊店頁碼或遲到回應。 | **修後通過**：隔離回歸 3/3；兩種尺寸實際點重試，預約出錯時仍看到 QA-0179 與有效金額。 |
| M11 營運分析 | 比對 7／30／90 天預約、取號、訂餐、取消率、等待、熱門餐點、尖峰、有效金額，匯出 CSV 核對逐日合計；無資料與失敗不能混淆。 | UI：換區間不會下載上一期、較晚回來的舊結果不覆蓋、失敗不可匯出；見追加驗收。真實帳務對帳待測。 |
| M12 顧客管理 | 以兩位虛構客人檢查標籤、備註、未到、黑名單、明細、常客與消費；店員不得看到僅管理者有權看的資料。 | UI：店主可見顧客管理，切一般店員只見權限提示；資料庫隔離、實際寫入與歷史待測。 |
| M13 員工管理 | 店主邀請、重寄／複製邀請、員工接受與初設密碼，再測逾期和錯帳號，最後確認升任／停權後可操作的範圍。 | UI：店主看到測試員工、一般店員沒有寄邀請按鈕；邀請相關舊測項仍紅，未寄真信。 |
| M14 支援與裝置 | 桌機側欄、手機更多選單、教學、示範、回上一頁和重新整理；檢查重要按鈕不被通知遮住、可用鍵盤操作，新版提示可重新載入。 | 店家頁已用兩種視窗做局部操作；實機／螢幕報讀、全站鍵盤巡覽待測。 |

### 客人：找店、取得服務、查進度、離店

| ID／入口 | 怎麼測 → 預期 | 本輪結果 |
|---|---|---|
| C01 店家搜尋 | 從首頁點搜尋，試熱門、關鍵字、類別、地區、服務、排序、分頁與空結果；點卡片／服務入口應開正確門市。 | UI：熱門、點餐篩選、無結果通過；卡片可依點餐、取號或看板篩選開正確入口。排行或分類清單故障時，直達連結的關鍵字仍可搜尋。完整地區／排序／翻頁待測。 |
| C02 身分、入口與隱私 | 無登入開「我的紀錄」、舊網址跳轉、LINE 登入／拒絕、換帳號及回原頁；不得呈現別人的個資或假稱已登入。 | UI：未綁定不顯紀錄，舊 mine／game 導向正確；真實 LINE／換帳號待測。 |
| C03 預約 | 選日期、服務／人員／診間、時段、人數；漏姓名、錯手機、已滿不可成功；確認摘要再送、連點只產生同一張含編號的回執。 | 示範：美容選 Mina 11:00、手機格式拒絕；診所滿額阻擋，改選可用人數成功。真實庫滿額競爭、斷線重送待測。 |
| C04 我的預約 | 從紀錄開明細，改期／改資料、加入行事曆、取消，核對狀態與店家可見內容；已結束或非本人不能改。 | 示範：改聯絡姓名、取消後狀態正確。ICS 僅契約；端到端授權、行事曆匯入待測。 |
| C05 現場候位 | 選不同場次及人數，測 0、1、20、21、重複領取、候位組數、重新整理、過號與保留、取消後重領。 | 示範：21 人被擋、2 人取得 R015、前方 2 組、本人單可追蹤且拒重領。實際跨裝置叫號／取消讀回待測。 |
| C06 診間 | 有預約前後分別嘗試取號；選診間，滿額不能送；報到後只出對應診間號碼，不和別診混號。 | 示範：2 診不可直接取號，6 人滿額；改成 2 人、15:00 成功。真實報到串接待測。 |
| C07 點餐 | 即時／預約取餐，選規格及數量、清空、手機／市話、備註、確認金額、下單、取消時限；店家接單至取走後核對同一單編號。 | 示範：空購物車／錯手機被擋，用市話買蛋餅並取消。UI：單店清單和訂單詳情的 15 秒到期、逾期不送請求及期限內虛構取消已驗收；真實雙端寫入待測。 |
| C08 優惠券、團購、再訂 | 試有效、過期、未達門檻及超額券；改購物車後重算。分享團單、成員購買／退出、結單／安全重訂，庫存和價格以新回執為準。 | 優惠券權限和團購鎖單有原碼契約；主揪與團員已用虛構資料驗收重開本人餐點、規格與草稿。正式雙身分結單待測。 |
| C09 跨店紀錄／進度 | 在單店「我的」與平台「我的紀錄」間切換；核對進行中、歷史、全部、常用店及明細。製作中留在進行中，取走／拒單／取消進歷史，狀態顯示中文。 | UI：7 種訂單狀態在「進行中／歷史／全部」正確，以「製作中」搜尋回到正確單。不同真人帳號、停業店及多頁歷史待測。 |
| C10 公開看板 | 以匿名開各店的叫號、取餐看板與預覽，選正確場次；測無號、重整、暫停、離線再連線，不顯示顧客個資。 | UI：兩診獨立叫號、A12→A13、空診與停業不顯舊號；P013 待取、P014 製作分區且不露測試姓名／電話。取餐看板已測門市下架清舊號、瀏覽器斷線標示及恢復；真實跨裝置推送待測。 |
| C11 提醒與 LINE | 測接近叫號、到號、過號／狀態改變、訂單待取與已完成；同一事件不重送、不錯人；關閉網頁與拒收時勿保證送達。 | 示範通知可開關、不擋改單，且只收本人叫號、報到、接單；另有通知契約。本輪未推播。 |
| C12 公開頁與離線 | 試手機／桌機介紹頁、影片、互動教學、隱私與條款、回報入口；PWA 離線仍有提示，連線後恢復，個人資料不殘留。 | UI：打開隱私、條款，點離線頁重新連線；PWA 與影片另有契約。未送回報、未測真實斷網或實機安裝。 |

**追加驗收：互動示範的雙身分通知（基準 `f45ac94`）**。示範店家處理種子號碼 R013／R014、預約 P001 或訂單 B001，不得改變這位客人的收件匣或使他誤以為輪到本人。切回客人，仍可見公開叫號進度；只有處理本人 R015、P004、B003 才顯示對應通知。P004 仍連到第 2 診本人號碼，B003 接單後仍顯示原單狀態。修正前這三條在兩個視窗全部重現（0/6）；修正後用 Chromium 在 GitHub Pages 本機打包版重跑（6/6，客人套件合計 32/32）。純示範資料，未發 LINE，亦未連線到正式門市。

**追加驗收：查看今天候位不改明天的預約（基準 `4429e9f`）**。在同一家門市，客人先選明天 15:00、輸入聯絡資料並進到確認，切去「現場取號」再回預約。本輪在 390×844 和 1366×768 的 Chromium 都重現原程式把明天誤改為今天。修後候位仍按台灣今天查詢，回預約保留日期、聯絡資料和時段，並重新查名額；等查詢或出錯時不能送出，若重查仍有位會恢復原草稿，若已滿則撤下原確認。滿額後即使回補名額，再選同時段也要重新確認。用實際網站前端、虛構 RPC 回應測試，未送出真實預約，也未發 LINE。

**追加驗收：回應遺失後改選，再送原時段（基準 `0950ce0`）**。A 已成立、回應遺失，客人改送 B，再回來送 A。舊前端只記最後一次送出的識別，會把 A 改成新請求；一般預約／服務場次在桌機、手機共四種都重現。修後在同一分頁、同一已驗證身分、相同預約內容 24 小時內，A 和 B 各自保留請求識別，A 重試只找回原回執，獨立的 B 不會覆蓋 A。只保留請求摘要、隨機識別及時間，不新增明文姓名或電話儲存；缺少可核對的回執時不清掉原識別。隔離瀏覽器以虛構回應驗收四種皆通過，未送出真預約、未發 LINE。跨分頁、跨裝置及正式實單未驗收。

**追加驗收：營運分析畫面與 CSV 只用同一期資料（基準 `b76d3fb`）**。舊版從 30 天切 7 天、查詢尚未完成時，手機和桌機都能下載名為 `7days.csv` 的檔案，內容卻是 30 天。修後，門市、角色、帳號與選擇區間未配對完成時不顯示前期數字，也不能下載；90 天先回來時，晚回的 7 天不會覆蓋。訂餐明細其中一路失敗，顯示錯誤且可重試；只有成功讀回無紀錄時才顯示空資料並允許匯出正確欄名。390×844、1366×768 的 Chromium 都實際下載並比對兩種 CSV；另在既有 CI 驗證門市／帳號變更、期間不符與一般店員不能查詢。使用虛構報表，未讀取正式營運資料。

**追加驗收：測試站取餐看板與 QR 發布（基準 `ef2c594`）**。店家「顧客通路」提供取餐看板網址，但 MAIN 的 GitHub Pages 另用一份人工檔案清單，漏掉已打包的 `pickup-board.html` 和 `vendor/qrcode.min.js`；公開測試站確實回 404。改成發布經驗證的完整打包輸出，並在現有 CI 逐檔比對 `booking/`、舊 `saas/` 的輸出，也保護正式區和其他專案。隔離驗收確認 390×844 與 1366×768 都能產生取餐看板 QR，客人能看到待取與製作分區且不顯示私人聯絡資訊。只改測試發布流程，未發正式版、未送真實通知或訂單。

**追加驗收：超過 40 組特殊日期仍能找到並編輯（基準 `5f26d47`）**。舊版把已讀回的日期分組後只顯示最早 40 組，沒有翻頁；店家看不到已儲存的遠期公休或加開。修後先列仍有效及未來的設定，最近的在前；已過期的留在後面。全部分頁可編輯或使用原有的移除按鈕。390×844、1366×768 上以同一份 48 組虛構資料重現，修後逐頁檢查無遺漏或重複、跨今日的公休未拆分、換頁保留草稿、遠期設定正確回填日期／時段／名額。此輪未儲存到共用庫，未操作正式網站或通知。

**追加驗收：完整預約歷史與下載使用相同篩選（基準 `6baf829`）**。舊版在已查結果上編輯新關鍵字，未重新查詢就能按下載或翻頁；畫面顯示新條件，下載的卻是舊條件的 26 筆。修後以最近成功的查詢條件核對畫面、分頁和 CSV。關鍵字、日期或狀態有變更時，畫面會提示先查詢、不再顯示舊列表，匯出按鈕停用；恢復原條件可回到相符結果，較慢的回應也不會抹掉新輸入。390×844、1366×768 以虛構預約重現舊下載並驗收修正；逐頁檢查 A 的 26 筆及 C 的 CSV，未讀取或寫入正式預約、未發 LINE。

**追加驗收：只剩保留票的隊列，到期後仍能叫下一位（M08／K06，基準 `9df4d94`）**。舊版只在前端已看到「候位中」時開啟叫號；若最後一張票留在「保留中」，即使到了約定期限，也無法使用會依店家規則把它排回去的叫號按鈕。修後只針對目前隊列，以原本資料中的到期時間更新畫面和按鈕，不會自動叫號或查詢伺服器；店員按下後仍由原有後端核對期限、順位和狀態。390×844、1366×768 各測一般／分場隊列，舊版四種均重現，修後四種皆可呼叫正確隊列的虛構 Q-017；未到期、無期限與其他場次均不誤開。未操作正式門市、未改資料庫，也未發 LINE。

**追加驗收：歷史訂單讀取失敗不再顯示 0 筆（M09，基準 `cbb8189`）**。舊版查詢失敗後仍顯示「沒有符合條件的訂單」，店家無從判斷是真的沒有，還是暫時看不到。修後歷史和現場出餐分開讀，明確區分查詢中、讀取失敗及成功無資料；可單獨重試、翻頁與切換篩選，較慢的舊回應不會蓋過新條件。390×844、1366×768 皆重現舊問題；修後實際從錯誤重試，翻到第 26 筆，再切換到無資料的篩選。延遲舊回應時，現場單仍可見，無額外重抓。全程使用虛構訂單，未連正式資料庫或 LINE，未新增排程。

**追加驗收：取消期限到了，訂單兩個畫面立即更新（C07，基準 `2aca8e6`）**。舊版只改倒數旁的提示，點餐清單和單筆詳情還說「可取消」，畫面更新較慢時也能送出已逾期的取消請求。修後兩個入口共用既有 15 秒期限，同步更新狀態、收掉取消按鈕；就算畫面還沒更新，按下當刻也先核對期限。390×844、1366×768 的清單和詳情共 4 個流程都重現舊矛盾並通過修後測試；逾期未送請求，期限內只送一筆虛構取消，清單的新餐點規格草稿不受影響。倒數只在有未過期訂單時更新畫面，未新增任何查詢、排程、真實訂單或 LINE 通知。

**追加驗收：點店家卡片會開啟正在找的服務（C01，基準 `3718f3b`）**。舊版整張卡片的連結總是優先開預約；對同時提供多種服務的店家，從點餐、取號或看板結果點店名或卡片空白處，仍會跳到預約。現在整張卡和所選服務按鈕共用同一個店家網址；未篩選時保留原本的優先順序，其他服務按鈕也都保留。390×844、1366×768 各實點未篩選、點餐、取號及看板，共 8/8 通過。測試使用虛構店家和已攔截網址，未登入 LINE 或送出任何紀錄。

**追加驗收：熱門排行故障不阻斷找店（C01，基準 `cc8c4e9`）**。舊版等排行和分類都成功才執行連結帶來的關鍵字；其中一路太慢或失敗，使用者已輸入的搜尋就沒有送出。搜尋現在直接執行，排行和分類選項各自讀取；排行出錯只在排行區提示，不會覆蓋搜尋結果。分類較晚才到時，沒有名稱結果的搜尋也不用等待；若原條件仍一樣、且只有一個吻合分類，再補查該分類一次。手機與桌機確認排行遲到、排行失敗、分類失敗，以及分類遲到四種情境，共 8 條通過。使用虛構店家，未新增背景輪詢、未登入 LINE。

**追加驗收：停用門市的取餐看板不再顯示舊號碼（C10，基準 `f5581b9`）**。舊版把「找不到門市」當成網路錯誤，仍顯示舊待取、製作與待接單資料，且繼續同步。現在伺服器確定門市不存在或已停用時，會清掉舊號並停止原有同步；暫時斷線則保留畫面、標明上次成功時間，恢復連線即換成新資料。晚到的舊回應不會把下架看板重新打開。390×844 與 1366×768 皆驗收下架、暫時讀取失敗、Chromium 斷網再連線，以及舊回應遲到，共 8/8。使用虛構號碼與隔離連線，未觸及正式站、DB 或通知。

**追加驗收：重新開啟團購不會把本人已選餐點清空（C08，基準 `284316f`）**。舊版名單雖顯示本人已選 2 份，購物車卻沒有從本人資料還原；此時按儲存會送出空清單並覆寫原選擇。現在只從本人、當前團購及門市的有效回應還原數量與規格，其他團員不混進自己的購物車；讀取失敗不允許儲存，重新讀取會保留本人尚未存的修改。390×844、1366×768 分別驗收主揪及團員，四種均重現空清單並通過修後驗收。既有新建團購所選餐點也保留。使用虛構團購，未操作共用資料庫、正式門市、LINE 或實際結單。

**跨角色閉環（未全部驗收）：** 客人取得預約／號碼／訂單 → 店家以同一編號處理 → 客人重新開啟看見新狀態 → 看板不洩漏私人聯絡資料。以兩家測試店重做一次，再切帳號檢查隔離。瀏覽器虛構回應只證明前端行為；實際 RPC 授權、共用資料、LINE 送達必須另外測試。

### 本輪執行證據及重跑方式

- 基準為 main `0979c343`（與原取樣 `4e9b494b` 的排隊怪獸程式及 CI 輸入完全相同），全程使用隔離副本與測試資料；UI 視窗 390×844、1366×768，不等同實機。店方測試使用網站原生模組、同一個日曆載入函式與畫面渲染，替換外部驗證／RPC，攔截所有外部請求。日曆舊版回歸 3/3 失敗：預約錯會丟掉取餐成功回應、讀取中顯示假零、同日跨店取錯頁。修後 3/3 通過；另確認成功回傳空集合才顯示零。
- 客方 13 條流程 × 兩種視窗＝26/26（18 次網站／靜態頁面，使用虛構資料；8 次互動示範，不是 26 筆真實交易）。原本跨店頁漏列製作中，且顯示英文狀態；現與店內顧客頁共用同一份分類與中文標籤。手機示範預約成功後，原本自動彈出通知會遮住「儲存修改」；改為小螢幕保留未讀鈴鐺、由客人按開，桌機保留原行為，兩尺寸均重測。
- 分店明細原表頭 7 欄、每列只渲染 5 欄。修後用一分店 2 筆、NT$358 測得金額／筆數／操作各在自己的欄，未改金額計算或資料表。
- 全庫基線及本輪結果見下表；「紅燈」是測試結果，不直接等於線上功能壞掉。仍需逐項區別過時的原碼比對與真正操作錯誤，不能用移除斷言換全綠。

| 測試層級 | 結果 |
|---|---|
| 未改 main：所有 `QueueMonster/tests/*.test.*` | 392 通過／9 未通過（共 401）。 |
| 兩身分補丁整合版 | 397 通過／9 未通過（共 406），相同 9 個舊測項；新增行為回歸沒有引入新紅燈。 |
| Pages 工作流程選用的測試清單（本機重跑，非遠端 Action） | 346/346 通過。此清單與全庫清單不同。 |
| 舊紅燈追蹤 | 自動輪詢／即時同步 2、叫號繼續／復原 2、搜尋卡與公開頁標籤 2、特殊日期編輯 1、員工邀請及密碼啟用 2（其中一份測試檔解析失敗）。尚未據此宣告整站通過。 |

- 舊擴測「公開頁面不得出現『免登入』」同時掃到獨立試用頁。桌機與手機的無登入試用均顯示「使用模擬資料」，可以取得局部試用號碼 R015 及切換至店家，不發出寫入或 RPC；這不是營運端免驗證，也不是需刪除的錯誤說明。

從 repo 根目錄執行（僅本機，勿填正式憑證）：

```sh
npm ci --prefix .github/frontend
node --test QueueMonster/tests/staff-booking-calendar-contract.test.mjs QueueMonster/tests/customer-record-category-tabs.test.mjs
node --test QueueMonster/tests/*.test.mjs QueueMonster/tests/domain-logic.test.js
# 使用已安裝的 Playwright Chromium；或傳 CHROMIUM_BIN=/path/to/chromium
node QueueMonster/tests/browser/merchant-role-smoke.mjs
node QueueMonster/tests/browser/merchant-analytics-smoke.mjs
node QueueMonster/tests/browser/merchant-history-filter-smoke.mjs
node QueueMonster/tests/browser/merchant-queue-hold-expiry-smoke.mjs
node QueueMonster/tests/browser/merchant-pickup-history-smoke.mjs
node QueueMonster/tests/browser/customer-pickup-deadline-smoke.mjs
node QueueMonster/tests/browser/directory-filtered-card-smoke.mjs
node QueueMonster/tests/browser/directory-search-dependency-smoke.mjs
node QueueMonster/tests/browser/pickup-board-unavailable-smoke.mjs
node QueueMonster/tests/browser/customer-group-draft-smoke.mjs
node QueueMonster/tests/browser/booking-queue-draft-smoke.mjs
node QueueMonster/tests/browser/booking-retry-draft-smoke.mjs
# 客方另需 Python Playwright；也可用 --site 指向打包目錄、--chrome 指定 Chromium
python QueueMonster/tests/browser/customer-role-smoke.py
```

> **2026-11-16 遊戲逛街下架：** 舊版像素城市探索介面已從 `directory.html` 移除，舊 `directory.html?mode=game` 網址會安全轉為一般搜尋（`mode=search`）。一般店家搜尋、熱門排行、預約、現場取號及線上點餐繼續提供服務。原遊戲 JS/CSS 已停止發布並由 Pages 部署清除；新的 Arena 整合尚未上線，規劃見 [ARENA-INTEGRATION-PLAN.md](../ARENA-INTEGRATION-PLAN.md)。


> **2026-11-13 最新導覽與連結：** [公開網址／相容性盤點](PUBLIC-ROUTE-AUDIT-20261113.md)。平台「搜尋店家」為獨立 `directory.html`；平台「我的紀錄」為獨立 `my-records.html`（**跨所有店家**的預約／取號／訂餐紀錄同頁呈現）。**個別店家**的「歷史紀錄」仍在 `?view=customer&merchant=<slug>&tab=mine`，兩者不得混淆。舊 `directory.html?mode=mine` 及 `mode=last-board` 皆安全轉向新跨店頁，其他搜尋與服務連結保留。下方較早日期的操作規劃僅供歷史參考，以本節為準。

專案識別名稱：`QueueMonster`。正式英文品牌為 **Queue Monster**；完整專案已更名至 `QueueMonster/`，部署及測試路徑同步更新，公開網址與 LINE LIFF 維持相容。
實際網站：https://hub-google.github.io/LINE/booking/

## 三個入口
- 平台總後台：?view=platform
- 企業管理：?view=staff&merchant=greenfield-salon
- 顧客網頁：?view=customer&merchant=greenfield-salon
- 第二個租戶：?view=customer&merchant=demo-clinic（僅預約）

## 架構
- 前端：GitHub Pages，gh-pages 分支 booking/index.html（過渡期同步保留 saas/index.html；同版原始碼在 main/QueueMonster/saas/index.html）。
- 後端資料：共用 Supabase 專案 `unapiwajmgqqtdkixaab`；實體資料表統一 `qm_` 前綴，既有 `so_*` RPC 名稱維持相容，不修改其他產品資料。
- 所有寫入經 Supabase Auth + SECURITY DEFINER RPC 驗證權限後執行。公開讀取資料經 `so_public_state` 過濾，顧客只能看到自己的預約與取號紀錄。
- 企業開通及設定：`so_create_tenant`、`so_update_tenant`。
- 員工邀請：`so_invite_staff`、`so_accept_invite`（需已驗證電子郵件）。
- 預約/取號/叫號：`so_book`、`so_cancel_booking`、`so_take_number`、`so_cancel_number`、`so_staff_action`。
- 平台首次啟用：`so_claim_platform_admin`，一次性開通碼儲存在 private schema SHA-256 雜湊，使用後自動刪除。
- PostgreSQL migration 已實際套用到 Supabase：`line_saas_multi_tenant_admin_customer`、`line_saas_one_time_platform_admin_bootstrap`。

## 資料表與 RPC 命名規範（2026-11-12 已生效）

正式 Supabase `unapiwajmgqqtdkixaab` 的 QueueMonster **實體資料表全為 `qm_*`**（原 `public.so_*` 39 張、`private.so_*` 3 張已原地改名，另有原存 `qm_admin_pin_guard` 1 張，共 43 張；舊 `so_` 實體表 0 張）。原有資料、外鍵、Trigger、權限保留。

新 SQL、Supabase Client 直接查表、Edge Function、Realtime 表名與測試一律使用 `qm_*`，例如 `qm_tenants`、`qm_members`、`qm_reservations`、`qm_tickets`、`qm_service_sessions`、`qm_schedule_rules`、`qm_schedule_exceptions`、`qm_pickup_orders`、`qm_menu_items`、`qm_line_links`。**既有 `so_*` RPC／資料庫函式名稱保留相容**（例如 `so_public_state`、`so_staff_action`），不得混淆為實體表名。勿改動 Workforce `wm_`、標案 `ti_` 等其他產品表。

依據：[正式 Migration](../supabase/migrations/20261112073327_queue_monster_qm_table_prefix.sql)、[完整命名規範](../supabase/TABLE-NAMING.md)、[主 PRD（DB-NAME-001）](../PRD.md)。

## 驗收
- 真實資料庫已執行交易回滾測試：平台開通、新租戶、邀請員工、顧客預約、取號、店員叫號、分店管理查詢。
- 測試資料只使用暱稱，請勿輸入正式顧客個資。
- GitHub Pages 是靜態託管；資料由 Supabase 保存，絕不能將 service_role / secret key 存在前端程式碼中。
- 已完成單一示範 LINE OA 的 LIFF 身分連結與預約／取號／叫號推播。尚未完成每家企業獨立綁定 OA、多店分店、支付、正式客戶資料告知及隱私條款。
- 若 Supabase Auth 沒有啟用匿名登入，顧客入口將提示連線錯誤；需在 Auth Settings 啟用 Anonymous Sign-ins。

## 安全
- 平台管理權限不會因一般註冊而取得；需在首次啟用頁輸入私下提供的 64 碼一次性開通碼。
- `qm_tenants` 等實體表繼續遵守現有 RLS、GRANT 與 private schema 權限規則；改名不可放寬匿名存取。
- 生產上線前須完成實機多裝置驗收與資料保護規範確認。

## LINE OA + LIFF 實際整合（2026-11-03）

- 已部署 Supabase Edge Function：`https://unapiwajmgqqtdkixaab.supabase.co/functions/v1/line-bridge`
- Webhook URL：`https://unapiwajmgqqtdkixaab.supabase.co/functions/v1/line-bridge?action=webhook`
- 使用 GitHub Actions Workflow：`.github/workflows/line-oa-deploy.yml`，更新主分支 LINE Edge 程式或 Workflow 後自動執行，也可手動觸發；由 GitHub Secrets 安全同步至 Supabase Edge Functions Secrets。
- 顧客 LIFF 登入後，後端使用 LINE ID token verify API 驗證 LINE 身分，再以 `qm_line_links` 連結現有 Supabase Auth 使用者與企業。
- 店員按「叫下一位」後由 Edge Function 驗證店員權限、當日叫號狀態，再呼叫 LINE Messaging API Push 通知。
- Webhook 在處理前驗證原始 request body 的 LINE HMAC-SHA256 簽章；follow/unfollow 透過僅 service_role 可呼叫的資料庫 RPC 原子化去重，以 webhookEventId 防重送、事件時間防亂序。未設定 Secret 回應 503；偽造簽章回應 401。
- **2026-11-03 實際憑證已部署並通過設定檢查**：`line-bridge?action=config` 回傳 `loginReady:true`、`messagingReady:true`；仍需真實手機完成身分驗證、加好友與通知接收測試。
- 需要在 GitHub Actions Secrets 設定以下值，**不能放在 README、公開 GitHub 原始碼或 gh-pages**：
  - `SUPABASE_ACCESS_TOKEN`（可部署此 Supabase 專案的個人存取權杖）
  - `LINE_MESSAGING_CHANNEL_ID`
  - `LINE_MESSAGING_CHANNEL_SECRET`
  - `LINE_MESSAGING_ACCESS_TOKEN`
  - `LINE_LOGIN_CHANNEL_ID`
  - `LINE_LOGIN_CHANNEL_SECRET`
  - `LINE_LIFF_ID`
- Secrets 設定完成後：GitHub Actions 自動部署並檢查 `?action=config`、LINE Messaging token、Webhook URL 與啟用狀態，及合法／偽造 Webhook 簽章；最後仍須用手機 LINE 好友帳號完成預約、取號及叫號通知實測。
- LIFF ID 與 Channel ID 本質屬公開識別碼，LIFF ID 會在用戶瀏覽器中曝光；真正的 Channel Secret、Access Token 必須只存在於後端 Secrets。
- LINE 官方帳號可能只會允許向好友或符合 Messaging API 條件的使用者發訊息，最終需用真實手機／LINE 好友關係驗收通知。
- 此程式目前以**單一示範 OA** 的後端 Secrets 綁定，不可直接當作多商家不同 OA 的完整自助綁定產品；多企業使用不同 OA 時，需加入商家級安全的 token 對應表與權限。
- 目前工作流程透過 Supabase 預設的 Service Role / Secret Key 在 Edge Function 執行受權限檢查的資料操作，憑證絕不傳到瀏覽器。

## 2026-11-03 LINE 通知／實測版本

- 正式 SaaS 網頁：https://hub-google.github.io/LINE/booking/
- 顧客取號：https://hub-google.github.io/LINE/booking/?view=customer&merchant=greenfield-salon&tab=queue
- 顧客預約：https://hub-google.github.io/LINE/booking/?view=customer&merchant=greenfield-salon&tab=reserve
- 店員入口：https://hub-google.github.io/LINE/booking/?view=staff&merchant=greenfield-salon
- LIFF URL：https://liff.line.me/2012346974-bmC3fZuf
- LINE Developers LIFF Endpoint URL 應設為顧客取號網址，並啟用 openid scope。
- Messaging API Webhook：https://unapiwajmgqqtdkixaab.supabase.co/functions/v1/line-bridge?action=webhook；verify_jwt=false 且需 LINE 原始 request body HMAC 驗證。
- GitHub Actions 在 Edge Function 或 Workflow 更新後自動部署，驗證 OA Messaging token、設定 webhook URL（若已有不同 URL 則避免覆寫）、測試 webhook 及合法／偽造簽章；2026-11-03 實際 Actions log 已確認 LINE webhook enabled、HTTP 200、偽造簽章 401。
- LINE 通知已包含預約成功、取號成功、叫號通知。DB 核實本人或店員權限，並用 qm_line_push_log 的事件唯一鍵避免重送；Messaging API token 不進前端。
- LINE API 接受發送不表示對方已送達或已讀。顧客須加入對應 OA 為好友且未封鎖。
- 實測前置：同一 Provider 的 LINE Login 和 Messaging API、LIFF openid scope、手機完成 LINE 綁定、已加 OA 好友；叫號需已驗證 Email 的正式店員或平台管理員登入。
- Webhook 已支援 follow/unfollow 防重送且拒收已知取消好友者的推播。通知目前由前端完成預約／取號／叫號資料庫 RPC 後呼叫 Edge Function，尚未包含完全獨立於網頁的通知佇列與失敗重試、跨裝置顧客身分整併、多企業獨立 OA Token 自助管理。
- CI 的 LIFF 設定自動讀取與修正需要額外的 `LINE_LOGIN_CHANNEL_SECRET` GitHub Secret；2026-11-03 13:30（台灣時間）檢查時該值尚未設定，故此項僅警告、不阻擋部署。當日已有一筆成功的 LINE 身分連結紀錄，不能僅憑此警告斷言 LIFF 身分功能失敗。
- 實機測試尚未驗證 LINE 推播已送達；需先加示範 OA 好友且未封鎖。資料庫目前平台管理員與店員權限皆為零，沒有授權帳號之前不能測試店員叫號；勿為驗收隨意授權匿名用戶。

## 真實資料庫／LINE 端到端測試規範（2026-11-03）

- **已撤除** `demo / demo12345` 與 `?demo=1` 的本機模擬後台，正式網址只操作真正 Supabase。不要重建 localStorage 虛擬取號、虛擬員工或虛擬總公司資料，也不能把模擬按鈕點擊當作驗收。
- 顧客用 LINE LIFF 授權，前端由 Supabase 匿名認證建立內部識別（無需顧客填寫帳密），Edge Function 驗證 LINE ID Token、取得 LINE 暱稱並寫入 `qm_line_links`。後端 `so_book` 和 `so_take_number` 以資料庫已驗證的顯示名稱為準，忽略不可信的前端暱稱。
- 顧客預約／取號 RPC 寫入 `qm_reservations`／`qm_tickets`。真實店員以授權 Email 登入，從 `so_staff_state` 讀取同一套資料，按叫號時 `so_staff_action` 更新資料庫，`line-bridge` 根據資料庫真實的剛叫號票券使用 LINE Messaging API 發送通知。預約／取號成功也會觸發相應的 LINE 推播。
- 總公司總覽透過 `so_platform_overview` 即時顯示各企業今日預約、候位、現在叫號、已完成及員工數；平台管理權限必須由 `qm_platform_admins` 授予。員工管理使用真正的 `qm_members` 和 `qm_invites`。
- **管理權限未自動開通**：2026-11-03 查詢時 `qm_platform_admins` 和 `qm_members` 都是 0 筆。第一位平台管理員必須先以真實已驗證 Email 建立帳號，使用既有的一次性開通碼啟用，或由專案管理者確認 Email 後在資料庫授權；不可開放公共 demo 密碼直接獲得管理員權限。
- `line-bridge?action=config` 顯示登入及 Messaging API 憑證已配置，只代表設定就緒，**不等於**真實使用者已收到通知；還需本人在 LINE 授權、加官方帳號為好友，並驗證預約成功、取號成功和店員叫號的實際推播。
- LINE Channel Secret、Messaging Access Token、Supabase service_role 等秘密資料只放後端環境／GitHub Actions Secrets，禁止提交公開原始碼。

## 真實 Supabase 一鍵測試登入
- 總公司與門市店員入口皆提供一鍵登入；輸入欄位僅為自動配置的測試身分說明，沒有公開固定管理員密碼。
- 登入會在 Supabase Auth 建立真正的匿名使用者，呼叫 `so_test_login` 開通每個瀏覽器專屬的 QA 企業及真實 `qm_members` 管理權限。
- 總公司測試帳號只可操作自己建立的 QA 企業，不能讀取或修改其他正式企業。總公司列表、員工管理、預約、取號、叫號均直接讀寫 Supabase。
- 店員頁面可複製專屬 LINE 顧客網址，需使用真實 LINE 帳號授權、加好友並取號，再驗證 Messaging API 推播。
- 測試帳號保存在該瀏覽器的 Supabase Auth 工作階段，清除瀏覽器資料或登出後可能需要重新建立新測試企業。


## 2026-11-05 通用服務單位：同一網站支援多服務隊列

本功能只在商家手動啟用後使用，不另外建立醫院／餐廳／櫃台專版。一般店家的預約、取號與叫號流程完全保留。

開啟方式：
1. 以授權店家管理員開啟 [店員後台](https://hub-google.github.io/LINE/booking/?view=staff) →「企業設定」。
2. 在「服務單位與場次」勾選「啟用多服務單位」；需要科別或服務分類再勾選「顯示服務分類」。
3. 若預約報到後需要接入叫號，勾選「預約報到後加入該場次叫號」；必須先有預約與叫號模組。
4. 在**同一個管理位置**新增服務單位（可為醫師、櫃檯、服務組別、區域），設定分類及排序；再指定日期、場次時間與可預約名額。啟用後原「菜單及服務」不再提供第二套資源新增 UI。
5. 顧客使用既有商家網址選單位、場次，預約或現場取號。店員從原「預約管理」篩選單位、在原「叫號管理」切換場次。
6. [公開看板](https://hub-google.github.io/LINE/booking/board.html) 使用原本 `?merchant=<商家代碼>`；同商家有多場次時同頁分卡顯示，也可加 `&session=<場次 UUID>` 僅顯示單一隊列。

資料庫使用 `qm_booking_resources`、`qm_service_sessions`、`qm_reservations`、`qm_tickets`，登入與 LINE OA 使用既有架構。專案 SQL 遷移已套用至原 Supabase，不需另接新資料庫。

**部署與測試說明：** 網站、資料庫及 Edge Function 已更新；已驗證 SQL 交易中雙隊列可同時報到及叫號、重複報到不會重發票券，測試使用回滾交易而未保留假病患資料。真實 LINE 手機收件、付款與各醫院既有 HIS 串接仍須個別驗收。

## 前端分檔

主要應用已改為 `app/` 原生 ES 模組，事件與後台分頁分別放在 `actions/`、`staff/`，領域狀態放在 `state/`。頁面 CSS／JS 放在 `assets/`，正式建置會壓縮並產生內容雜湊檔名。來源結構、初始化順序及驗收指令見 [app/README.md](app/README.md)。
