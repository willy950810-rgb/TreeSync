const Event = require("../models/Event");
const Group = require("../models/Group");
const { isObjectIdOrHexString } = require("mongoose");

const { isMember } = require("../middleware/membership");

function denied(res) {
  return res.status(403).json({ error: "沒有此群組的操作權限" });
}

// Reading requires one shared group. Changes affect every linked calendar.
async function accessibleEvent(req) {
  const event = await Event.findById(req.params.id);
  if (!event || !event.groupIds.length) return null;
  const groups = await Promise.all(event.groupIds.map(id => Group.findById(id)));
  const allowed = group => isMember(group, req.user);
  return (req.method === "GET" ? groups.some(allowed) : groups.every(allowed)) ? event : null;
}

const defaults = {
  title: "", date: "", startTime: "", endTime: "", color: "#10a37f",
  location: "", attendees: "", description: "", minutes: ""
};

function readEvent(body, previous = defaults) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const fields = Object.keys(body);
  if (!fields.length || fields.some(key =>
    !Object.hasOwn(defaults, key) || typeof body[key] !== "string"
  )) return null;

  const event = { ...previous, ...body };
  event.title = event.title.trim();
  const { title, date, startTime, endTime, color } = event;
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = new Date(date);
  if (isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if ((startTime && !time.test(startTime)) || (endTime && !time.test(endTime))) return null;
  if (startTime && endTime && endTime <= startTime) return null;
  if (!/^#[0-9a-f]{6}$/i.test(color)) return null;
  return event;
}

function fields(doc) {
  const data = {};
  for (const key of Object.keys(defaults)) data[key] = doc[key] ?? defaults[key];
  data.attendees = doc.attendees.join(", ");
  return data;
}

function present(doc, groupId) {
  return { ...fields(doc), id: String(doc._id), groupId };
}

function invalid(res) {
  return res.status(400).json({ error: "請檢查行程欄位、日期和時間" });
}

function missing(res) {
  return res.status(404).json({ error: "找不到行程" });
}

function attendeeList(value) {
  return value.split(",").map(name => name.trim()).filter(Boolean);
}

exports.list = async (req, res) => {
  const groupCode = req.params.groupId.trim().toUpperCase();
  const group = await Group.findOne({ groupCode });
  if (!group) return res.status(404).json({ error: "找不到群組" });
  if (!isMember(group, req.user)) return denied(res);
  const events = await Event.find({ groupIds: group._id }).sort({ date: 1, startTime: 1 });
  res.json(events.map(event => present(event, groupCode)));
};

// Group URLs use the calendar format. POST/PUT /events also support multiple groups.
exports.save = async (req, res) => {
  const single = req.params.groupId !== undefined;
  const { groupCodes, ...body } = req.body ?? {};
  if (single && groupCodes !== undefined) return invalid(res);
  const codes = single ? [req.params.groupId] : groupCodes;
  if (!Array.isArray(codes) || !codes.length ||
      codes.some(code => typeof code !== "string" || !code.trim())) return invalid(res);
  const unique = [...new Set(codes.map(code => code.trim().toUpperCase()))];
  if (!single && Array.isArray(body.attendees)) {
    if (body.attendees.some(name => typeof name !== "string")) return invalid(res);
    body.attendees = body.attendees.join(",");
  }
  const data = readEvent(body);
  if (!data) return invalid(res);
  const groups = await Group.find({ groupCode: { $in: unique } });
  if (groups.length !== unique.length) return res.status(404).json({ error: "找不到群組" });
  if (!groups.every(group => isMember(group, req.user))) return denied(res);
  data.groupIds = groups.map(group => group._id);
  data.attendees = attendeeList(data.attendees);
  if (req.method === "PUT") {
    const original = await accessibleEvent(req);
    if (!original) return missing(res);
    const event = await Event.findOneAndUpdate({ _id: original._id, groupIds: original.groupIds }, data, {
      returnDocument: "after", runValidators: true
    });
    if (!event) return missing(res);
    return res.json({ event });
  }
  data.createdBy = req.user.id;
  const event = await Event.create(data);
  res.status(201).json(single ? present(event, unique[0]) : { event });
};

exports.checkId = (req, res, next, id) => {
  if (!isObjectIdOrHexString(id)) return missing(res);
  next();
};

exports.get = async (req, res) => {
  const event = await accessibleEvent(req);
  if (!event) return missing(res);
  res.json({ event });
};

exports.update = async (req, res) => {
  const event = await accessibleEvent(req);
  if (!event) return missing(res);
  const data = readEvent(req.body, fields(event));
  if (!data) return invalid(res);
  const group = await Group.findById(event.groupIds[0]);
  if (!group) return res.status(404).json({ error: "找不到群組" });
  for (const key of Object.keys(req.body)) {
    event[key] = key === "attendees" ? attendeeList(data[key]) : data[key];
  }
  event.$where = { groupIds: event.groupIds };
  await event.save();
  res.json(present(event, group.groupCode));
};

exports.remove = async (req, res) => {
  const event = await accessibleEvent(req);
  if (!event || !await Event.findOneAndDelete({ _id: event._id, groupIds: event.groupIds })) return missing(res);
  res.status(204).end();
};
