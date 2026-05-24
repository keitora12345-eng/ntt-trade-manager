const STORAGE_KEY = "nttTradeRecords.v1";
const STATUSES = ["未定", "確定", "削除"];
const SIDES = ["買い", "売り"];

const state = {
  records: [],
  editingId: null,
};

const elements = {
  form: document.querySelector("#recordForm"),
  dateInput: document.querySelector("#dateInput"),
  sharesInput: document.querySelector("#sharesInput"),
  priceInput: document.querySelector("#priceInput"),
  amountInput: document.querySelector("#amountInput"),
  recordsBody: document.querySelector("#recordsBody"),
  totalShares: document.querySelector("#totalShares"),
  totalProfitLoss: document.querySelector("#totalProfitLoss"),
  recordCount: document.querySelector("#recordCount"),
  emptyState: document.querySelector("#emptyState"),
};

const yenFormatter = new Intl.NumberFormat("ja-JP", {
  style: "currency",
  currency: "JPY",
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat("ja-JP");

function init() {
  elements.dateInput.value = getToday();
  state.records = loadRecords();
  elements.form.addEventListener("submit", handleAddRecord);
  elements.recordsBody.addEventListener("click", handleTableClick);
  registerServiceWorker();
  render();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Local IP over plain HTTP cannot install offline support on iOS.
    });
  });
}

function getToday() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function loadRecords() {
  try {
    const rawRecords = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(rawRecords) ? rawRecords : [];
  } catch {
    return [];
  }
}

function saveRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
}

