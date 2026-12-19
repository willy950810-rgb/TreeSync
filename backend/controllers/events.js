const { randomUUID } = require("node:crypto");

// 開發期間暫存，重啟後清空。
const events = new Map();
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

exports.list = (req, res) => {
  res.json([...events.values()].filter(event => event.groupId === req.params.groupId));
};

exports.create = (req, res) => {
  const data = readEvent(req.body);
  if (!data) return res.status(400).json({ error: "請檢查行程欄位、標題、日期及時間" });
  const event = { ...data, id: randomUUID(), groupId: req.params.groupId };
  events.set(event.id, event);
  res.status(201).json(event);
};

exports.update = (req, res) => {
  const previous = events.get(req.params.id);
  if (!previous) return res.status(404).json({ error: "找不到行程" });
  const event = readEvent(req.body, previous);
  if (!event) return res.status(400).json({ error: "請檢查行程欄位、標題、日期及時間" });
  events.set(event.id, event);
  res.json(event);
};

exports.remove = (req, res) => {
  if (!events.delete(req.params.id)) return res.status(404).json({ error: "找不到行程" });
  res.status(204).end();
};
