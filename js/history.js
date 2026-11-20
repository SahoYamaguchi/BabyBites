import { getRecords } from "./api.js";

const historyList = document.querySelector("#history-list");
const statusMessage = document.querySelector("#status-message");
const reloadButton = document.querySelector("#reload-button");

let allRecords = [];
let searchTerm = "";

// 食材名の検索欄を履歴リストの上に作る(history.html は変更不要)
const searchField = document.createElement("label");
searchField.className = "field-group";
searchField.innerHTML = `
  <span class="field-label">食材で検索</span>
  <input id="history-search" type="search" placeholder="例: にんじん" autocomplete="off" />
`;
historyList.before(searchField);
const searchInput = searchField.querySelector("input");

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

function createRecordItem(record) {
  const item = document.createElement("article");
  item.className = "history-item";

  // index.htmlの入力順序(さじ→g→割合→反応→区分→メモ→日時)に合わせて表示する
  const spoonText = record.spoonCount
    ? `さじ${escapeHtml(record.spoonCount)}杯`
    : "";
  const gramText = record.amountGram ? `${escapeHtml(record.amountGram)}g` : "";
  const percentageText = formatPercentage(record.amountLabel);
  const energyText =
    typeof record.energy === "number" ? `約${record.energy}kcal` : "";
  const amountParts = [spoonText, gramText, percentageText, energyText].filter(
    Boolean,
  );

  const reactionDisplay = record.reaction
    ? REACTION_EMOJIS[record.reaction] || escapeHtml(record.reaction)
    : "";
  const mealTypeDisplay = record.mealType
    ? MEAL_TYPE_EMOJIS[record.mealType] || escapeHtml(record.mealType)
    : "";
  const memo = record.memo
    ? `<p class="history-memo">${escapeHtml(record.memo)}</p>`
    : "";

  item.innerHTML = `
    <div class="history-item-main">
      <div>
        <h3>${record.isFirstTime ? "🎉 " : ""}${escapeHtml(record.foodName || "未入力")}</h3>
        <p class="history-amount">${escapeHtml(amountParts.join(" / ") || "量未入力")}</p>
        ${reactionDisplay ? `<p class="history-reaction-line"><span class="history-reaction" aria-label="反応: ${escapeHtml(record.reaction)}">${reactionDisplay}</span></p>` : ""}
        ${mealTypeDisplay ? `<p class="history-meal-type">${mealTypeDisplay} ${escapeHtml(record.mealType)}</p>` : ""}
        ${memo}
        ${record.parsedDate ? `<time class="history-time" datetime="${record.parsedDate.toISOString()}">${formatTime(record.parsedDate)}</time>` : ""}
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

      dateRecords.forEach((record) => section.append(createRecordItem(record)));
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

searchInput.addEventListener("input", () => {
  searchTerm = searchInput.value.trim();
  applyFilter();
});

async function loadRecords() {
  try {
    reloadButton.disabled = true;
    showMessage("履歴を読み込んでいます...", "info");
    const data = await getRecords();
    allRecords = Array.isArray(data.records) ? data.records : [];
    applyFilter();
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
