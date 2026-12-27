import "./nav.js";
import { getRecordsPage } from "./api.js";

const historyList = document.querySelector("#history-list");
const statusMessage = document.querySelector("#status-message");
const reloadButton = document.querySelector("#reload-button");

let allRecords = [];
let searchTerm = "";
const PAGE_DAYS = 3; // 最初に表示する日数と、「もっと読み込む」で追加する日数
let hasMore = false;
let nextBefore = "";
let loadingMore = false;

// 食材名の検索欄を履歴リストの上に作る(history.html は変更不要)
const searchField = document.createElement("label");
searchField.className = "field-group";
searchField.innerHTML = `
  <span class="field-label">食材で検索</span>
  <input id="history-search" type="search" placeholder="例: にんじん" autocomplete="off" />
`;
historyList.before(searchField);
const searchInput = searchField.querySelector("input");

// 表示する栄養素の切り替えボタン(エネルギー以外も確認できる)
const METRICS = [
  { key: "energy", label: "カロリー", unit: "kcal", digits: 0 },
  { key: "protein", label: "たんぱく質", unit: "g", digits: 1 },
  { key: "iron", label: "鉄", unit: "mg", digits: 2 },
  { key: "zinc", label: "亜鉛", unit: "mg", digits: 2 },
  { key: "calcium", label: "カルシウム", unit: "mg", digits: 0 },
  { key: "vitaminD", label: "ビタミンD", unit: "μg", digits: 2 },
  { key: "vitaminC", label: "ビタミンC", unit: "mg", digits: 1 },
];
let currentMetric = METRICS[0];

const metricBar = document.createElement("div");
metricBar.className = "metric-toggle";
metricBar.setAttribute("role", "group");
metricBar.setAttribute("aria-label", "表示する栄養素");
METRICS.forEach((metric) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ratio-chip metric-button";
  button.textContent = metric.label;
  button.setAttribute("aria-pressed", String(metric === currentMetric));
  button.addEventListener("click", () => {
    currentMetric = metric;
    metricBar.querySelectorAll(".metric-button").forEach((other) => {
      other.setAttribute("aria-pressed", String(other === button));
    });
    applyFilter();
  });
  metricBar.append(button);
});
searchField.after(metricBar);

function metricValue(record) {
  const value = record.nutrients
    ? record.nutrients[currentMetric.key]
    : undefined;
  if (typeof value === "number") {
    return value;
  }
  // 古いGASなど nutrients がない場合は、カロリーだけ energy を使う
  return currentMetric.key === "energy" && typeof record.energy === "number"
    ? record.energy
    : null;
}

function formatMetric(value) {
  const factor = 10 ** currentMetric.digits;
  return `${Math.round(value * factor) / factor}${currentMetric.unit}`;
}

const MEAL_TYPE_EMOJIS = {
  朝ごはん: "🌅",
  昼ごはん: "☀️",
  おやつ: "🍪",
  夜ごはん: "🌙",
};

const REACTION_EMOJIS = {
  美味しい: "😋",
  普通: "😐",
  いまいち: "😖",
};

function showMessage(message, type = "info") {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;
}