function handleAddRecord(event) {
  event.preventDefault();
  const formData = new FormData(elements.form);
  const record = {
    id: crypto.randomUUID(),
    date: formData.get("date"),
    side: formData.get("side"),
    shares: toNumber(formData.get("shares")),
    price: toNumber(formData.get("price")),
    confirmedAmount: toNumber(formData.get("confirmedAmount")),
    status: formData.get("status"),
    memo: String(formData.get("memo") || "").trim(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.records.unshift(record);
  saveRecords();
  elements.form.reset();
  elements.dateInput.value = getToday();
  render();
}

function handleTableClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { action, id, status } = button.dataset;

  if (action === "edit") {
    state.editingId = id;
    render();
    return;
  }

  if (action === "cancel") {
    state.editingId = null;
    render();
    return;
  }

  if (action === "save") {
    updateRecordFromRow(id);
    return;
  }

  if (action === "status") {
    updateRecord(id, { status });
  }
}

function updateRecordFromRow(id) {
  const row = elements.recordsBody.querySelector(`tr[data-id="${id}"]`);
  if (!row) return;

  const nextRecord = {
    date: row.querySelector('[data-field="date"]').value,
    side: row.querySelector('[data-field="side"]').value,
    shares: toNumber(row.querySelector('[data-field="shares"]').value),
    price: toNumber(row.querySelector('[data-field="price"]').value),
    confirmedAmount: toNumber(row.querySelector('[data-field="confirmedAmount"]').value),
    status: row.querySelector('[data-field="status"]').value,
    memo: row.querySelector('[data-field="memo"]').value.trim(),
  };

  state.editingId = null;
  updateRecord(id, nextRecord);
}

function updateRecord(id, updates) {
  state.records = state.records.map((record) => {
    if (record.id !== id) return record;
    return {
      ...record,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
  });
  saveRecords();
  render();
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function render() {
  renderSummary();
  renderTable();
}

function renderSummary() {
  const activeRecords = state.records.filter((record) => record.status !== "削除");
  const totalShares = activeRecords.reduce((sum, record) => {
    const direction = record.side === "買い" ? 1 : -1;
    return sum + record.shares * direction;
  }, 0);
  const totalProfitLoss = activeRecords.reduce((sum, record) => sum + record.confirmedAmount, 0);

  elements.totalShares.textContent = `${numberFormatter.format(totalShares)}株`;
  elements.totalProfitLoss.textContent = yenFormatter.format(totalProfitLoss);
  elements.totalProfitLoss.classList.toggle("positive", totalProfitLoss > 0);
  elements.totalProfitLoss.classList.toggle("negative", totalProfitLoss < 0);
  elements.recordCount.textContent = `${state.records.length}件`;
}

function renderTable() {
  elements.recordsBody.replaceChildren();
  elements.emptyState.classList.toggle("is-visible", state.records.length === 0);

  state.records.forEach((record) => {
    const row = state.editingId === record.id ? createEditRow(record) : createDisplayRow(record);
    elements.recordsBody.appendChild(row);
  });
}

function createDisplayRow(record) {
  const row = document.createElement("tr");
  row.dataset.id = record.id;
  row.className = record.status === "削除" ? "deleted-row" : "";

  appendCell(row, "日付", formatDate(record.date));
  appendBadgeCell(row, "売買", record.side, record.side === "買い" ? "side-badge side-buy" : "side-badge side-sell");
  appendCell(row, "株数", `${numberFormatter.format(record.shares)}株`, "numeric");
  appendCell(row, "価格", yenFormatter.format(record.price), "numeric");
  appendCell(row, "確定金額", yenFormatter.format(record.confirmedAmount), `numeric ${record.confirmedAmount > 0 ? "positive" : record.confirmedAmount < 0 ? "negative" : ""}`);
  appendBadgeCell(row, "状況", record.status, `status-badge ${getStatusClass(record.status)}`);
  appendCell(row, "メモ", record.memo || "-");

  const actionCell = document.createElement("td");
  actionCell.dataset.label = "操作";
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(
    makeButton("編集", "text-button", { action: "edit", id: record.id }),
    ...STATUSES.map((status) => makeButton(status, "secondary-button", { action: "status", id: record.id, status })),
  );
  actionCell.appendChild(actions);
  row.appendChild(actionCell);

  return row;
}

function createEditRow(record) {
  const row = document.createElement("tr");
  row.dataset.id = record.id;

  appendInputCell(row, "日付", "date", record.date, "date");
  appendSelectCell(row, "売買", "side", record.side, SIDES);
  appendInputCell(row, "株数", "shares", record.shares, "number");
  appendInputCell(row, "価格", "price", record.price, "number", "0.1");
  appendInputCell(row, "確定金額", "confirmedAmount", record.confirmedAmount, "number");
  appendSelectCell(row, "状況", "status", record.status, STATUSES);
  appendInputCell(row, "メモ", "memo", record.memo, "text", null, "edit-memo");

  const actionCell = document.createElement("td");
  actionCell.dataset.label = "操作";
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(
    makeButton("保存", "primary-button", { action: "save", id: record.id }),
    makeButton("キャンセル", "secondary-button", { action: "cancel", id: record.id }),
  );
  actionCell.appendChild(actions);
  row.appendChild(actionCell);

  return row;
}

function appendCell(row, label, text, className = "") {
  const cell = document.createElement("td");
  cell.dataset.label = label;
  cell.className = className;
  cell.textContent = text;
  row.appendChild(cell);
}

function appendBadgeCell(row, label, text, className) {
  const cell = document.createElement("td");
  cell.dataset.label = label;
  const badge = document.createElement("span");
  badge.className = className;
  badge.textContent = text;
  cell.appendChild(badge);
  row.appendChild(cell);
}

function appendInputCell(row, label, field, value, type, step = null, extraClass = "") {
  const cell = document.createElement("td");
  cell.dataset.label = label;
  const input = document.createElement("input");
  input.className = `edit-input ${extraClass}`.trim();
  input.dataset.field = field;
  input.type = type;
  input.value = value ?? "";
  if (type === "number") {
    input.inputMode = "decimal";
    input.step = step || "1";
  }
  cell.appendChild(input);
  row.appendChild(cell);
}

function appendSelectCell(row, label, field, value, options) {
  const cell = document.createElement("td");
  cell.dataset.label = label;
  const select = document.createElement("select");
  select.className = "edit-select";
  select.dataset.field = field;

  options.forEach((optionValue) => {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = optionValue;
    option.selected = optionValue === value;
    select.appendChild(option);
  });

  cell.appendChild(select);
  row.appendChild(cell);
}

function makeButton(text, className, dataset) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  Object.entries(dataset).forEach(([key, value]) => {
    button.dataset[key] = value;
  });
  return button;
}

function getStatusClass(status) {
  if (status === "確定") return "status-confirmed";
  if (status === "削除") return "status-deleted";
  return "status-pending";
}

function formatDate(value) {
  if (!value) return "-";
  const [year, month, day] = value.split("-");
  return `${year}/${month}/${day}`;
}

init();
