const mongoose = require("mongoose");

// 定義使用者的資料結構
const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },
    passwordHash: {
        type: String,
        required: true
    }
}, {
    timestamps: true
});

// 建立並輸出 User Model
const User = mongoose.model("User", userSchema);

module.exports = User;
