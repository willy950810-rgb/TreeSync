# TreeSync｜共享行程表與會議紀錄

TreeSync 讓小組以月曆或列表安排會議，在行程中記錄時間、地點、參與者與會議紀錄，並支援 JSON 備份與匯入。

## 專案狀態

已完成前端、後端及 MongoDB Atlas 資料庫整合，
並部署至 Render，支援跨帳號與跨裝置共享行程。

- 正式網站：https://treesync.onrender.com
- API 健康檢查：https://treesync.onrender.com/api/health
- 部署平台：Render
- 資料庫：MongoDB Atlas
- 核心功能線上驗收日期：2026-12-21
> 只使用測試資料。知道群組代碼的登入者可主動加入。舊資料缺少帳號關聯時請先確認擁有者，再另行遷移。

## 系統架構

本專案使用 Node.js 與 Express 建立後端服務，
前端透過 Fetch API 與後端交換 JSON 資料，
並透過 Mongoose 操作 MongoDB Atlas。
前後端共同部署於 Render。

```mermaid
flowchart TB
    subgraph Client["使用者瀏覽器"]
        UI["HTML / CSS / JavaScript"]
        Local[("localStorage")]
        UI -->|目前群組代碼| Local
    end

    subgraph Server["Render 雲端伺服器"]
        Web["Node.js / Express"]
        Auth["註冊與登入 API"]
        Memory[("Session 記憶體")]
        Guard["Token 身分驗證"]
        Groups["群組 API"]
        Events["行程 CRUD API"]
        Permission["群組成員權限驗證"]
        Models["Mongoose 資料模型"]

        Web --> Auth
        Web --> Guard
        Auth <-->|登入狀態| Memory
        Auth --> Models
        Guard -->|驗證 Token| Memory
        Guard --> Groups
        Guard --> Events
        Groups --> Models
        Events --> Permission
        Permission --> Models
    end

    UI <-->|Fetch API / JSON| Web
    Web -->|提供靜態網頁| UI
    Models <-->|資料讀寫| Atlas[("MongoDB Atlas")]
    Atlas --- User["User"]
    Atlas --- Group["Group"]
    Atlas --- Event["Event"]
```

| 資料 | 儲存位置 | 重啟後端後 |
|---|---|---|
| 帳號 | MongoDB Atlas | 用原帳號重新登入 |
| 前端登入 Token | 網頁記憶體 | 原 Token 失效，重新整理網頁也會清除 Token |
| 登入狀態 | Node.js 記憶體 | 需重新登入 |
| API 建立的群組與行程 | MongoDB Atlas | 可重新查詢 |

群組代碼會去除頭尾空白並轉為大寫。ownerID 與 members[].userID 連到使用者。行程以 groupIds 連到群組，以 createdBy 記錄建立者。任一所屬群組的成員可讀取，修改及刪除需同時加入所有相關群組。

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
| POST /api/groups | 是 | 傳入 groupCode，201 回傳 group，建立者自動加入 |
| GET /api/groups/:groupCode | 是 | 200 回傳 group，非成員 403 |
| POST /api/groups/:groupCode/join | 是 | 200 回傳 group，重複加入不新增成員 |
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

### 後端自動化測試

在 backend 資料夾執行：

npm.cmd test

共 20 項自動化測試，全部通過。
測試使用模擬資料庫，不會修改 MongoDB Atlas 中的實際資料。

測試範圍包含：

- API 健康檢查與錯誤處理
- 使用者註冊、登入與登出
- Token 身分驗證
- 群組建立與成員權限驗證
- 行程新增、查詢、修改及刪除
- 非群組成員存取限制
- 跨群組行程操作權限

### 實機功能驗收

驗收日期：2026-12-21

| 測試項目 | 測試結果 |
|---|---|
| Render 線上服務啟動 | 通過 |
| API 健康檢查 | 通過 |
| MongoDB 資料持久化 | 通過 |
| 使用者註冊與登入 | 通過 |
| 建立、加入及切換群組 | 通過 |
| 行程新增、查詢、修改及刪除 | 通過 |
| 非群組成員存取限制（本機 API 測試） | 通過 |
| 跨帳號共享行程 | 通過 |
| 電腦與手機跨裝置資料同步 | 通過 |

### 跨裝置測試流程

1. 使用者 A 在電腦建立共享群組及行程。
2. 使用者 B 加入相同群組。
3. 使用者 B 在手機登入並切換至該群組。
4. 確認使用者 B 可以查看使用者 A 建立的行程。
5. 使用者 B 修改及刪除測試行程。
6. 使用者 A 重新取得群組資料，確認修改及刪除結果。
## Render 雲端部署

本專案已透過 Render Blueprint 部署，使用單一 Web Service
同時提供前端網頁與後端 API，並連接 MongoDB Atlas。

### 部署資訊

| 項目 | 設定 |
|---|---|
| 部署平台 | Render |
| 執行環境 | Node.js 24.21.0 |
| 部署分支 | main |
| 服務方案 | Free |
| 資料庫 | MongoDB Atlas |
| 健康檢查路徑 | /api/health |
| 部署設定檔 | render.yaml |

### 部署流程

1. 將專案上傳至 GitHub。
2. 使用 Render Blueprint 連接 GitHub 儲存庫。
3. 讀取專案根目錄的 render.yaml。
4. 設定 MONGODB_URI 環境變數。
5. 執行 npm ci 安裝套件及 npm test 執行測試。
6. 執行 npm start 啟動伺服器。
7. 透過健康檢查及實機操作確認部署結果。

### 正式網站

- [TreeSync 共享行程表](https://treesync.onrender.com)
- [API 健康檢查](https://treesync.onrender.com/api/health)

### 注意事項

- Render 免費方案閒置後可能進入休眠，首次請求需等待服務重新啟動。
- 伺服器重新啟動後，使用者需要重新登入。
- 帳號、群組與行程資料儲存於 MongoDB Atlas。
- 程式碼自動部署已關閉，更新後需手動部署。
- 資料庫連線字串透過環境變數管理，不應上傳至 GitHub。

## AI 使用紀錄

本專案開發期間使用 ChatGPT 與 Codex 協助以下工作：

- 規劃系統架構與 API 設計。
- 協助撰寫後端程式及自動化測試。
- 確認前後端 API 資料格式。
- 分析程式錯誤及 Git 合併衝突。
- 協助設定 Render 雲端部署。
- 整理 README 與 API 技術文件。

團隊透過 GitHub Code Review、自動化測試、
本機 API 測試及線上跨裝置實機操作，
驗證程式功能與資料存取結果。