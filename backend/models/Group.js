const mongoose = require("mongoose");

// 定義群組成員的資料結構
const memberSchema = new mongoose.Schema({
    userID: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    color: {
        type: String,
        default: "#10a37f"
    }
}, { _id: false });

// 定義群組的資料結構
const groupSchema = new mongoose.Schema({
    groupCode: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    ownerID: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    members: {
        type: [memberSchema],
        default: []
    }
}, {
    timestamps: true
});

// 建立並輸出 Group Model
const Group = mongoose.model("Group", groupSchema);

module.exports = Group;
