//const { events } = require("../backend/models/Group");

const ACTIVE_GROUP_KEY = "treesync_active_group";
const USER_NAME_KEY = "treesync_user_name";

const DEFAULT_MEMBERS = [
  { name: "小明", color: "#10a37f" },
  { name: "小華", color: "#2563eb" },
  { name: "阿哲", color: "#d97706" },
  { name: "怡君", color: "#db2777" }
];

function formatDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

let currentGroup = localStorage.getItem(ACTIVE_GROUP_KEY) || "TEAM-2026";
let currentUser = localStorage.getItem(USER_NAME_KEY) || "小明";
let viewDate = new Date();
let currentView = "month"; // "month" | "list"
let editingEventId = null;

async function loadGroupData(code) {
  try {
    //抓後端的群組
    const response = await fetch(
      `/api/groups/${encodeURIComponent(code)}`
    );
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "查詢群組失敗");
    }

    //抓該群組的行程
    const eventResponse = await fetch(
      `/api/groups/${encodeURIComponent(code)}/events`
    );
    const eventData = await eventResponse.json();

    if (!eventResponse.ok) {
      throw new Error(eventData.message || "查詢行程失敗");
    }

    return {
      groupCode: data.group.groupCode,
      members: data.group.members,
      events: eventData.events.map((ev) => ({
        ...ev,
        id: ev._id,
        attendees: Array.isArray(ev.attendees)
          ? ev.attendees.join(", ")
          : ev.attendees
      }))
    };

  } catch (error) {
    console.error("Load group failed:", error);
    throw error;
  }
}

let groupData = {
  groupCode: currentGroup,
  members: [],
  events: []
};

// DOM 元素
const currentMonthLabel = document.getElementById("currentMonthLabel");
const calendarGrid = document.getElementById("calendarGrid");
const listView = document.getElementById("listView");
const calendarView = document.getElementById("calendarView");
const groupCodeDisplay = document.getElementById("groupCodeDisplay");
const joinGroupInput = document.getElementById("joinGroupInput");
const currentUserInput = document.getElementById("currentUserInput");
const memberList = document.getElementById("memberList");

const modalBackdrop = document.getElementById("eventModalBackdrop");
const modalTitle = document.getElementById("modalTitle");
const eventForm = document.getElementById("eventForm");
const deleteEventBtn = document.getElementById("deleteEventBtn");
const toastEl = document.getElementById("toast");

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.remove("show"), 2200);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderSidebar() {
  groupCodeDisplay.textContent = groupData.groupCode;
  currentUserInput.value = currentUser;

  memberList.innerHTML = "";
  groupData.members.forEach((m) => {
    const div = document.createElement("div");
    div.className = "member-item";
    div.innerHTML = `
      <span class="member-label">
        <span class="member-dot" style="background:${m.color}"></span>
        <span>${escapeHtml(m.name)}</span>
      </span>
    `;
    memberList.appendChild(div);
  });
}

function renderCalendar() {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  currentMonthLabel.textContent = `${year} 年 ${month + 1} 月`;

  const firstDay = new Date(year, month, 1);
  // 轉為週一為 0 .. 週日為 6
  const startWeekday = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startWeekday);

  const todayStr = formatDateStr(new Date());
  calendarGrid.innerHTML = "";

  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStart);
    cellDate.setDate(gridStart.getDate() + i);
    const dateStr = formatDateStr(cellDate);
    const isCurrentMonth = cellDate.getMonth() === month;
    const isToday = dateStr === todayStr;

    const cell = document.createElement("div");
    cell.className =
      "day-cell" +
      (isCurrentMonth ? "" : " other-month") +
      (isToday ? " today" : "");

    const header = document.createElement("div");
    header.className = "day-header";
    header.innerHTML = `
      <span class="day-num">${cellDate.getDate()}</span>
      <button type="button" class="quick-add-btn" title="在此日新增行程">＋</button>
    `;
    header.querySelector(".quick-add-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openModal(null, dateStr);
    });
    cell.appendChild(header);

    const dayEvents = groupData.events
      .filter((ev) => ev.date === dateStr)
      .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));

    dayEvents.forEach((ev) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "event-pill";
      pill.style.background = ev.color || "#10a37f";
      const hasMinutes = Boolean(ev.minutes && ev.minutes.trim());
      pill.innerHTML = `
        <span class="title-text">${ev.startTime ? ev.startTime + " " : ""}${escapeHtml(ev.title)}</span>
        ${hasMinutes ? `<span class="note-tag">紀錄</span>` : ""}
      `;
      pill.addEventListener("click", (e) => {
        e.stopPropagation();
        openModal(ev.id);
      });
      cell.appendChild(pill);
    });

    calendarGrid.appendChild(cell);
  }
}

