let nowRoomId = null;
let nowRoom = null;

const page = {
  home: document.getElementById("homeScreen"),
  room: document.getElementById("roomScreen"),
  add: document.getElementById("addScreen"),
  list: document.getElementById("listScreen"),
  result: document.getElementById("resultScreen")
};

function move(name) {
  Object.values(page).forEach(item => item.classList.remove("active"));
  page[name].classList.add("active");
}

async function send(url, option = {}) {
  const res = await fetch(url, option);
  const data = await res.json();

  if (!res.ok || data.success === false) {
    throw new Error(data.message || "오류가 발생했습니다.");
  }

  return data;
}

async function roomList() {
  const data = await send("/api/rooms");
  drawRooms(data.rooms);
}

async function makeRoom() {
  const input = document.getElementById("roomTitle");
  const msg = document.getElementById("homeMessage");
  const title = input.value.trim();

  msg.textContent = "";
  msg.className = "form-message";

  try {
    const data = await send("/api/rooms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ title })
    });

    input.value = "";
    setRoom(data.room);
    await roomList();
    toast("방이 만들어졌습니다.");
  } catch (err) {
    msg.textContent = err.message;
    msg.className = "form-message error";
  }
}

async function openRoom(id) {
  try {
    const data = await send(`/api/rooms/${id}`);
    setRoom(data.room);
  } catch (err) {
    toast(err.message);
    move("home");
  }
}

function setRoom(room) {
  nowRoomId = room.id;
  nowRoom = room;
  drawRoom();
  move("room");
}

function drawRoom() {
  if (!nowRoom) {
    move("home");
    return;
  }

  document.getElementById("roomTitleText").textContent = nowRoom.title;
  document.getElementById("createdAtText").textContent = "생성 시간: " + nowRoom.created_at;
  document.getElementById("peopleCount").textContent = nowRoom.people_count;
  document.getElementById("timeCount").textContent = nowRoom.time_count;
  document.getElementById("addDescription").textContent = `${nowRoom.title}에 가능한 날짜와 시간을 입력하세요.`;
}

async function reloadRoom() {
  if (!nowRoomId) return;

  const data = await send(`/api/rooms/${nowRoomId}`);
  nowRoom = data.room;
  drawRoom();
}

async function savePerson() {
  if (!nowRoomId) {
    move("home");
    return;
  }

  const nameInput = document.getElementById("nameInput");
  const timeInput = document.getElementById("timeInput");
  const msg = document.getElementById("formMessage");

  const name = nameInput.value.trim();
  const timeText = timeInput.value.trim();

  msg.textContent = "";
  msg.className = "form-message";

  try {
    const data = await send(`/api/rooms/${nowRoomId}/people`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: name,
        time_text: timeText
      })
    });

    nowRoom = data.room;

    nameInput.value = "";
    timeInput.value = "";

    msg.textContent = "저장되었습니다.";
    msg.className = "form-message success";

    drawRoom();
    await roomList();
    toast("저장되었습니다.");

    setTimeout(() => move("room"), 500);
  } catch (err) {
    msg.textContent = err.message;
    msg.className = "form-message error";
  }
}

async function drawPeople() {
  await reloadRoom();

  const box = document.getElementById("peopleList");
  const people = nowRoom.people || {};
  const names = Object.keys(people);

  if (names.length === 0) {
    box.innerHTML = `
      <article class="card empty-card">
        <h2>아직 등록된 사람이 없습니다.</h2>
        <p class="muted">일정을 먼저 등록해 주세요.</p>
      </article>
    `;
    move("list");
    return;
  }

  box.innerHTML = names.map(name => {
    const person = people[name];
    const chips = person.times.map(item => `<span>${safe(item)}</span>`).join("");

    return `
      <article class="card participant-card">
        <div class="participant-head">
          <h2>${safe(name)}</h2>
          <button class="delete-btn" data-name="${safe(name)}">삭제</button>
        </div>
        <div class="chips">${chips}</div>
        <p class="updated">수정 시간: ${safe(person.updated_at)}</p>
      </article>
    `;
  }).join("");

  document.querySelectorAll(".delete-btn").forEach(btn => {
    btn.addEventListener("click", () => removePerson(btn.dataset.name));
  });

  move("list");
}

