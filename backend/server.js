const express = require("express");
const path = require("node:path");
const mongoose = require("mongoose");
require("dotenv").config();

const app = express();
const port = process.env.PORT || 3000;

// 讓後續的路由能從 req.body 讀取 JSON 資料
app.use(express.json());

app.use(express.static(path.join(__dirname, "..", "frontend")));

// 確認伺服器可以接收請求並回傳 JSON
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "TreeSync API is running" });
});

// 連接 MongoDB
mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("MongoDB connected successfully.");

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
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
    process.exitCode = 1;
  });
