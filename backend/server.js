const express = require("express");
const path = require("node:path");
const mongoose = require("mongoose");
require("dotenv").config();

const Group = require("./models/Group");

const app = express();
const port = process.env.PORT || 3000;

// 讓後續的路由能從 req.body 讀取 JSON 資料
app.use(express.json());
app.use("/api/auth", require("./routes/auth"));
app.use("/api", require("./routes/events"));

app.use(express.static(path.join(__dirname, "..", "frontend")));

// 確認伺服器可以接收請求並回傳 JSON
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "TreeSync API is running" });
});

//建立群組&利用代碼查群組->Group的API---------
app.post("/api/groups", async (req, res) => {
  try {
    const { groupCode, members } = req.body;

    // 檢查群組代碼
    if (!groupCode || typeof groupCode !== "string") {
      return res.status(400).json({
        message: "請提供有效的群組代碼"
      });
    }

    // 建立群組
    const newGroup = await Group.create({
      groupCode: groupCode.trim().toUpperCase(),
      members: Array.isArray(members) ? members : []
    });

    res.status(201).json({
      message: "群組建立成功",
      group: newGroup
    });

  } catch (error) {
    // 群組代碼重複
    if (error.code === 11000) {
      return res.status(409).json({
        message: "此群組代碼已經存在"
      });
    }

    console.error("Create group failed:", error);

    res.status(500).json({
      message: "建立群組失敗"
    });
  }
});

app.get("/api/groups/:groupCode", async (req, res) => {
  try {
    const groupCode = req.params.groupCode.trim().toUpperCase();

    const group = await Group.findOne({ groupCode });

    if (!group) {
      return res.status(404).json({
        message: "找不到此群組"
      });
    }

    res.json({
      group
    });

  } catch (error) {
    console.error("Find group failed:", error);

    res.status(500).json({
      message: "查詢群組失敗"
    });
  }
});

// 連接 MongoDB------------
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


//6b26524247d2832dff307a6e