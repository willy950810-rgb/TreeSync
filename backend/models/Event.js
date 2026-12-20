
const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true
    },
    date: {
        type: String,
        required: true
    },
    startTime: {
        type: String,
        required: true
    },
    endTime: {
        type: String,
        required: true
    },
    location: {
        type: String,
        default: ""
    },
    attendees: {
        type: [String],
        default: []
    },
    color: {
        type: String,
        default: "#10a37f"
    },
    description: {
        type: String,
        default: ""
    },
    minutes: {
        type: String,
        default: ""
    },
    groupIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Group",
        required: true
    }],
    createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
    }
}, {
    timestamps: true
});

const Event = mongoose.model("Event", eventSchema);

module.exports = Event;
