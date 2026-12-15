const express = require("express");
const path = require("node:path");
const app = express();
const port = process.env.PORT || 3000;

// 讓後續的路由能從 req.body 讀取 JSON 資料
app.use(express.json());

// 確認伺服器可以接收請求並回傳 JSON
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "TreeSync API is running" });
});

// 只公開 frontend 目錄，開啟首頁時會自動載入 index.html
app.use(express.static(path.join(__dirname, "..", "frontend")));

app.listen(port, (error) => {
  if (error) {
    console.error(error.code === "EADDRINUSE"
      ? `連接埠 ${port} 已被占用，TreeSync 未啟動。請停止占用該埠的程式或改用其他 PORT。`
      : error);
    process.exitCode = 1;
    return;
  }
  console.log(`TreeSync: http://localhost:${port}/`);
  console.log(`TreeSync API: http://localhost:${port}/api/health`);
});