function formatDateHeading(date) {
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

function formatTime(date) {
  return new Intl.DateTimeFormat("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

// スプレッドシートが "20%" のような文字列を自動で 0.2 のような数値に
// 変換してしまうことがあるため、表示直前に %表記へ正規化する。
function formatPercentage(value) {
  if (value === undefined || value === null || value === "") {
    return "";
  }
  const strValue = String(value).trim();
  if (strValue.endsWith("%")) {
    return strValue;
  }
  const numValue = Number(strValue);
  if (Number.isNaN(numValue)) {
    return strValue;
  }
  const percentValue = Math.abs(numValue) <= 1 ? numValue * 100 : numValue;
  return `${Math.round(percentValue)}%`;
}

// 日時の文字列を安全に Date に変換する。
// "2026-11-20T11:21" / "2026-11-20 11:21" / "2026/11/20 11:21" のようにタイムゾーン指定がない形式は、
// ブラウザ差で解釈がぶれないよう、端末のローカル時刻として自分で組み立てる。
// 解釈できない場合は null(以前は「今日」にしていたため、全部が同じ日付にまとまってしまっていた)。
function parseRecordDate(value) {
  const text = String(value ?? "").trim();
  if (!text) {
    return null;
  }
  const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  const match = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/,
  );
  if (match && !hasTimeZone) {
    const [, year, month, day, hour = "0", minute = "0"] = match;
    return new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
    );
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function localDateKey(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function normalizeRecord(record) {
  return {
    ...record,
    parsedDate: parseRecordDate(record.date),
  };
}

// 端末のローカル日付ごとにまとめる(日付が読めない記録は "unknown" にまとめる)
function groupRecordsByDate(records) {
  return records.reduce((groups, record) => {
    const dateKey = record.parsedDate
      ? localDateKey(record.parsedDate)
      : "unknown";
    if (!groups.has(dateKey)) {
      groups.set(dateKey, []);
    }
    groups.get(dateKey).push(record);
    return groups;
  }, new Map());
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;",
    };
    return entities[character];
  });
}

// 1回の登録で複数の食材を記録すると、日時・食事区分・反応・メモが全部同じになる。
// それらが同じ記録は1枚のカードにまとめ、食材ごとの量だけを並べて、共通部分は1回だけ表示する。
function submissionKey(record) {
  return [
    record.date,
    record.mealType || "",
    record.reaction || "",
    record.memo || "",
  ].join("\u0001");
}

function groupSubmissions(records) {
  const groups = new Map();
  records.forEach((record) => {
    const key = submissionKey(record);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(record);
  });
  return [...groups.values()];
}

function renderFoodRow(record) {
  // index.htmlの入力順序(さじ→g→割合)に合わせて表示する
  const spoonText = record.spoonCount
    ? `さじ${escapeHtml(record.spoonCount)}杯`
    : "";
  const gramText = record.amountGram ? `${escapeHtml(record.amountGram)}g` : "";
  const percentageText = formatPercentage(record.amountLabel);
  const value = metricValue(record);
  const metricText =
    value === null ? "" : `${currentMetric.label} 約${formatMetric(value)}`;
  const amountParts = [spoonText, gramText, percentageText, metricText].filter(
    Boolean,
  );

  return `
    <div class="history-food-row">
      <h3>${record.isFirstTime ? "🎉 " : ""}${escapeHtml(record.foodName || "未入力")}</h3>
      <p class="history-amount">${escapeHtml(amountParts.join(" / ") || "量未入力")}</p>
    </div>
  `;
}

function createRecordItem(records) {
  const item = document.createElement("article");
  item.className = "history-item";

  // 共通部分は先頭の記録から取る(グループ内は全部同じ値)
  const first = records[0];
  const reactionDisplay = first.reaction
    ? REACTION_EMOJIS[first.reaction] || escapeHtml(first.reaction)
    : "";
  const mealTypeDisplay = first.mealType
    ? MEAL_TYPE_EMOJIS[first.mealType] || escapeHtml(first.mealType)
    : "";
  const memo = first.memo
    ? `<p class="history-memo">${escapeHtml(first.memo)}</p>`
    : "";
  const totalMetric = records.reduce(
    (sum, record) => sum + (metricValue(record) || 0),
    0,
  );
  const totalEnergyHtml =
    records.length > 1 && totalMetric > 0
      ? `<p class="history-total-energy">${currentMetric.label} 合計 約${formatMetric(totalMetric)}</p>`
      : "";

  item.innerHTML = `
    <div class="history-item-main">
      <div>
        <div class="history-food-list">
          ${records.map(renderFoodRow).join("")}
        </div>
        ${totalEnergyHtml}
        ${reactionDisplay ? `<p class="history-reaction-line"><span class="history-reaction" aria-label="反応: ${escapeHtml(first.reaction)}">${reactionDisplay}</span></p>` : ""}
        ${mealTypeDisplay ? `<p class="history-meal-type">${mealTypeDisplay} ${escapeHtml(first.mealType)}</p>` : ""}
        ${memo}
        ${first.parsedDate ? `<time class="history-time" datetime="${first.parsedDate.toISOString()}">${formatTime(first.parsedDate)}</time>` : ""}
      </div>
    </div>
  `;

  return item;
}

function renderHistory(records) {
  historyList.innerHTML = "";

  if (records.length === 0) {
    historyList.innerHTML = searchTerm
      ? '<p class="empty-state">該当する記録がありません。</p>'
      : '<p class="empty-state">まだ記録がありません。</p>';
    return;
  }

  const timeOf = (record) =>
    record.parsedDate ? record.parsedDate.getTime() : -Infinity;
  const normalizedRecords = records
    .map(normalizeRecord)
    .sort((a, b) => timeOf(b) - timeOf(a));
  const groupedRecords = groupRecordsByDate(normalizedRecords);

  // 日付の新しい順。日付不明("unknown")は最後
  [...groupedRecords.entries()]
    .sort(([dateA], [dateB]) => {
      if (dateA === "unknown") return 1;
      if (dateB === "unknown") return -1;
      return dateB.localeCompare(dateA);
    })
    .forEach(([dateKey, dateRecords]) => {
      dateRecords.sort((a, b) => timeOf(b) - timeOf(a));

      const section = document.createElement("section");
      section.className = "history-day";

      const heading = document.createElement("h2");
      heading.textContent =
        dateKey === "unknown"
          ? "日付不明"
          : formatDateHeading(dateRecords[0].parsedDate);
      section.append(heading);

      groupSubmissions(dateRecords).forEach((records) =>
        section.append(createRecordItem(records)),
      );
      historyList.append(section);
    });
}

function applyFilter() {
  const term = searchTerm.replace(/\s+/g, "");
  const filtered = term
    ? allRecords.filter((record) =>
        String(record.foodName || "")
          .replace(/\s+/g, "")
          .includes(term),
      )
    : allRecords;
  renderHistory(filtered);
}

// 「もっと読み込む」ボタン(履歴リストの下)
const moreWrap = document.createElement("div");
moreWrap.className = "history-more";
const moreButton = document.createElement("button");
moreButton.type = "button";
moreButton.className = "secondary-button";
moreButton.textContent = `さらに${PAGE_DAYS}日分を読み込む`;
moreWrap.append(moreButton);
historyList.after(moreWrap);

function refreshMoreButton() {
  moreWrap.hidden = !hasMore;
  moreButton.disabled = loadingMore;
}

async function loadMore(days = PAGE_DAYS) {
  if (!hasMore || loadingMore) {
    return;
  }
  loadingMore = true;
  refreshMoreButton();
  moreButton.textContent = "読み込んでいます...";
  try {
    const data = await getRecordsPage({ days, before: nextBefore });
    allRecords = allRecords.concat(
      Array.isArray(data.records) ? data.records : [],
    );
    hasMore = data.hasMore === true;
    nextBefore = data.nextBefore || nextBefore;
    applyFilter();
  } catch (error) {
    console.error(error);
    showMessage("続きの取得に失敗しました。", "error");
  } finally {
    loadingMore = false;
    moreButton.textContent = `さらに${PAGE_DAYS}日分を読み込む`;
    refreshMoreButton();
  }
}

moreButton.addEventListener("click", () => loadMore());

searchInput.addEventListener("input", () => {
  searchTerm = searchInput.value.trim();
  applyFilter();
  // 検索中は、まだ読み込んでいない過去分もまとめて読み込んで検索対象にする
  if (searchTerm && hasMore) {
    loadMore(9999);
  }
});

async function loadRecords() {
  try {
    reloadButton.disabled = true;
    showMessage("履歴を読み込んでいます...", "info");
    const data = await getRecordsPage({ days: PAGE_DAYS });
    allRecords = Array.isArray(data.records) ? data.records : [];
    hasMore = data.hasMore === true;
    nextBefore = data.nextBefore || "";
    applyFilter();
    refreshMoreButton();
    if (searchTerm && hasMore) {
      loadMore(9999);
    }
    showMessage("", "info");
  } catch (error) {
    console.error(error);
    showMessage(
      "履歴の取得に失敗しました。API URLの設定や通信状況を確認してください。",
      "error",
    );
  } finally {
    reloadButton.disabled = false;
  }
}

reloadButton.addEventListener("click", loadRecords);
loadRecords();
