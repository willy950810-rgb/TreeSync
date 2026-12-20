let authToken = "";
let currentAuthUser = null;

async function api(path, method = "GET", data = null) {
  const headers = {};
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const options = { method, headers };
  if (data !== undefined && data !== null && method !== "GET") {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(data);
  }

  const res = await fetch(`/api${path}`, options);
  if (res.status === 204) return null;

  const result = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) {
      authToken = "";
      currentAuthUser = null;
    }
    const err = new Error(result?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = result;
    throw err;
  }
  if (result === null) {
    throw new Error("請確認 API 路徑和伺服器版本");
  }
  return result;
}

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

localStorage.removeItem(ACTIVE_GROUP_KEY);
localStorage.removeItem(USER_NAME_KEY);

let currentGroup = "";
let currentUser = "";
let viewDate = new Date();
let currentView = "month";
let editingEventId = null;

let groupData = {
  groupCode: "尚未選擇",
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
const joinGroupBtn = document.getElementById("joinGroupBtn");
const joinGroupApiBtn = document.getElementById("joinGroupApiBtn");
const currentUserInput = document.getElementById("currentUserInput");
const memberList = document.getElementById("memberList");

const modalBackdrop = document.getElementById("eventModalBackdrop");
const modalTitle = document.getElementById("modalTitle");
const eventForm = document.getElementById("eventForm");
const deleteEventBtn = document.getElementById("deleteEventBtn");
const toastEl = document.getElementById("toast");

// Auth DOM 元素與狀態
const authForm = document.getElementById("authForm");
const authNameInput = document.getElementById("authNameInput");
const authEmailInput = document.getElementById("authEmailInput");
const authPasswordInput = document.getElementById("authPasswordInput");
const registerBtn = document.getElementById("registerBtn");
const logoutBtn = document.getElementById("logoutBtn");
const authStatusText = document.getElementById("authStatusText");
const authErrorText = document.getElementById("authErrorText");

function setAuthError(msg = "") {
  if (authErrorText) authErrorText.textContent = msg;
}

function syncUserDisplayName() {
  currentUser = currentAuthUser
    ? (currentAuthUser.name || currentAuthUser.email || "")
    : "";
  localStorage.removeItem(USER_NAME_KEY);
  if (currentUserInput) {
    currentUserInput.value = currentUser;
  }
}

function renderAuthUI() {
  if (!authStatusText || !logoutBtn) return;
  if (currentAuthUser) {
    authStatusText.textContent = `已登入：${currentAuthUser.name || currentAuthUser.email}`;
    logoutBtn.style.display = "inline-flex";
  } else {
    authStatusText.textContent = "尚未登入";
    logoutBtn.style.display = "none";
  }
}

function resetGroupState() {
  currentGroup = "";
  localStorage.removeItem(ACTIVE_GROUP_KEY);
  localStorage.removeItem(USER_NAME_KEY);
  groupData = {
    groupCode: "尚未選擇",
    members: [],
    events: []
  };
  if (joinGroupInput) joinGroupInput.value = "";
  renderAll();
}

async function fetchCurrentUser() {
  if (!authToken) {
    currentAuthUser = null;
    renderAuthUI();
    syncUserDisplayName();
    renderSidebar();
    return;
  }
  const me = await api("/auth/me");
  currentAuthUser = me?.user || me;
  renderAuthUI();
  syncUserDisplayName();
  renderSidebar();
}

function normalizeEventsResponse(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.events)) return payload.events;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function buildEventPayload() {
  const raw = {
    title: document.getElementById("eventTitle").value.trim(),
    date: document.getElementById("eventDate").value,
    startTime: document.getElementById("eventStartTime").value,
    endTime: document.getElementById("eventEndTime").value,
    location: document.getElementById("eventLocation").value.trim(),
    attendees: document.getElementById("eventAttendees").value.trim(),
    color: document.getElementById("eventColor").value,
    description: document.getElementById("eventDesc").value.trim(),
    minutes: document.getElementById("meetingMinutes").value
  };
  delete raw.id;
  delete raw.groupId;
  return raw;
}

async function loadGroupEvents(groupCode = currentGroup, { throwOnError = false } = {}) {
  const code = encodeURIComponent(groupCode);
  if (!authToken) {
    groupData = {
      groupCode: currentGroup || "尚未選擇",
      members: groupData.members || [],
      events: []
    };
    renderAll();
    if (throwOnError) {
      throw new Error("請先登入後再切換群組");
    }
    return;
  }

  try {
    const res = await api(`/groups/${code}/events`);
    groupData = {
      groupCode,
      members: groupData.members || [],
      events: normalizeEventsResponse(res)
    };
    renderAll();
  } catch (err) {
    if (throwOnError) {
      throw err;
    }
    groupData = {
      groupCode,
      members: groupData.members || [],
      events: []
    };
    renderAll();
    showToast(err?.data?.error || err?.message || "載入行程失敗");
  }
}

