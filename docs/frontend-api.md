# TreeSync 前端串接指南

以下規格適用於 feature/backend-integration 分支，尚未部署。

## 先做哪一部分

1. 第一個 PR 做註冊、登入、顯示目前使用者及登出。可先用模擬回應完成畫面。
2. 第二個 PR 做行程新增、查詢、編輯及刪除。請使用已存在的測試群組代碼。
3. 等各自需要的 API 與前端在同一版本後，再實測並記錄結果。分開的分支無法靠一次啟動同時提供全部功能。

整合後從 backend 執行 npm.cmd ci 及 npm.cmd start，用 http://localhost:3000 開啟網頁，Fetch 使用相對路徑。若已整合 PR #2，需先在 backend/.env 設定 MONGODB_URI，請勿提交連線字串。GET /api/health 只驗證伺服器有回應。

## 登入及身分驗證

| 方法與路徑 | 傳送內容 | 成功回應 |
|---|---|---|
| POST /api/auth/register | name、email、password | 201，{ user }，接著需登入 |
| POST /api/auth/login | email、password | 200，{ user, token, expiresAt } |
| GET /api/auth/me | Bearer Token | 200，{ user } |
| POST /api/auth/logout | Bearer Token，無本文 | 204，無本文 |

user 含 id、name、email。姓名去除頭尾空白後 1–50 字，Email 必須有效且不超過 254 字元，密碼 8–128 字元且不能全空白。expiresAt 是毫秒時間戳記，Token 有效一小時。範例只在記憶體保留 Token，重新整理後需重新登入。不要印出密碼或 Token。

## 行程

群組及行程請求都要帶 Bearer Token。建立群組用 POST /api/groups，傳入 {"groupCode":"TEAM-2026"}。建立者自動加入。使用者明確選擇加入時呼叫 POST /api/groups/:groupCode/join。切換已加入的群組用 GET /api/groups/:groupCode，讀取 group.members 中的 userID、name、color。非成員查詢回傳 403，請勿自動加入。

| 方法與路徑 | 傳送內容 | 成功回應 |
|---|---|---|
| GET /api/groups/:groupId/events | 無本文 | 200，直接回傳行程陣列，沒有行程時為 [] |
| POST /api/groups/:groupId/events | 行程表單 | 201，完整行程物件 |
| PATCH /api/events/:id | 至少一個要修改的欄位 | 200，更新後的完整行程物件 |
| DELETE /api/events/:id | 無本文 | 204，無本文 |

所有表單欄位都是字串。新增時必填 title（非空白）和 date（有效的 YYYY-MM-DD）。選填 startTime、endTime（空字串或 HH:mm，兩者都有時結束須晚於開始）、color（如 #10a37f）、location、attendees（逗號分隔文字）、description、minutes。

**原本 app.js 的 payload 含 id，送出前務必移除。** id、groupId 由後端產生，放在網址或讀取回應即可。直接把完整行程物件送到 POST 或 PATCH 會得到 400。

## Fetch 範例

先載入以下共用函式。呼叫端用 try/catch 顯示錯誤，失敗時保留表單內容。

```js
let authToken = "";
async function api(path, method = "GET", data) {
  const headers = {};
  if (authToken) headers.Authorization = "Bearer " + authToken;
  if (data !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch("/api" + path, {
    method, headers, body: JSON.stringify(data)
  });
  if (res.status === 204) return;
  const result = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) authToken = "";
    throw new Error(result?.error || "HTTP " + res.status);
  }
  if (result === null) throw new Error("請確認 API 路徑和伺服器版本");
  return result;
}
```

以下片段放在各自的 async 事件處理函式內。name、email、password 取自表單。註冊只需執行一次。

```js
await api("/auth/register", "POST", { name, email, password });
const login = await api("/auth/login", "POST", { email, password });
authToken = login.token;
const { user } = await api("/auth/me");
```

以下用新建的測試行程示範四個操作。實際介面將各步驟分別綁定按鈕，寫入成功後重新查詢並更新畫面。

```js
const groupId = "TEAM-2026";
const listPath = "/groups/" + encodeURIComponent(groupId) + "/events";
const created = await api(listPath, "POST", {
  title: "期末討論", date: "2026-12-25", startTime: "14:00", endTime: "15:00"
});
const itemPath = "/events/" + encodeURIComponent(created.id);
await api(itemPath, "PATCH", { location: "圖書館" });
const events = await api(listPath);
await api(itemPath, "DELETE");
```

在原本 app.js 中，用 groupData.events = await api(listPath) 更新資料，再呼叫 renderAll()。切換群組時確認回應仍屬於目前群組。移除本機產生的範例行程及以 localStorage 覆蓋行程的邏輯。

```js
await api("/auth/logout", "POST");
authToken = "";
```

## 測試與限制

- 400 檢查表單格式，401 登入失敗或憑證失效，404 行程不存在，409 Email 重複。一般錯誤訊息讀取 result.error。
- 驗收時確認登入後能取得本人資料、登出後舊 Token 回傳 401、修改後重新查詢仍保留新值、刪除後列表不再顯示該筆。
- 重啟後用原帳號重新登入，再查詢相同群組和行程。
- 任一所屬群組成員可讀取行程。修改或刪除須加入所有相關群組。依行程 ID 操作時，無權限回傳 404。