function renderListView() {
  const sorted = [...groupData.events].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.startTime || "").localeCompare(b.startTime || "");
  });

  if (sorted.length === 0) {
    listView.innerHTML = `<p class="empty-list-msg">目前尚無行程，點擊右上角「＋ 新增行程」建立第一筆吧！</p>`;
    return;
  }

  listView.innerHTML = "";
  sorted.forEach((ev) => {
    const hasMinutes = Boolean(ev.minutes && ev.minutes.trim());
    const card = document.createElement("div");
    card.className = "event-card";
    card.style.borderLeftColor = ev.color || "#10a37f";
    card.innerHTML = `
      <div>
        <div class="event-card-title">
          ${escapeHtml(ev.title)}
          ${hasMinutes ? `<span class="badge-meeting">📝 有會議紀錄</span>` : ""}
        </div>
        <div class="event-card-meta">
          📅 ${ev.date} 🕒 ${ev.startTime || "--:--"} - ${ev.endTime || "--:--"}
          ${ev.location ? ` 📍 ${escapeHtml(ev.location)}` : ""}
        </div>
        ${ev.attendees ? `<div class="event-card-meta">👥 參與者：${escapeHtml(ev.attendees)}</div>` : ""}
      </div>
      <div>
        <button type="button" class="btn btn-ghost edit-btn">查看 / 會議紀錄</button>
      </div>
    `;
    card.querySelector(".edit-btn").addEventListener("click", () => openModal(ev.id));
    listView.appendChild(card);
  });
}

function renderAll() {
  renderSidebar();
  renderCalendar();
  renderListView();
}

function openModal(eventId = null, defaultDate = null) {
  editingEventId = eventId;
  if (eventId) {
    const ev = groupData.events.find((item) => item.id === eventId);
    if (!ev) return;
    modalTitle.textContent = "編輯行程與會議紀錄";
    document.getElementById("eventTitle").value = ev.title || "";
    document.getElementById("eventDate").value = ev.date || formatDateStr(new Date());
    document.getElementById("eventStartTime").value = ev.startTime || "14:00";
    document.getElementById("eventEndTime").value = ev.endTime || "15:00";
    document.getElementById("eventLocation").value = ev.location || "";
    document.getElementById("eventAttendees").value = ev.attendees || currentUser;
    document.getElementById("eventColor").value = ev.color || "#10a37f";
    document.getElementById("eventDesc").value = ev.description || "";
    document.getElementById("meetingMinutes").value = ev.minutes || "";
    deleteEventBtn.style.display = "inline-flex";
  } else {
    modalTitle.textContent = "新增行程";
    eventForm.reset();
    document.getElementById("eventDate").value = defaultDate || formatDateStr(new Date());
    document.getElementById("eventAttendees").value = currentUser;
    document.getElementById("eventColor").value = "#10a37f";
    deleteEventBtn.style.display = "none";
  }
  modalBackdrop.classList.add("open");
}

function closeModal() {
  modalBackdrop.classList.remove("open");
  editingEventId = null;
}