async function loadAndActivateGroup(code, groupMeta = null) {
  await loadGroupEvents(code, { throwOnError: true });
  currentGroup = code;
  localStorage.setItem(ACTIVE_GROUP_KEY, currentGroup);

  const members = groupMeta?.group?.members ?? groupMeta?.members;
  if (Array.isArray(members) && members.length > 0) {
    groupData.members = members;
    renderSidebar();
  }

  if (joinGroupInput) joinGroupInput.value = "";
}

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
  groupCodeDisplay.textContent = groupData.groupCode || "尚未選擇";
  if (currentUserInput) {
    currentUserInput.value = currentUser;
  }

  memberList.innerHTML = "";
  groupData.members.forEach((m) => {
    const memberName = typeof m === "string" ? m : (m?.name || m?.email || "成員");
    const memberColor = (typeof m === "object" && m?.color) ? m.color : "#10a37f";
    const div = document.createElement("div");
    div.className = "member-item";
    div.innerHTML = `
      <span class="member-label">
        <span class="member-dot" style="background:${escapeHtml(memberColor)}"></span>
        <span>${escapeHtml(memberName)}</span>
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
  const defaultAttendee = currentUser || "未指定";
  if (eventId) {
    const ev = groupData.events.find((item) => String(item.id) === String(eventId));
    if (!ev) return;
    modalTitle.textContent = "編輯行程與會議紀錄";
    document.getElementById("eventTitle").value = ev.title || "";
    document.getElementById("eventDate").value = ev.date || formatDateStr(new Date());
    document.getElementById("eventStartTime").value = ev.startTime || "14:00";
    document.getElementById("eventEndTime").value = ev.endTime || "15:00";
    document.getElementById("eventLocation").value = ev.location || "";
    document.getElementById("eventAttendees").value = ev.attendees || defaultAttendee;
    document.getElementById("eventColor").value = ev.color || "#10a37f";
    document.getElementById("eventDesc").value = ev.description || "";
    document.getElementById("meetingMinutes").value = ev.minutes || "";
    deleteEventBtn.style.display = "inline-flex";
  } else {
    modalTitle.textContent = "新增行程";
    eventForm.reset();
    document.getElementById("eventDate").value = defaultDate || formatDateStr(new Date());
    document.getElementById("eventAttendees").value = defaultAttendee;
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
    `記錄者：${currentUser || "未登入"}`,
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

// Auth 事件綁定
if (authForm) {
  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAuthError("");
    const email = authEmailInput?.value.trim() || "";
    const password = authPasswordInput?.value || "";

    try {
      const result = await api("/auth/login", "POST", { email, password });
      authToken = result?.token || "";
      resetGroupState();
      await fetchCurrentUser();
      if (currentGroup) {
        await loadGroupEvents(currentGroup);
      }
      if (authPasswordInput) authPasswordInput.value = "";
      showToast("登入成功");
    } catch (err) {
      currentAuthUser = null;
      syncUserDisplayName();
      renderAuthUI();
      setAuthError(err?.data?.error || err?.message || "登入失敗");
    }
  });
}

if (registerBtn) {
  registerBtn.addEventListener("click", async () => {
    setAuthError("");
    const name = authNameInput?.value.trim() || "";
    const email = authEmailInput?.value.trim() || "";
    const password = authPasswordInput?.value || "";

    if (!email || !password) {
      setAuthError("請先填寫 Email 與密碼");
      return;
    }

    try {
      await api("/auth/register", "POST", { name, email, password });
      const loginResult = await api("/auth/login", "POST", { email, password });
      authToken = loginResult?.token || "";
      resetGroupState();
      await fetchCurrentUser();
      if (authPasswordInput) authPasswordInput.value = "";
      showToast("註冊並登入成功");
    } catch (err) {
      currentAuthUser = null;
      syncUserDisplayName();
      renderAuthUI();
      setAuthError(err?.data?.error || err?.message || "註冊失敗");
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    setAuthError("");
    try {
      if (authToken) {
        await api("/auth/logout", "POST");
      }
    } catch (err) {
      setAuthError(err?.data?.error || err?.message || "登出發生錯誤");
    } finally {
      authToken = "";
      currentAuthUser = null;
      syncUserDisplayName();
      resetGroupState();
      renderAuthUI();
      showToast("已登出");
    }
  });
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
  if (!authToken) {
    showToast("請先登入後再操作行程");
    return;
  }

  const payload = buildEventPayload();
  if (!payload.title || !payload.date) {
    showToast("請填寫行程標題與日期");
    return;
  }

  const targetId = editingEventId;
  if (!targetId && !currentGroup) {
    showToast("請先切換或建立共享群組");
    return;
  }

  try {
    if (targetId) {
      await api(`/events/${encodeURIComponent(targetId)}`, "PATCH", payload);
      showToast("已更新行程與會議紀錄");
    } else {
      await api(`/groups/${encodeURIComponent(currentGroup)}/events`, "POST", payload);
      showToast("已新增行程");
    }
    await loadGroupEvents(currentGroup);
    closeModal();
  } catch (err) {
    showToast(err?.data?.error || err?.message || "儲存行程失敗");
  }
});

deleteEventBtn.addEventListener("click", async () => {
  if (!editingEventId) return;
  if (!authToken) {
    showToast("請先登入後再刪除行程");
    return;
  }

  const targetId = editingEventId;

  try {
    await api(`/events/${encodeURIComponent(targetId)}`, "DELETE");
    await loadGroupEvents(currentGroup);
    closeModal();
    showToast("已刪除行程");
  } catch (err) {
    showToast(err?.data?.error || err?.message || "刪除行程失敗");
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

// 按鈕 1：切換群組（只驗證與載入，非成員收到 403 時提示改按「加入」）
if (joinGroupBtn) {
  joinGroupBtn.addEventListener("click", async () => {
    const code = joinGroupInput?.value.trim().toUpperCase() || "";
    if (!code) return;
    if (!authToken) {
      showToast("請先登入後再切換群組");
      return;
    }

    try {
      const groupRes = await api(`/groups/${encodeURIComponent(code)}`);
      await loadAndActivateGroup(code, groupRes);
      showToast(`已切換至群組 ${currentGroup}`);
    } catch (err) {
      if (err?.status === 403) {
        showToast(`你尚未加入群組 ${code}，請改按「加入」`);
        return;
      }
      showToast(err?.data?.error || err?.message || `找不到群組 ${code} 或切換失敗`);
    }
  });
}

// 按鈕 2：加入群組（明確呼叫 POST /api/groups/:groupCode/join）
if (joinGroupApiBtn) {
  joinGroupApiBtn.addEventListener("click", async () => {
    const code = joinGroupInput?.value.trim().toUpperCase() || "";
    if (!code) {
      showToast("請先輸入群組代碼");
      return;
    }
    if (!authToken) {
      showToast("請先登入後再加入群組");
      return;
    }

    try {
      const joinRes = await api(`/groups/${encodeURIComponent(code)}/join`, "POST");
      await loadAndActivateGroup(code, joinRes);
      showToast(`已加入並切換至群組 ${currentGroup}`);
    } catch (err) {
      showToast(err?.data?.error || err?.message || `加入群組 ${code} 失敗`);
    }
  });
}

document.getElementById("newGroupBtn").addEventListener("click", async () => {
  if (!authToken) {
    showToast("請先登入後再建立群組");
    return;
  }

  const randomCode = "GRP-" + Math.random().toString(36).substring(2, 6).toUpperCase();
  const initialMembers = [
    ...(currentAuthUser?.name || currentUser
      ? [{ name: currentAuthUser?.name || currentUser, color: "#10a37f" }]
      : []),
    ...DEFAULT_MEMBERS
  ].filter((member, index, arr) => arr.findIndex((item) => item.name === member.name) === index);

  try {
    const created = await api("/groups", "POST", {
      groupCode: randomCode,
      members: initialMembers
    });
    const nextCode = String(
      created?.groupCode || created?.group?.groupCode || randomCode
    )
      .trim()
      .toUpperCase();

    currentGroup = nextCode;
    localStorage.setItem(ACTIVE_GROUP_KEY, currentGroup);
    groupData = {
      groupCode: nextCode,
      members: Array.isArray(created?.group?.members) && created.group.members.length > 0
        ? created.group.members
        : initialMembers,
      events: []
    };

    await loadGroupEvents(currentGroup, { throwOnError: true });
    showToast(`已建立新群組 ${currentGroup}`);
  } catch (err) {
    showToast(err?.data?.error || err?.message || "建立群組失敗");
  }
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

document.getElementById("importJsonInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!Array.isArray(parsed.events)) throw new Error("格式不符");
      if (!authToken) {
        showToast("請先登入後再匯入行程");
        return;
      }
      const targetGroup = parsed.groupCode || currentGroup;
      if (!targetGroup) {
        showToast("請先切換或建立共享群組");
        return;
      }
      for (const ev of parsed.events) {
        const payload = {
          title: String(ev.title || "").trim(),
          date: ev.date || formatDateStr(new Date()),
          startTime: ev.startTime || "14:00",
          endTime: ev.endTime || "15:00",
          location: String(ev.location || "").trim(),
          attendees: String(ev.attendees || currentUser || "未指定").trim(),
          color: ev.color || "#10a37f",
          description: String(ev.description || "").trim(),
          minutes: String(ev.minutes || "")
        };
        if (payload.title) {
          await api(`/groups/${encodeURIComponent(targetGroup)}/events`, "POST", payload);
        }
      }
      currentGroup = targetGroup;
      localStorage.setItem(ACTIVE_GROUP_KEY, currentGroup);
      await loadGroupEvents(currentGroup);
      showToast("已匯入群組資料");
    } catch {
      showToast("JSON 檔案格式不正確或匯入失敗");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

syncUserDisplayName();
renderAll();
renderAuthUI();