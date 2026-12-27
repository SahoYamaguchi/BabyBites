export const GAS_API_URL =
  "https://script.google.com/macros/s/AKfycbyY32HRJlPQf8Kyx4Uobn8XD7LGyYwKTdGoQL2u9RZEgZY_fvyp-tqPH1nM-VZ_uo1k/exec";

const API_TOKEN = "2vN9mP8xR4wK7zL3jT1q";

function buildApiUrl(action, params = {}) {
  ensureApiUrl();
  const url = new URL(GAS_API_URL);
  const searchParams = new URLSearchParams({ action, token: API_TOKEN });
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, value);
    }
  });
  url.search = searchParams.toString();
  return url.toString();
}

function ensureApiUrl() {
  if (!GAS_API_URL) {
    throw new Error(
      "GAS_API_URL is not configured. js/api.js の先頭でURLを設定してください。",
    );
  }
}

async function requestJson(url, options = {}) {
  ensureApiUrl();

  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  const data = await response.json();
  if (!data.success) {
    throw new Error("API returned an unsuccessful response.");
  }

  return data;
}

export function getRecords() {
  return requestJson(buildApiUrl("getRecords"));
}

export function getFoodList() {
  return requestJson(buildApiUrl("getFoodList"));
}

export function addFood(foodName) {
  return requestJson(buildApiUrl("addFood", { foodName }));
}

export function getFoodInfo(foodName) {
  return requestJson(buildApiUrl("getFoodInfo", { foodName }));
}

export function getFoodMaster() {
  return requestJson(buildApiUrl("getFoodMaster"));
}

export function addRecord({
  date,
  foodName,
  amountLabel,
  amountGram,
  spoonCount,
  mealType,
  reaction,
  memo,
}) {
  return requestJson(
    buildApiUrl("addRecord", {
      date,
      foodName,
      amountLabel,
      amountGram,
      spoonCount,
      mealType,
      reaction,
      memo,
    }),
  );
}

export function getSettings() {
  return requestJson(buildApiUrl("getSettings"));
}

export function saveSetting(key, value) {
  return requestJson(buildApiUrl("saveSetting", { key, value }));
}

export function getInstaRecords({ week, day, keyword } = {}) {
  return requestJson(buildApiUrl("getInstaRecords", { week, day, keyword }));
}

export function getNutrientStatus({ period, date } = {}) {
  return requestJson(buildApiUrl("getNutrientStatus", { period, date }));
}

export function getRecipes({ week, day, keyword } = {}) {
  return requestJson(buildApiUrl("getRecipes", { week, day, keyword }));
}

export function addMasterFood({ name, category }) {
  return requestJson(buildApiUrl("addMasterFood", { name, category }));
}

export function addRecords({ date, mealType, reaction, memo, items }) {
  return requestJson(
    buildApiUrl("addRecords", { date, mealType, reaction, memo, items }),
  );
}

export function getDailyEnergy({ days, date } = {}) {
  return requestJson(buildApiUrl("getDailyEnergy", { days, date }));
}

export function addMixFood({ name, category, items, totalGrams }) {
  const params = { name, category, items };
  if (totalGrams !== undefined && totalGrams !== "") {
    params.totalGrams = totalGrams;
  }
  return requestJson(buildApiUrl("addMixFood", params));
}

export function getTips({ week, keyword } = {}) {
  return requestJson(buildApiUrl("getTips", { week, keyword }));
}

// 食材チェック(食べた/インスタ紹介の状況)
export function getFoodCoverage() {
  return requestJson(buildApiUrl("getFoodCoverage"));
}

// 履歴をページ単位で取得(days日分、before より前の日付)
export function getRecordsPage({ days, before } = {}) {
  return requestJson(buildApiUrl("getRecords", { days, before }));
}