function buildMinutesText() {
  const title = document.getElementById("eventTitle").value.trim() || "未命名會議";
  const date = document.getElementById("eventDate").value || "";
  const start = document.getElementById("eventStartTime").value || "";
  const end = document.getElementById("eventEndTime").value || "";
  const location = document.getElementById("eventLocation").value.trim() || "未指定";
  const attendees = document.getElementById("eventAttendees").value.trim() || "未填寫";
  const desc = document.getElementById("eventDesc").value.trim() || "無";
  const minutes = document.getElementById("meetingMinutes").value.trim() || "（尚無文字紀錄）";

  return [
    "========================================",
    `會議 / 行程標題：${title}`,
    `群組代碼：${groupData.groupCode}`,
    `日期時間：${date} ${start}${end ? " - " + end : ""}`,
    `地點 / 連結：${location}`,
    `參與人員：${attendees}`,
    `記錄者：${currentUser}`,
    "========================================",
    "",
    "【行程說明】",
    desc,
    "",
    "【會議紀錄內容】",
    minutes,
    ""
  ].join("\n");
}

// 事件綁定
document.getElementById("prevMonthBtn").addEventListener("click", () => {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
  renderCalendar();
});

document.getElementById("nextMonthBtn").addEventListener("click", () => {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
  renderCalendar();
});

document.getElementById("todayBtn").addEventListener("click", () => {
  viewDate = new Date();
  renderCalendar();
});

document.getElementById("monthViewBtn").addEventListener("click", () => {
  currentView = "month";
  document.getElementById("monthViewBtn").classList.add("active");
  document.getElementById("listViewBtn").classList.remove("active");
  calendarView.classList.remove("hidden");
  listView.classList.remove("active");
});

document.getElementById("listViewBtn").addEventListener("click", () => {
  currentView = "list";
  document.getElementById("listViewBtn").classList.add("active");
  document.getElementById("monthViewBtn").classList.remove("active");
  calendarView.classList.add("hidden");
  listView.classList.add("active");
  renderListView();
});

document.getElementById("openNewEventBtn").addEventListener("click", () => openModal());
document.getElementById("closeModalBtn").addEventListener("click", closeModal);
document.getElementById("cancelEventBtn").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

eventForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const DEV_USER_ID = "6b26b2679c872a3b41c897ac";
  const isEditing = Boolean(editingEventId);

  const payload = {
    title: document.getElementById("eventTitle").value.trim(),
    date: document.getElementById("eventDate").value,
    startTime: document.getElementById("eventStartTime").value,
    endTime: document.getElementById("eventEndTime").value,
    location: document.getElementById("eventLocation").value.trim(),
    attendees: document.getElementById("eventAttendees").value
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name !== ""),
    color: document.getElementById("eventColor").value,
    description: document.getElementById("eventDesc").value.trim(),
    minutes: document.getElementById("meetingMinutes").value,
    groupCodes: [currentGroup],
    createdBy: DEV_USER_ID
  };

  try {
    let response;

    if (editingEventId) {
      // 修改既有行程
      response = await fetch(`/api/events/${editingEventId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
    } else {
      // 新增行程
      response = await fetch("/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "儲存行程失敗");
    }

    // 從後端重新取得最新資料
    groupData = await loadGroupData(currentGroup);

    renderAll();
    closeModal();

    showToast(isEditing ? "行程修改成功" : "行程新增成功");

  } catch (error) {
    console.error("Save event failed:", error);
    showToast(error.message || "儲存行程失敗");
  }
});

deleteEventBtn.addEventListener("click", async () => {
  if (!editingEventId) return;

  try {
    const response = await fetch(`/api/events/${editingEventId}`, {
      method: "DELETE"
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "刪除行程失敗");
    }

    // 重新取得後端最新資料
    groupData = await loadGroupData(currentGroup);

    renderAll();
    closeModal();

    showToast("行程刪除成功");

  } catch (error) {
    console.error("Delete event failed:", error);
    showToast(error.message || "刪除行程失敗");
  }
});

document.getElementById("insertTemplateBtn").addEventListener("click", () => {
  const ta = document.getElementById("meetingMinutes");
  const tpl = [
    "【會議議程】",
    "1. ",
    "2. ",
    "",
    "【討論與決議】",
    "- ",
    "",
    "【行動項目 / 待辦事項】",
    "- [ ] （負責人）："
  ].join("\n");
  ta.value = ta.value.trim() ? ta.value + "\n\n" + tpl : tpl;
});

document.getElementById("copyMinutesBtn").addEventListener("click", async () => {
  const text = buildMinutesText();
  try {
    await navigator.clipboard.writeText(text);
    showToast("已複製完整會議文字紀錄");
  } catch {
    showToast("複製失敗，請手動選取文字複製");
  }
});

document.getElementById("downloadTxtBtn").addEventListener("click", () => {
  const title = (document.getElementById("eventTitle").value.trim() || "會議紀錄").replace(/[\\/:*?"<>|]/g, "_");
  const date = document.getElementById("eventDate").value || formatDateStr(new Date());
  const content = buildMinutesText();
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${date}_${title}_會議紀錄.txt`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("已下載 .txt 會議紀錄檔");
});

// 群組與成員操作
document.getElementById("copyCodeBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(groupData.groupCode);
    showToast(`已複製群組代碼 ${groupData.groupCode}`);
  } catch {
    showToast("請手動複製群組代碼");
  }
});

