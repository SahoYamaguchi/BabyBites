import "./nav.js";
import { getTips, getSettings } from "./api.js";

const currentWeekLabel = document.querySelector("#current-week-label");
const prevWeekButton = document.querySelector("#prev-week-button");
const nextWeekButton = document.querySelector("#next-week-button");
const tipsSearchInput = document.querySelector("#tips-search");
const tipsList = document.querySelector("#tips-list");

let selectedWeek = 1;
let searchTerm = "";
let requestId = 0;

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

function calculateCurrentWeek(startDateValue) {
  if (!startDateValue) {
    return 1;
  }
  const start = new Date(`${startDateValue}T00:00:00`);
  const today = new Date();
  const diffDays = Math.floor(
    (today.setHours(0, 0, 0, 0) - start.setHours(0, 0, 0, 0)) / 86_400_000,
  );
  const dayNumber = diffDays + 1;
  return dayNumber < 1 ? 1 : Math.ceil(dayNumber / 7);
}

async function loadSettings() {
  try {
    const data = await getSettings();
    const savedStartDate = data.settings?.["開始日"] || "";
    if (savedStartDate) {
      selectedWeek = calculateCurrentWeek(savedStartDate);
    }
  } catch (error) {
    console.warn(error);
  }
}

function renderWeekLabel() {
  currentWeekLabel.textContent = `${selectedWeek}週目`;
}

prevWeekButton.addEventListener("click", () => {
  if (selectedWeek > 1) {
    selectedWeek -= 1;
    renderWeekLabel();
    loadTips();
  }
});

nextWeekButton.addEventListener("click", () => {
  selectedWeek += 1;
  renderWeekLabel();
  loadTips();
});

tipsSearchInput.addEventListener("input", () => {
  searchTerm = tipsSearchInput.value.trim();
  loadTips();
});

function renderTips(records) {
  if (!Array.isArray(records) || records.length === 0) {
    tipsList.innerHTML = `<p class="food-info-empty">該当する項目はありません。</p>`;
    return;
  }

  tipsList.innerHTML = records
    .map((record) => {
      const sourceHtml = record.url
        ? `<a href="${escapeHtml(record.url)}" target="_blank" rel="noopener noreferrer">参照元</a>`
        : escapeHtml(record.source);
      return `
      <article class="recipe-item">
        <div class="recipe-item-meta">
          ${sourceHtml ? `<span class="recipe-item-day">${sourceHtml}</span>` : ""}
          ${record.kind ? `<span class="recipe-item-meal">${escapeHtml(record.kind)}</span>` : ""}
        </div>
        <h3 class="recipe-item-name">${escapeHtml(record.theme || "テーマなし")}</h3>
        ${record.content ? `<p class="recipe-item-ingredients">${escapeHtml(record.content)}</p>` : ""}
      </article>
    `;
    })
    .join("");
}

async function loadTips() {
  const currentRequestId = requestId + 1;
  requestId = currentRequestId;
  tipsList.innerHTML = `<p class="food-info-loading">読み込んでいます...</p>`;

  try {
    const data = await getTips({
      week: searchTerm ? "" : selectedWeek, // 検索中は週を無視して全体から検索する
      keyword: searchTerm,
    });

    if (currentRequestId !== requestId) {
      return;
    }

    renderTips(data.records);
  } catch (error) {
    console.warn(error);
    if (currentRequestId !== requestId) {
      return;
    }
    tipsList.innerHTML = `<p class="food-info-empty">進め方の取得に失敗しました。時間をおいて再度お試しください。</p>`;
  }
}

async function init() {
  await loadSettings();
  renderWeekLabel();
  await loadTips();
}

init();