async function removePerson(name) {
  if (!confirm(`${name}님의 일정을 삭제할까요?`)) return;

  try {
    const data = await send(`/api/rooms/${nowRoomId}/people/${encodeURIComponent(name)}`, {
      method: "DELETE"
    });

    nowRoom = data.room;
    drawRoom();
    await drawPeople();
    await roomList();
    toast("삭제되었습니다.");
  } catch (err) {
    toast(err.message);
  }
}

async function drawResult() {
  if (!nowRoomId) {
    move("home");
    return;
  }

  const box = document.getElementById("resultBox");

  try {
    const data = await send(`/api/rooms/${nowRoomId}/result`);
    const result = data.result;

    if (!result.ok) {
      box.innerHTML = `<div class="result-message error-box">${safe(result.msg)}</div>`;
      move("result");
      return;
    }

    if (result.kind === "same") {
      const cards = result.items.map(item => `
        <article class="result-item">
          <span>가능 시간</span>
          <h2>${safe(item.text)}</h2>
        </article>
      `).join("");

      box.innerHTML = `
        <div class="result-message success-box">${safe(result.msg)}</div>
        <div class="common-days">
          <strong>모두 가능한 시간</strong>
          <p>${safe(result.same_times.join(", "))}</p>
        </div>
        <div class="result-list">${cards}</div>
      `;

      move("result");
      return;
    }

    const cards = result.items.map(item => `
      <article class="result-item">
        <span>추천 날짜</span>
        <h2>${safe(item.day)}</h2>
        <p>입력된 시간: <strong>${safe(item.hours.join(", "))}시</strong></p>
        <p>평균 시간: <strong>${item.avg}시</strong></p>
        <p>추천 시간: <strong>${safe(item.text)}</strong></p>
      </article>
    `).join("");

    box.innerHTML = `
      <div class="result-message success-box">${safe(result.msg)}</div>
      <div class="common-days">
        <strong>겹치는 날짜</strong>
        <p>${safe(result.same_days.join(", "))}</p>
      </div>
      <div class="result-list">${cards}</div>
    `;

    move("result");
  } catch (err) {
    toast(err.message);
  }
}

function drawRooms(rooms) {
  const box = document.getElementById("recentRooms");

  if (!rooms || rooms.length === 0) {
    box.innerHTML = "";
    return;
  }

  box.innerHTML = `
    <h2>최근 방</h2>
    ${rooms.map(room => `
      <button class="recent-room" data-id="${safe(room.id)}">
        <strong>${safe(room.title)}</strong>
        <span>${safe(room.created_at)} · 참여 ${room.people_count}명</span>
      </button>
    `).join("")}
  `;

  document.querySelectorAll(".recent-room").forEach(btn => {
    btn.addEventListener("click", () => openRoom(btn.dataset.id));
  });
}

async function resetAll() {
  if (!confirm("저장된 방과 일정을 모두 삭제할까요?")) return;

  try {
    await send("/api/reset", { method: "POST" });

    nowRoomId = null;
    nowRoom = null;

    await roomList();
    move("home");
    toast("초기화되었습니다.");
  } catch (err) {
    toast(err.message);
  }
}

async function goHome() {
  await roomList();
  move("home");
}

function toast(text) {
  const box = document.getElementById("toast");

  box.textContent = text;
  box.classList.add("show");

  setTimeout(() => {
    box.classList.remove("show");
  }, 1700);
}

function safe(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

document.getElementById("createRoomBtn").addEventListener("click", makeRoom);
document.getElementById("goAddBtn").addEventListener("click", () => move("add"));
document.getElementById("goListBtn").addEventListener("click", drawPeople);
document.getElementById("goResultBtn").addEventListener("click", drawResult);
document.getElementById("saveBtn").addEventListener("click", savePerson);
document.getElementById("backFromAdd").addEventListener("click", () => move("room"));
document.getElementById("backFromList").addEventListener("click", () => move("room"));
document.getElementById("backFromResult").addEventListener("click", () => move("room"));
document.getElementById("homeBtn").addEventListener("click", goHome);
document.getElementById("logoBtn").addEventListener("click", goHome);
document.getElementById("resetBtn").addEventListener("click", resetAll);

document.getElementById("roomTitle").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    makeRoom();
  }
});

roomList()
  .then(() => {
    document.getElementById("statusText").textContent = "준비 완료";
  })
  .catch(() => {
    document.getElementById("statusText").textContent = "실행 확인 필요";
    document.getElementById("statusText").style.color = "#dc2626";
    toast("app.py로 실행해 주세요.");
  });