document.getElementById("joinGroupBtn").addEventListener("click", async () => {
  const code = joinGroupInput.value.trim().toUpperCase();

  if (!code) return;

  try {
    const data = await loadGroupData(code);

    currentGroup = code;
    groupData = data;

    localStorage.setItem(ACTIVE_GROUP_KEY, currentGroup);

    joinGroupInput.value = "";

    renderAll();
    showToast(`已切換至群組 ${currentGroup}`);

  } catch (error) {
    showToast(error.message);
  }
});

document.getElementById("newGroupBtn").addEventListener("click", async () => {
  const DEV_USER_ID = "6b26b2679c872a3b41c897ac";

  const randomCode =
    "GRP-" + Math.random().toString(36).substring(2, 6).toUpperCase();
  //for test
  // console.log("DEV_USER_ID:", DEV_USER_ID);
  // console.log("Request body:", {
  //   groupCode: randomCode,
  //   ownerID: DEV_USER_ID
  // });
  try {
    const response = await fetch("/api/groups", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        groupCode: randomCode,
        ownerID: DEV_USER_ID
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "建立群組失敗");
    }

    const newGroupData = await loadGroupData(randomCode);

    currentGroup = randomCode;
    groupData = newGroupData;

    localStorage.setItem(ACTIVE_GROUP_KEY, currentGroup);

    renderAll();
    showToast(`已建立新群組 ${currentGroup}`);

  } catch (error) {
    console.error("Create group failed:", error);
    showToast(error.message || "建立群組失敗");
  }
});

currentUserInput.addEventListener("change", () => {
  const name = currentUserInput.value.trim() || "匿名成員";

  currentUser = name;
  localStorage.setItem(USER_NAME_KEY, currentUser);

  renderSidebar();
});

// JSON 匯出與匯入
document.getElementById("exportJsonBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(groupData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${groupData.groupCode}_行程備份.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("已匯出群組 JSON 備份");
});

document.getElementById("importJsonInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!Array.isArray(parsed.events)) throw new Error("格式不符");
      parsed.groupCode = parsed.groupCode || currentGroup;
      parsed.members = Array.isArray(parsed.members) ? parsed.members : DEFAULT_MEMBERS;
      groupData = parsed;
      currentGroup = groupData.groupCode;
      localStorage.setItem(ACTIVE_GROUP_KEY, currentGroup);
      renderAll();
      showToast("已匯入群組資料");
    } catch {
      showToast("JSON 檔案格式不正確");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});


async function initialize() {
  try {
    groupData = await loadGroupData(currentGroup);
    renderAll();
  } catch (error) {
    showToast(error.message);
  }
}

initialize();