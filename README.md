# TreeSync｜共享行程表與會議紀錄

TreeSync 讓小組以月曆或列表安排會議，在行程中記錄時間、地點、參與者與會議紀錄，並支援 JSON 備份與匯入。

**目前進度（2026-12-20，`feature/backend-integration`）**
註冊、登入和登出已串接後端。這個分支的月曆仍將行程寫入瀏覽器的 `localStorage`，前端串接行程 API 的變更見 [PR #6](https://github.com/willy950810-rgb/TreeSync/pull/6)。要驗證 MongoDB 資料保存，請使用下方的 API 測試流程。

> 目前只適合使用測試資料。群組 API 尚未要求登入，行程 API 只驗證登入狀態，尚未限制群組成員與行程建立者的操作權限。完成權限驗證前請勿公開部署。

## 系統架構

實線代表本分支已有的資料流，虛線代表待整合的前端功能。

```mermaid
flowchart TB
    subgraph Client["瀏覽器"]
        UI["TreeSync 月曆、列表與登入表單"]
        Local[("localStorage")]
        UI <-->|本機群組與行程| Local
    end
    subgraph Server["Node.js 與 Express"]
        Web["靜態檔案服務"]
        Auth["帳號與登入 API"]
        Memory[("程序記憶體")]
        Guard["驗證 Bearer Token"]
        Events["行程 API"]
        Groups["群組 API"]
        Models["Mongoose 資料模型"]
        Auth <-->|帳號與登入狀態| Memory
        Guard -->|查詢登入狀態| Memory
        Guard -->|驗證通過| Events
        Events --> Models
        Groups --> Models
    end
    Web -->|HTML、CSS、JavaScript| UI
    UI -->|Fetch| Auth
    UI -.->|行程操作| Guard
    UI -.->|建立與查詢群組| Groups
    Models <-->|讀寫群組與行程| Atlas[("MongoDB Atlas")]
```

| 資料 | 儲存位置 | 重啟後端後 |
|---|---|---|
| 帳號與登入狀態 | Node.js 記憶體 | 需重新註冊及登入 |
| 前端登入 Token | 網頁記憶體 | 原 Token 失效，重新整理網頁也會清除 Token |
| 本分支的月曆行程 | 瀏覽器 localStorage | 同一瀏覽器與來源可讀取，其他裝置不會同步 |
| API 建立的群組與行程 | MongoDB Atlas | 可重新查詢 |

群組使用唯一的 `groupCode`，後端會去除頭尾空白並轉為大寫。行程的 `groupIds` 存放一個或多個群組的 MongoDB ObjectId。網址中的 `groupId` 則填群組代碼。成員目前只有名稱與顏色，尚未連結使用者帳號。

## 本機啟動

準備 Node.js 24（本機測試版本 24.21.0）、npm、Git 與 MongoDB Atlas 測試資料庫。請資料庫管理員允許開發電腦目前的公網 IP 連線，並取得測試資料庫的連線字串。

以下指令使用 Windows PowerShell。已有專案的組員可從專案根目錄直接進入 `backend`，不需要重新下載。

```powershell
git clone https://github.com/willy950810-rgb/TreeSync.git
Set-Location TreeSync
Set-Location backend
npm.cmd ci
```

在 `backend/.env` 建立以下設定。將範例中的帳號、密碼和主機換成 Atlas 提供的值，密碼中的特殊字元需先做百分比編碼。整條 URI 保持同一行，請勿將密碼提交至 Git 或放入截圖。

```dotenv
MONGODB_URI="mongodb+srv://USERNAME:PASSWORD@CLUSTER.mongodb.net/treesync"
PORT=3000
```

```powershell
npm.cmd test
npm.cmd start
```

看到 `MongoDB connected successfully.` 後開啟 [TreeSync 首頁](http://localhost:3000/) 與 [健康檢查](http://localhost:3000/api/health)。Express 同時提供網頁和 API，不需另外啟動前端。健康檢查會回傳 `status`、`message` 和 `uptimeSeconds`，用來確認程序有回應。按 Ctrl+C 可停止服務。

## API

以下路徑皆以 `/api` 開頭。傳送 JSON 時使用 `Content-Type: application/json`。需要登入的端點請帶上 `Authorization: Bearer <token>`。Token 有效期為一小時，登出後失效。

| 方法與路徑 | 需要登入 | 請求與成功回應 |
|---|---|---|
| GET /api/health | 否 | 200，伺服器狀態 |
| POST /api/auth/register | 否 | name、email、password，201 回傳 user |
| POST /api/auth/login | 否 | email、password，200 回傳 user、token、expiresAt |
| GET /api/auth/me | 是 | 200，目前使用者 |
| POST /api/auth/logout | 是 | 204，無本文 |
| POST /api/groups | 否 | groupCode、選填 members，201 回傳 group |
| GET /api/groups/:groupCode | 否 | 200，群組資料 |
| GET /api/groups/:groupId/events | 是 | 200，按日期與開始時間排序的行程陣列 |
| POST /api/groups/:groupId/events | 是 | 行程表單，201 回傳新增的行程 |
| GET /api/events/:id | 是 | 200，回傳含 event 的物件 |
| PATCH /api/events/:id | 是 | 部分表單欄位，200 回傳更新後的行程 |
| DELETE /api/events/:id | 是 | 204，刪除整筆行程，所有關聯群組都會受影響 |
| POST /api/events | 是 | 行程表單及 groupCodes 陣列，201 回傳含 event 的物件 |
| PUT /api/events/:id | 是 | 完整行程表單及 groupCodes 陣列，200 回傳含 event 的物件 |

### 行程表單範例

新增行程必填 `title` 與 `date`。時間可留空，若兩者都有填寫，結束時間須晚於開始時間。單一群組表單的參與者用逗號分隔，送出時請移除 `id` 與 `groupId`。

```json
{
  "title": "期末專案彩排",
  "date": "2026-12-21",
  "startTime": "14:00",
  "endTime": "15:00",
  "location": "圖書館",
  "attendees": "小明, 小華",
  "color": "#10a37f",
  "description": "確認展示流程",
  "minutes": "確認每位組員的展示順序"
}
```

常見錯誤包括 400 欄位或 JSON 格式錯誤、401 登入失敗或憑證失效、404 群組或行程不存在、409 帳號或群組代碼重複。前端可讀取回應的 `error` 欄位。完整 Fetch 範例見[前端串接指南](docs/frontend-api.md)。

## 測試與驗收

在 `backend` 執行 `npm.cmd test`。目前 16 項測試涵蓋登入與登出、錯誤回應、群組驗證、行程 CRUD 和多群組操作。測試會模擬資料庫讀寫，不需連線至 Atlas。

另用 API 工具在測試資料庫驗證重啟後的資料保存：

1. 註冊、登入並取得 Token。用 POST /api/groups 建立一個未使用過的測試群組代碼。
2. 用 POST /api/groups/:groupId/events 新增上方範例，記下回傳的 id。用 GET 查詢同群組行程，確認該筆資料存在。
3. 停止並重新啟動後端。確認健康檢查的 uptimeSeconds 已重計，重新註冊並登入，取得新 Token。
4. 查詢同一群組，比對行程 id、標題、日期與起訖時間。確認後只刪除自己建立的測試行程。

本分支已完成一次重啟驗證。後端重啟 27 秒時，查回約 414 秒前建立的行程，以上欄位均相符。

## Render 部署準備

[render.yaml](render.yaml) 已設定單一 Web Service，尚未完成線上驗收。待帳號持久化、群組權限及前端串接測試通過，再將變更合併至 main。

1. 在 Render 使用 Blueprint 連結此 GitHub 儲存庫，保留專案根目錄，讓 Express 能讀取 frontend 資料夾。
2. 在 Render 填入 MONGODB_URI，並確認 Atlas 允許該服務的對外 IP。服務使用平台提供的 PORT。
3. 建置時在 backend 執行 npm ci 和 npm test，啟動時執行 npm start。設定已關閉後續自動部署。
4. 部署後檢查首頁、/api/health，並以兩個測試帳號驗證同群組共享及跨群組存取限制。

## AI 使用紀錄

使用 ChatGPT 與 Codex 協助比對前後端 API、整理重複路由、撰寫後端程式與測試、分析合併衝突及整理文件。驗證方式包括執行自動化測試、手動操作註冊登入與登出、透過本機 API 測試行程增刪改查，以及重啟後比對 MongoDB 行程資料。尚未完成的權限與線上部署測試列在上方。
