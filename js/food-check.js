import "./nav.js";
import { getFoodCoverage } from "./api.js";

const CATEGORY_ORDER = [
  "炭水化物",
  "野菜",
  "果物",
  "タンパク質",
  "乳製品",
  "ベビーフード",
  "その他",
];
const FILTERS = [
  { key: "all", label: "全部", test: () => true },
  { key: "todo", label: "まだ食べていない", test: (f) => !f.eaten },
  {
    key: "insta-todo",
    label: "インスタにあるが未食",
    test: (f) => !f.eaten && f.instaDays.length > 0,
  },
  { key: "eaten", label: "食べた", test: (f) => f.eaten },
  {
    key: "no-insta",
    label: "インスタ未紹介",
    test: (f) => f.instaDays.length === 0,
  },
];

const listEl = document.querySelector("#check-list");
const summaryEl = document.querySelector("#check-summary");
const filtersEl = document.querySelector("#check-filters");
const searchInput = document.querySelector("#check-search");
const statusEl = document.querySelector("#status-message");
const unmatchedBox = document.querySelector("#check-unmatched");
const unmatchedList = document.querySelector("#check-unmatched-list");

let foods = [];
let currentFilter = FILTERS[0];
let searchTerm = "";
const openCategories = new Set();

function escapeHtml(value) {
  return String(value).replace(
    /[&<>'"]/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[
        c
      ],
  );
}

function daysText(days) {
  const shown = days
    .slice(0, 4)
    .map((d) => `${d}日目`)
    .join("・");
  return days.length > 4 ? `${shown}ほか` : shown;
}

function render() {
  const term = searchTerm.replace(/\s+/g, "");
  const visible = foods.filter(
    (f) =>
      currentFilter.test(f) &&
      (!term || f.name.replace(/\s+/g, "").includes(term)),
  );

  const eatenCount = foods.filter((f) => f.eaten).length;
  const instaCount = foods.filter((f) => f.instaDays.length > 0).length;
  const instaEaten = foods.filter(
    (f) => f.instaDays.length > 0 && f.eaten,
  ).length;
  summaryEl.textContent = `食べた食材 ${eatenCount} / ${foods.length} ・ インスタ紹介 ${instaCount}種のうち ${instaEaten}種を食べた`;

  listEl.innerHTML = "";
  if (visible.length === 0) {
    listEl.innerHTML = '<p class="empty-state">該当する食材がありません。</p>';
    return;
  }

  const categories = [...new Set(visible.map((f) => f.category))].sort(
    (a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a),
        ib = CATEGORY_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    },
  );

  categories.forEach((category) => {
    const items = visible.filter((f) => f.category === category);
    const all = foods.filter((f) => f.category === category);
    const details = document.createElement("details");
    details.className = "check-category";
    // 絞り込み・検索中は開いた状態、それ以外は開いたカテゴリを覚える
    details.open =
      openCategories.has(category) ||
      currentFilter.key !== "all" ||
      term !== "";
    details.addEventListener("toggle", () => {
      if (details.open) openCategories.add(category);
      else openCategories.delete(category);
    });
    const done = all.filter((f) => f.eaten).length;
    details.innerHTML = `<summary>${escapeHtml(category)} <span class="check-count">${done}/${all.length}</span></summary>`;
    const ul = document.createElement("ul");
    ul.className = "check-items";
    items.forEach((f) => {
      const li = document.createElement("li");
      li.className = `check-item${f.eaten ? " is-eaten" : ""}`;
      const mine = f.eaten
        ? `✅ ${escapeHtml(f.firstDate || "")}${f.count > 1 ? ` (${f.count}回)` : ""}`
        : "⬜ まだ";
      const insta =
        f.instaDays.length > 0 ? `📷 ${escapeHtml(daysText(f.instaDays))}` : "";
      li.innerHTML = `<span class="check-name">${escapeHtml(f.name)}</span><span class="check-mine">${mine}</span>${insta ? `<span class="check-insta">${insta}</span>` : ""}`;
      ul.append(li);
    });
    details.append(ul);
    listEl.append(details);
  });
}

FILTERS.forEach((filter) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ratio-chip metric-button";
  button.textContent = filter.label;
  button.setAttribute("aria-pressed", String(filter === currentFilter));
  button.addEventListener("click", () => {
    currentFilter = filter;
    filtersEl
      .querySelectorAll(".metric-button")
      .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    render();
  });
  filtersEl.append(button);
});

searchInput.addEventListener("input", () => {
  searchTerm = searchInput.value.trim();
  render();
});

async function load() {
  try {
    statusEl.textContent = "読み込んでいます...";
    const data = await getFoodCoverage();
    foods = Array.isArray(data.foods) ? data.foods : [];
    const unmatched = Array.isArray(data.instaOnly) ? data.instaOnly : [];
    unmatchedList.innerHTML = unmatched
      .map(
        (u) =>
          `<li>${escapeHtml(u.name)}(${escapeHtml(daysText(u.instaDays))})${u.eaten ? " ✅" : ""}</li>`,
      )
      .join("");
    unmatchedBox.hidden = unmatched.length === 0;
    statusEl.textContent = "";
    render();
  } catch (error) {
    console.error(error);
    statusEl.textContent =
      "取得に失敗しました。GASを再デプロイしたか確認してください。";
    statusEl.className = "status-message error";
  }
}
load();
