const express = require("express");
const path = require("node:path");
const mongoose = require("mongoose");
require("dotenv").config();

const Group = require("./models/Group");
const Event = require("./models/Event");
const User = require("./models/User");

const app = express();
const port = process.env.PORT || 3000;

// 讓後續的路由能從 req.body 讀取 JSON 資料
app.use(express.json());

app.use(express.static(path.join(__dirname, "..", "frontend")));

// 確認伺服器可以接收請求並回傳 JSON
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "TreeSync API is running" });
});

//建立群組&利用代碼查群組->Group的API---------
app.post("/api/groups", async (req, res) => {
  try {
    const { groupCode, ownerID } = req.body;

    // 檢查群組代碼
    if (!groupCode || typeof groupCode !== "string") {
      return res.status(400).json({
        message: "請提供有效的群組代碼"
      });
    }

    // 檢查擁有者 ID
    if (!ownerID || !mongoose.Types.ObjectId.isValid(ownerID)) {
      return res.status(400).json({
        message: "請提供有效的使用者 ID"
      });
    }

    // 確認使用者是否存在
    const owner = await User.findById(ownerID);

    if (!owner) {
      return res.status(404).json({
        message: "找不到此使用者"
      });
    }

    // 建立群組
    const newGroup = await Group.create({
      groupCode: groupCode.trim().toUpperCase(),
      ownerID: owner._id,
      members: [{
        userID: owner._id,
        name: owner.name,
        color: "#10a37f"
      }]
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

//更新群組資料

app.put("/api/groups/:groupCode", async (req, res) => {
  try {
    const groupCode = req.params.groupCode.trim().toUpperCase();
    const { members } = req.body;

    // 檢查傳入資料
    if (!Array.isArray(members)) {
      return res.status(400).json({
        message: "members 必須是陣列"
      });
    }

    // 查詢原本的群組
    const existingGroup = await Group.findOne({ groupCode });

    if (!existingGroup) {
      return res.status(404).json({
        message: "找不到此群組"
      });
    }

    // 檢查每位成員的 userID
    for (const member of members) {
      if (
        !member ||
        !member.userID ||
        !mongoose.Types.ObjectId.isValid(member.userID)
      ) {
        return res.status(400).json({
          message: "每位成員都必須提供有效的 userID"
        });
      }
    }

    // 取得所有成員的 User ID
    const userIDs = [
      ...new Set(members.map(member => String(member.userID)))
    ];

    // 確認使用者是否存在
    const users = await User.find({
      _id: { $in: userIDs }
    });

    if (users.length !== userIDs.length) {
      return res.status(400).json({
        message: "部分使用者不存在"
      });
    }

    // 整理成員資料，以資料庫中的名稱為準
    const newMembers = userIDs.map(userID => {
      const user = users.find(
        item => String(item._id) === userID
      );

      const originalMember = members.find(
        item => String(item.userID) === userID
      );

      return {
        userID: user._id,
        name: user.name,
        color: originalMember.color || "#10a37f"
      };
    });

    // 確保群組擁有者仍然是成員
    const owner = await User.findById(existingGroup.ownerID);

    if (!owner) {
      return res.status(500).json({
        message: "找不到群組擁有者"
      });
    }

    const ownerExists = newMembers.some(
      member => String(member.userID) === String(owner._id)
    );

    if (!ownerExists) {
      newMembers.push({
        userID: owner._id,
        name: owner.name,
        color: "#10a37f"
      });
    }

    // 更新群組成員
    const group = await Group.findOneAndUpdate(
      { groupCode },
      { $set: { members: newMembers } },
      { returnDocument: "after", runValidators: true }
    );

    res.json({
      message: "群組成員更新成功",
      group
    });

  } catch (error) {
    console.error("Update group failed:", error);

    res.status(500).json({
      message: "更新群組失敗"
    });
  }
});


//新增&查詢行程->Event的API---------

app.post("/api/events", async (req, res) => {
  try {
    const {
      title,
      date,
      startTime,
      endTime,
      location,
      attendees,
      color,
      description,
      minutes,
      groupCodes,
      createdBy
    } = req.body;

    // 檢查建立者 ID
    if (
      !createdBy ||
      !mongoose.Types.ObjectId.isValid(createdBy)
    ) {
      return res.status(400).json({
        message: "請提供有效的建立者 ID"
      });
    }

    // 確認建立者是否存在
    const creator = await User.findById(createdBy);

    if (!creator) {
      return res.status(404).json({
        message: "找不到此使用者"
      });
    }

    // 檢查群組代碼
    if (!Array.isArray(groupCodes) || groupCodes.length === 0) {
      return res.status(400).json({
        message: "至少需要指定一個群組"
      });
    }

    // 將群組代碼統一轉成大寫，並移除重複項目
    const normalizedCodes = [
      ...new Set(
        groupCodes.map(code =>
          typeof code === "string" ? code.trim().toUpperCase() : ""
        )
      )
    ];

    if (normalizedCodes.some(code => !code)) {
      return res.status(400).json({
        message: "群組代碼格式不正確"
      });
    }

    // 根據群組代碼尋找群組
    const groups = await Group.find({
      groupCode: { $in: normalizedCodes }
    });

    // 確認所有指定的群組都存在
    if (groups.length !== normalizedCodes.length) {
      return res.status(404).json({
        message: "部分指定的群組不存在"
      });
    }

    // 確認建立者是否為所有指定群組的成員
    const isMemberOfAllGroups = groups.every(group =>
      group.members.some(
        member => String(member.userID) === String(creator._id)
      )
    );

    if (!isMemberOfAllGroups) {
      return res.status(403).json({
        message: "建立者不是所有指定群組的成員"
      });
    }

    // 將參與者轉換成字串陣列
    const attendeeList = Array.isArray(attendees)
      ? attendees
      : typeof attendees === "string"
        ? attendees.split(",").map(name => name.trim()).filter(Boolean)
        : [];

    // 建立行程
    const newEvent = await Event.create({
      title,
      date,
      startTime,
      endTime,
      location,
      attendees: attendeeList,
      color,
      description,
      minutes,
      groupIds: groups.map(group => group._id),
      createdBy: creator._id
    });

    res.status(201).json({
      message: "行程建立成功",
      event: newEvent
    });

  } catch (error) {
    console.error("Create event failed:", error);

    res.status(500).json({
      message: "建立行程失敗"
    });
  }
});


app.get("/api/groups/:groupCode/events", async (req, res) => {
  try {
    const groupCode = req.params.groupCode.trim().toUpperCase();

    // 先尋找群組
    const group = await Group.findOne({ groupCode });

    if (!group) {
      return res.status(404).json({
        message: "找不到此群組"
      });
    }

    // 尋找包含此群組 ID 的行程
    const events = await Event.find({
      groupIds: group._id
    }).sort({
      date: 1,
      startTime: 1
    });

    res.json({
      message: "行程查詢成功",
      events
    });

  } catch (error) {
    console.error("Find events failed:", error);

    res.status(500).json({
      message: "查詢行程失敗"
    });
  }
});

//查詢行程
app.get("/api/events/:id", async (req, res) => {
  try {
    const eventId = req.params.id;

    // 檢查 ID 格式
    if (!mongoose.isValidObjectId(eventId)) {
      return res.status(400).json({
        message: "行程 ID 格式不正確"
      });
    }

    // 查詢行程
    const event = await Event.findById(eventId);

    if (!event) {
      return res.status(404).json({
        message: "找不到此行程"
      });
    }

    res.json({
      message: "行程查詢成功",
      event
    });

  } catch (error) {
    console.error("Find event failed:", error);

    res.status(500).json({
      message: "查詢行程失敗"
    });
  }
});

//修改行程
app.put("/api/events/:id", async (req, res) => {
  try {
    const eventId = req.params.id;

    // 檢查 ID 格式
    if (!mongoose.isValidObjectId(eventId)) {
      return res.status(400).json({
        message: "行程 ID 格式不正確"
      });
    }

    // 查詢原本的行程
    const existingEvent = await Event.findById(eventId);

    if (!existingEvent) {
      return res.status(404).json({
        message: "找不到此行程"
      });
    }

    const {
      title,
      date,
      startTime,
      endTime,
      location,
      attendees,
      color,
      description,
      minutes,
      groupCodes
    } = req.body;

    // 檢查群組代碼
    if (!Array.isArray(groupCodes) || groupCodes.length === 0) {
      return res.status(400).json({
        message: "至少需要指定一個群組"
      });
    }

    // 統一群組代碼格式並移除重複項目
    const normalizedCodes = [
      ...new Set(
        groupCodes.map(code =>
          typeof code === "string" ? code.trim().toUpperCase() : ""
        )
      )
    ];

    if (normalizedCodes.some(code => !code)) {
      return res.status(400).json({
        message: "群組代碼格式不正確"
      });
    }

    // 確認群組是否存在
    const groups = await Group.find({
      groupCode: { $in: normalizedCodes }
    });

    if (groups.length !== normalizedCodes.length) {
      return res.status(404).json({
        message: "部分指定的群組不存在"
      });
    }

    // 確認原建立者是否仍是所有指定群組的成員
    const creatorIsMember = groups.every(group =>
      group.members.some(
        member =>
          String(member.userID) === String(existingEvent.createdBy)
      )
    );

    if (!creatorIsMember) {
      return res.status(403).json({
        message: "行程建立者不是所有指定群組的成員"
      });
    }

    // 將參與者轉換成陣列
    const attendeeList = Array.isArray(attendees)
      ? attendees
      : typeof attendees === "string"
        ? attendees.split(",").map(name => name.trim()).filter(Boolean)
        : [];

    // 更新行程
    const updatedEvent = await Event.findByIdAndUpdate(
      eventId,
      {
        title,
        date,
        startTime,
        endTime,
        location,
        attendees: attendeeList,
        color,
        description,
        minutes,
        groupIds: groups.map(group => group._id)
      },
      {
        new: true,
        runValidators: true
      }
    );

    res.json({
      message: "行程修改成功",
      event: updatedEvent
    });

  } catch (error) {
    console.error("Update event failed:", error);

    res.status(500).json({
      message: "修改行程失敗"
    });
  }
});


//刪除行程
app.delete("/api/events/:id", async (req, res) => {
  try {
    const eventId = req.params.id;

    // 檢查 ID 格式
    if (!mongoose.isValidObjectId(eventId)) {
      return res.status(400).json({
        message: "行程 ID 格式不正確"
      });
    }

    // 尋找原本的行程
    const event = await Event.findById(eventId);

    if (!event) {
      return res.status(404).json({
        message: "找不到此行程"
      });
    }

    // 尋找行程所屬群組
    const groups = await Group.find({
      _id: { $in: event.groupIds }
    });

    // 確認建立者仍然是所有群組的成員
    const creatorIsMember = groups.every(group =>
      group.members.some(
        member =>
          String(member.userID) === String(event.createdBy)
      )
    );

    if (!creatorIsMember) {
      return res.status(403).json({
        message: "行程建立者不是所有群組的成員"
      });
    }

    // 刪除行程
    const deletedEvent = await Event.findByIdAndDelete(eventId);

    res.json({
      message: "行程刪除成功",
      event: deletedEvent
    });

  } catch (error) {
    console.error("Delete event failed:", error);

    res.status(500).json({
      message: "刪除行程失敗"
    });
  }
});

//刪除群組
//若底下的Event處於無群組狀態則會刪除
app.delete("/api/groups/:groupCode", async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const groupCode = req.params.groupCode.trim().toUpperCase();

    let deletedGroup = null;

    await session.withTransaction(async () => {

      // 尋找群組
      const group = await Group.findOne({ groupCode }).session(session);

      if (!group) {
        const error = new Error("找不到此群組");
        error.status = 404;
        throw error;
      }

      // 刪除群組
      await Group.findByIdAndDelete(group._id).session(session);

      // 從所有行程中移除此群組 ID
      await Event.updateMany(
        { groupIds: group._id },
        { $pull: { groupIds: group._id } },
        { session }
      );

      // 刪除已經沒有任何群組的行程
      await Event.deleteMany(
        { groupIds: { $size: 0 } },
        { session }
      );

      deletedGroup = group;
    });

    res.json({
      message: "群組刪除成功",
      group: deletedGroup
    });

  } catch (error) {
    console.error("Delete group failed:", error);

    res.status(error.status || 500).json({
      message: error.status === 404
        ? error.message
        : "刪除群組失敗"
    });

  } finally {
    await session.endSession();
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