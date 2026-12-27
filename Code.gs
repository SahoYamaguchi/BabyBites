const SHEET_NAMES = {
  records: "記録",
  foods: "食材",
  cautions: "注意点",
  cookingMethods: "調理法",
  masterFoods: "食材マスタ",
  settings: "設定",
  instaRecords: "インスタ記録",
  nutrients: "栄養素マスタ",
  nutrientTargets: "摂取基準マスタ",
  recipes: "レシピ",
  tips: "進め方",
};

const HEADERS = {
  records: [
    "日時",
    "食材名",
    "量ラベル",
    "グラム数",
    "さじ杯数",
    "食事区分",
    "反応",
    "メモ",
    "初回",
  ],
  foods: ["食材名"],
  cautions: ["食材名", "注意点", "参照元"],
  cookingMethods: ["食材名", "調理法", "参照元"],
  masterFoods: ["食材マスタ", "登録日", "カテゴリ", "表示グループ"],
  settings: ["項目", "値"],
  instaRecords: ["日目", "食目", "材料", "使用食材", "要約"],
  nutrients: [
    "食材名マスタ",
    "エネルギー(kcal/100g)",
    "鉄(mg/100g)",
    "たんぱく質(g/100g)",
    "ビタミンC(mg)",
    "亜鉛(mg/100g)",
    "ビタミンA(μgRE/100g)",
    "カルシウム(mg/100g)",
    "ビタミンD(μg/100g)",
    "調理法",
    "出典",
  ],
  nutrientTargets: [
    "月齢帯",
    "必要エネルギー(kcal)",
    "母乳エネルギー(kcal)",
    "必要吸収鉄(mg)",
    "母乳吸収鉄(mg)",
    "必要亜鉛(mg)",
    "母乳亜鉛(mg)",
    "必要カルシウム(mg)",
    "母乳カルシウム(mg)",
    "必要ビタミンD(μg)",
    "母乳ビタミンD(μg)",
    "必要タンパク質(g)",
    "母乳タンパク質(g)",
  ],
  recipes: ["日目", "食目", "レシピ名", "材料", "使用食材"],
  tips: ["テーマ", "内容", "参照元URL", "種別"],
};

function doGet(e) {
  return handleRequest(e && e.parameter ? e.parameter : {});
}

function doPost(e) {
  const params =
    e && e.postData && e.postData.contents
      ? JSON.parse(e.postData.contents)
      : {};
  return handleRequest(params);
}

function handleRequest(params) {
  try {
    checkRateLimit();

    if (WRITE_ACTIONS.includes(params.action) && params.token !== API_TOKEN) {
      return jsonResponse({ success: false, message: "Unauthorized" });
    }

    switch (params.action) {
      case "addRecord":
        return jsonResponse(addRecord(params));
      case "addRecords":
        return jsonResponse(addRecords(params));
      case "getRecords":
        return jsonResponse(getRecords(params));
      case "getFoodList":
        return jsonResponse(getFoodList());
      case "addFood":
        return jsonResponse(addFood(params));
      case "addMasterFood":
        return jsonResponse(addMasterFood(params));
      case "addMixFood":
        return jsonResponse(addMixFood(params));
      case "getFoodInfo":
        return jsonResponse(getFoodInfo(params));
      case "getFoodMaster":
        return jsonResponse(getFoodMaster());
      case "getSettings":
        return jsonResponse(getSettings());
      case "saveSetting":
        return jsonResponse(saveSetting(params));
      case "getFoodCoverage":
        return jsonResponse(getFoodCoverage());
      case "getInstaRecords":
        return jsonResponse(getInstaRecords(params));
      case "getNutrientStatus":
        return jsonResponse(getNutrientStatus(params));
      case "getDailyEnergy":
        return jsonResponse(getDailyEnergy(params));
      case "getRecipes":
        return jsonResponse(getRecipes(params));
      case "getTips":
        return jsonResponse(getTips(params));
      default:
        return jsonResponse({ success: false, message: "Unknown action" });
    }
  } catch (error) {
    return jsonResponse({ success: false, message: error.message });
  }
}

function addRecord(params) {
  const sheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  const foodName = String(params.foodName || "").trim();
  const isFirstTime = !hasRecordedFood(foodName);

  sheet.appendRow([
    params.date || "",
    foodName,
    params.amountLabel || "",
    params.amountGram || "",
    params.spoonCount || "",
    params.mealType || "",
    params.reaction || "",
    params.memo || "",
    isFirstTime,
  ]);

  if (foodName) {
    addFood({ foodName });
  }

  return { success: true, isFirstTime };
}

// 履歴を返す。
//   params.days があれば「日付ごとに新しい順で days 日分」だけ返すページング(params.before = この日付より前、yyyy-MM-dd)。
//   指定がなければ全件(従来どおり)。
function getRecords(params) {
  params = params || {};
  const sheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  const rows = getDataRows(sheet);
  const tz = Session.getScriptTimeZone();

  const dateTextOf = (value) =>
    value instanceof Date
      ? Utilities.formatDate(value, tz, "yyyy-MM-dd'T'HH:mm")
      : String(value || "");
  const dayKeyOf = (text) => {
    const m = String(text).match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
    return m
      ? `${m[1]}-${("0" + m[2]).slice(-2)}-${("0" + m[3]).slice(-2)}`
      : "unknown";
  };

  let target = rows.map((row) => ({ row, date: dateTextOf(row[0]) }));
  let hasMore = false;
  let nextBefore = "";

  const days = Number(params.days) || 0;
  if (days > 0) {
    const before = String(params.before || "");
    const keys = {};
    target.forEach((item) => {
      item.key = dayKeyOf(item.date);
      keys[item.key] = true;
    });
    const sortedKeys = Object.keys(keys)
      .filter((k) => k !== "unknown" && (!before || k < before))
      .sort()
      .reverse();
    const pageKeys = sortedKeys.slice(0, days);
    const pageSet = {};
    pageKeys.forEach((k) => {
      pageSet[k] = true;
    });
    hasMore = sortedKeys.length > days;
    if (pageKeys.length > 0) {
      nextBefore = pageKeys[pageKeys.length - 1];
    }
    // 日付不明の行は、最後のページ(これ以上先がない)で一緒に返す
    const lastPage = !hasMore;
    target = target.filter(
      (item) => pageSet[item.key] || (lastPage && item.key === "unknown"),
    );
  }

  const nutrientMap = getNutrientMap();
  const records = target
    .map(({ row, date }) => {
      const foodName = String(row[1] || "").trim();
      const grams = estimateGrams({
        amountGram: row[3],
        spoonCount: row[4],
        amountLabel: row[2],
      });
      const per100 = nutrientMap[foodName];
      // 栄養素ごとの摂取量(履歴の表示切り替え用)。栄養素マスタにない食材は null
      let nutrients = null;
      if (per100 && grams > 0) {
        nutrients = {};
        NUTRIENT_DEFINITIONS.forEach((def) => {
          nutrients[def.key] =
            Math.round((grams / 100) * (per100[def.key] || 0) * 100) / 100;
        });
      }
      const energy = nutrients ? Math.round(nutrients.energy) : null;

      return {
        date,
        foodName: row[1] || "",
        amountLabel: row[2] || "",
        amountGram: row[3] || "",
        spoonCount: row[4] || "",
        mealType: row[5] || "",
        reaction: row[6] || "",
        memo: row[7] || "",
        isFirstTime: row[8] === true || row[8] === "TRUE" || row[8] === "true",
        energy,
        nutrients,
      };
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { success: true, records, hasMore, nextBefore };
}

function addFood(params) {
  const sheet = getOrCreateSheet(SHEET_NAMES.foods, HEADERS.foods);
  const foodName = String(params.foodName || "").trim();

  if (!foodName) {
    return { success: false, message: "foodName is required" };
  }

  let foods = getFoodNames(sheet); // 上から順(=新しい順になる想定)
  foods = foods.filter((name) => name !== foodName); // 既存のものは一旦除去
  foods.unshift(foodName); // 先頭に追加
  foods = foods.slice(0, 25); // 最新25件だけ残す

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
  }
  foods.forEach((name, index) => {
    sheet.getRange(2 + index, 1).setValue(name);
  });

  return { success: true };
}

function getFoodList() {
  const sheet = getOrCreateSheet(SHEET_NAMES.foods, HEADERS.foods);
  const retired = getRetiredFoodNames();
  return {
    success: true,
    foods: getFoodNames(sheet).filter((name) => !retired[name]),
  };
}

// カテゴリが「使用しない」の食材(選択肢には出さないが、過去の記録のカロリー計算には使う)
const RETIRED_CATEGORY = "使用しない";
function getRetiredFoodNames() {
  const sheet = getOrCreateSheet(SHEET_NAMES.masterFoods, HEADERS.masterFoods);
  const values = sheet.getDataRange().getValues();
  const retired = {};
  if (values.length < 2) return retired;
  const header = values[0].map((h) => String(h || "").trim());
  const nameIndex = findHeaderIndex(header, ["食材名マスタ", "食材名", "食材"]);
  const categoryIndex = findHeaderIndex(header, ["カテゴリ"]);
  if (nameIndex === -1 || categoryIndex === -1) return retired;
  values.slice(1).forEach((row) => {
    if (String(row[categoryIndex] || "").trim() === RETIRED_CATEGORY) {
      retired[String(row[nameIndex] || "").trim()] = true;
    }
  });
  return retired;
}

function getFoodInfo(params) {
  const foodName = String(params.foodName || "").trim();

  if (!foodName) {
    return { success: false, message: "foodName is required" };
  }

  return {
    success: true,
    foodName,
    cautions: getFoodInfoRows(
      SHEET_NAMES.cautions,
      HEADERS.cautions,
      foodName,
      ["注意点", "内容", "要約", "メモ"],
    ),
    cookingMethods: getFoodInfoRows(
      SHEET_NAMES.cookingMethods,
      HEADERS.cookingMethods,
      foodName,
      ["調理法", "内容", "要約", "メモ"],
    ),
  };
}

function getFoodInfoRows(
  sheetName,
  headers,
  foodName,
  contentHeaderCandidates,
) {
  const sheet = getOrCreateInfoSheet(sheetName, headers);
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headerRow = values[0].map((header) => String(header || "").trim());
  const foodNameIndex = findHeaderIndex(headerRow, ["食材名", "食材", "材料"]);
  const contentIndex = findHeaderIndex(headerRow, contentHeaderCandidates);
  const sourceIndex = findHeaderIndex(headerRow, [
    "参照元",
    "出典",
    "日目",
    "食目",
  ]);

  if (foodNameIndex === -1 || contentIndex === -1) {
    return [];
  }

  return values.slice(1).reduce((items, row) => {
    const rowFoodName = String(row[foodNameIndex] || "").trim();
    const content = String(row[contentIndex] || "").trim();

    if (
      normalizeFoodName(rowFoodName) !== normalizeFoodName(foodName) ||
      !content
    ) {
      return items;
    }

    items.push({
      text: content,
      source: sourceIndex === -1 ? "" : String(row[sourceIndex] || "").trim(),
    });
    return items;
  }, []);
}

function findHeaderIndex(headers, candidates) {
  return candidates.reduce((foundIndex, candidate) => {
    if (foundIndex !== -1) {
      return foundIndex;
    }
    return headers.findIndex((header) => header.includes(candidate));
  }, -1);
}

function hasRecordedFood(foodName) {
  if (!foodName) {
    return false;
  }

  const sheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  return getDataRows(sheet).some((row) => row[1] === foodName);
}

function getFoodNames(sheet) {
  return getDataRows(sheet)
    .map((row) => String(row[0] || "").trim())
    .filter(Boolean);
}

function getDataRows(sheet) {
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();

  if (lastRow < 2) {
    return [];
  }

  return sheet.getRange(2, 1, lastRow - 1, lastColumn).getValues();
}

function getOrCreateInfoSheet(sheetName, headers) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(sheetName);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
    ensureHeaders(sheet, headers);
    return sheet;
  }

  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    ensureHeaders(sheet, headers);
  }

  return sheet;
}

function getOrCreateSheet(sheetName, headers) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(sheetName);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }

  ensureHeaders(sheet, headers);
  return sheet;
}

function ensureHeaders(sheet, headers) {
  let currentHeaders =
    sheet.getLastColumn() > 0
      ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      : [];

  if (
    headers.includes("反応") &&
    !currentHeaders.includes("反応") &&
    currentHeaders[6] === "メモ"
  ) {
    sheet.insertColumnBefore(7);
    sheet.getRange(1, 7).setValue("反応");
    currentHeaders = sheet
      .getRange(1, 1, 1, sheet.getLastColumn())
      .getValues()[0];
  }

  headers.forEach((header, index) => {
    if (currentHeaders[index] !== header) {
      sheet.getRange(1, index + 1).setValue(header);
    }
  });
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function normalizeFoodName(name) {
  return String(name || "")
    .trim()
    .replace(/[\s　]+/g, "") // 空白除去
    .replace(/[()（）].*$/, ""); // 末尾のカッコ書き除去(例:「しらす(生)」→「しらす」)
}

function getFoodMaster() {
  const sheet = getOrCreateSheet(SHEET_NAMES.masterFoods, HEADERS.masterFoods);
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return { success: true, foods: [] };
  }

  const headerRow = values[0].map((header) => String(header || "").trim());
  const nameIndex = findHeaderIndex(headerRow, [
    "食材名マスタ",
    "食材名",
    "食材",
  ]);
  const categoryIndex = findHeaderIndex(headerRow, ["カテゴリ"]);
  const displayGroupIndex = findHeaderIndex(headerRow, ["表示グループ"]);

  if (nameIndex === -1) {
    return { success: true, foods: [] };
  }

  const nutrientMap = getNutrientMap();

  const foods = values.slice(1).reduce((items, row) => {
    const name = String(row[nameIndex] || "").trim();
    if (!name) {
      return items;
    }
    const category =
      categoryIndex === -1
        ? "その他"
        : String(row[categoryIndex] || "").trim() || "その他";
    const displayGroupRaw =
      displayGroupIndex === -1
        ? ""
        : String(row[displayGroupIndex] || "").trim();
    items.push({
      name,
      category,
      displayGroup: displayGroupRaw || name,
      hasNutrients: name in nutrientMap,
    });
    return items;
  }, []);

  return { success: true, foods };
}

// 表記揺れ検知
function findUnmatchedFoodNames() {
  const masterNames = new Set(
    getFoodNames(getOrCreateSheet(SHEET_NAMES.foods, HEADERS.foods)),
  );
  const sheets = [SHEET_NAMES.cautions, SHEET_NAMES.cookingMethods];
  const unmatched = [];

  sheets.forEach((sheetName) => {
    const sheet = getOrCreateInfoSheet(sheetName, HEADERS[sheetName]);
    const values = sheet.getDataRange().getValues();
    const headerRow = values[0].map((h) => String(h || "").trim());
    const foodNameIndex = findHeaderIndex(headerRow, [
      "食材名",
      "食材",
      "材料",
    ]);

    values.slice(1).forEach((row) => {
      const name = String(row[foodNameIndex] || "").trim();
      if (name && !masterNames.has(name)) {
        unmatched.push({ sheet: sheetName, name });
      }
    });
  });

  return unmatched;
}

function getSettings() {
  const sheet = getOrCreateSheet(SHEET_NAMES.settings, HEADERS.settings);
  const values = sheet.getDataRange().getValues();
  const displayValues = sheet.getDataRange().getDisplayValues();
  const settings = {};

  if (values.length >= 2) {
    const headerRow = values[0].map((h) => String(h || "").trim());
    const keyIndex = findHeaderIndex(headerRow, ["項目"]);
    const valueIndex = findHeaderIndex(headerRow, ["値"]);

    if (keyIndex !== -1 && valueIndex !== -1) {
      values.slice(1).forEach((row, rowIndex) => {
        const key = String(row[keyIndex] || "").trim();
        if (key) {
          if (row[valueIndex] instanceof Date) {
            // 「08:00」がスプレッドシートに時刻として自動変換されていた場合は、表示されている文字から HH:mm を取り出す
            const shown = String(displayValues[rowIndex + 1][valueIndex] || "");
            const timeMatch =
              row[valueIndex].getFullYear() < 1950
                ? shown.match(/(\d{1,2}):(\d{2})/)
                : null;
            settings[key] = timeMatch
              ? `${("0" + timeMatch[1]).slice(-2)}:${timeMatch[2]}`
              : Utilities.formatDate(
                  row[valueIndex],
                  Session.getScriptTimeZone(),
                  "yyyy-MM-dd",
                );
          } else {
            settings[key] = String(row[valueIndex] || "").trim();
          }
        }
      });
    }
  }

  return { success: true, settings };
}

function saveSetting(params) {
  const key = String(params.key || "").trim();
  const value = String(params.value || "").trim();

  if (!key) {
    return { success: false, message: "key is required" };
  }

  const sheet = getOrCreateSheet(SHEET_NAMES.settings, HEADERS.settings);
  const values = sheet.getDataRange().getValues();
  const headerRow =
    values.length > 0
      ? values[0].map((h) => String(h || "").trim())
      : HEADERS.settings;
  const keyIndex = findHeaderIndex(headerRow, ["項目"]);
  const valueIndex = findHeaderIndex(headerRow, ["値"]);

  for (let i = 1; i < values.length; i += 1) {
    if (String(values[i][keyIndex] || "").trim() === key) {
      const cell = sheet.getRange(i + 1, valueIndex + 1);
      if (/^\d{1,2}:\d{2}$/.test(value)) {
        cell.setNumberFormat("@");
      }
      cell.setValue(value);
      return { success: true };
    }
  }

  sheet.appendRow([key, value]);
  if (/^\d{1,2}:\d{2}$/.test(value)) {
    // 「08:00」が時刻型に自動変換されないよう、文字列として保存する
    const lastRow = sheet.getLastRow();
    sheet
      .getRange(lastRow, valueIndex + 1)
      .setNumberFormat("@")
      .setValue(value);
  }
  return { success: true };
}

function getInstaRecords(params) {
  const week = params.week ? Number(params.week) : null;
  const day = params.day ? Number(params.day) : null;
  const keyword = String(params.keyword || "").trim();

  const sheet = getOrCreateSheet(
    SHEET_NAMES.instaRecords,
    HEADERS.instaRecords,
  );
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return { success: true, records: [], availableWeeks: [] };
  }

  const headerRow = values[0].map((h) => String(h || "").trim());
  const dayIndex = findHeaderIndex(headerRow, ["日目"]);
  const mealIndex = findHeaderIndex(headerRow, ["食目"]);
  const ingredientIndex = findHeaderIndex(headerRow, ["材料"]);
  const usedFoodsIndex = findHeaderIndex(headerRow, ["使用食材"]);
  const summaryIndex = findHeaderIndex(headerRow, ["要約"]);

  const allRecords = values.slice(1).reduce((items, row) => {
    const recordDay = Number(row[dayIndex]);
    if (!recordDay) {
      return items;
    }
    const usedFoods =
      usedFoodsIndex === -1
        ? []
        : String(row[usedFoodsIndex] || "")
            .split(",")
            .map((food) => food.trim())
            .filter(Boolean);

    items.push({
      day: recordDay,
      week: Math.ceil(recordDay / 7),
      meal: mealIndex === -1 ? "" : String(row[mealIndex] || "").trim(),
      ingredient:
        ingredientIndex === -1 ? "" : String(row[ingredientIndex] || "").trim(),
      usedFoods,
      summary:
        summaryIndex === -1 ? "" : String(row[summaryIndex] || "").trim(),
    });
    return items;
  }, []);

  const availableWeeks = [...new Set(allRecords.map((r) => r.week))].sort(
    (a, b) => a - b,
  );

  const filtered = allRecords.filter((record) => {
    const matchesDay = day ? record.day === day : true;
    const matchesWeek = week ? record.week === week : true;
    const matchesKeyword = keyword
      ? record.ingredient.includes(keyword) ||
        record.summary.includes(keyword) ||
        record.usedFoods.includes(keyword)
      : true;
    return matchesDay && matchesWeek && matchesKeyword;
  });

  filtered.sort((a, b) => a.day - b.day || a.meal.localeCompare(b.meal, "ja"));

  return { success: true, records: filtered, availableWeeks };
}

function getMonthsOld(birthDateStr, targetDateStr) {
  const birth = new Date(`${birthDateStr}T00:00:00`);
  const target = new Date(`${targetDateStr}T00:00:00`);
  const yearsDiff = target.getFullYear() - birth.getFullYear();
  const monthsDiff = target.getMonth() - birth.getMonth();
  let months = yearsDiff * 12 + monthsDiff;
  if (target.getDate() < birth.getDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}

function getAgeBand(months) {
  if (months < 5) return null; // 補完食開始前は対象外
  if (months <= 6) return "5-6";
  if (months <= 8) return "7-8";
  if (months <= 11) return "9-11";
  return "12-23";
}

// ----- 栄養素計算(6栄養素対応の汎用ロジック) -----

const NUTRIENT_DEFINITIONS = [
  {
    key: "energy",
    label: "エネルギー",
    unit: "kcal",
    needHeader: "必要エネルギー",
    milkHeader: "母乳エネルギー",
    masterHeader: "エネルギー",
    usesAbsorptionRate: false,
  },
  {
    key: "iron",
    label: "鉄(吸収量換算)",
    unit: "mg",
    needHeader: "必要吸収鉄",
    milkHeader: "母乳吸収鉄",
    masterHeader: "鉄",
    usesAbsorptionRate: true,
  },
  {
    key: "protein",
    label: "たんぱく質",
    unit: "g",
    needHeader: "必要タンパク質",
    milkHeader: "母乳タンパク質",
    masterHeader: "たんぱく質",
    usesAbsorptionRate: false,
  },
  {
    key: "zinc",
    label: "亜鉛",
    unit: "mg",
    needHeader: "必要亜鉛",
    milkHeader: "母乳亜鉛",
    masterHeader: "亜鉛",
    usesAbsorptionRate: false,
  },
  {
    key: "calcium",
    label: "カルシウム",
    unit: "mg",
    needHeader: "必要カルシウム",
    milkHeader: "母乳カルシウム",
    masterHeader: "カルシウム",
    usesAbsorptionRate: false,
  },
  {
    key: "vitaminD",
    label: "ビタミンD",
    unit: "μg",
    needHeader: "必要ビタミンD",
    milkHeader: "母乳ビタミンD",
    masterHeader: "ビタミンD",
    usesAbsorptionRate: false,
  },
  {
    key: "vitaminC",
    label: "ビタミンC",
    unit: "mg",
    needHeader: "必要ビタミンC",
    milkHeader: "母乳ビタミンC",
    masterHeader: "ビタミンC",
    usesAbsorptionRate: false,
  },
];

// 設定「母乳」: 'なし' なら目標値をそのまま使う(母乳からの摂取量を引かない)。それ以外は あり(必要量−母乳)
function isBreastMilkEnabled() {
  const settings = getSettings().settings || {};
  return String(settings["母乳"] || "").trim() !== "なし";
}

function getNutrientTargetGaps(ageBand) {
  const useBreastMilk = isBreastMilkEnabled();
  const sheet = getOrCreateSheet(
    SHEET_NAMES.nutrientTargets,
    HEADERS.nutrientTargets,
  );
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return null;
  }
  const headerRow = values[0].map((h) => String(h || "").trim());
  const bandIndex = findHeaderIndex(headerRow, ["月齢帯"]);

  const row = values
    .slice(1)
    .find((r) => String(r[bandIndex] || "").trim() === ageBand);
  if (!row) {
    return null;
  }

  const gaps = {};
  NUTRIENT_DEFINITIONS.forEach((def) => {
    const needIndex = findHeaderIndex(headerRow, [def.needHeader]);
    const milkIndex = findHeaderIndex(headerRow, [def.milkHeader]);
    if (
      needIndex === -1 ||
      milkIndex === -1 ||
      String(row[needIndex]).trim() === ""
    ) {
      gaps[def.key] = null;
      return;
    }
    const need = Number(row[needIndex]);
    const milk = useBreastMilk ? Number(row[milkIndex]) || 0 : 0; // 母乳が空欄なら0扱い。母乳なし設定のときは引かない
    gaps[def.key] = Number.isNaN(need) ? null : need - milk;
  });

  return gaps;
}

function getNutrientPer100g(foodName) {
  const sheet = getOrCreateSheet(SHEET_NAMES.nutrients, HEADERS.nutrients);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return null;
  }
  const headerRow = values[0].map((h) => String(h || "").trim());
  const nameIndex = findHeaderIndex(headerRow, ["食材名マスタ", "食材名"]);

  const row = values
    .slice(1)
    .find((r) => String(r[nameIndex] || "").trim() === foodName);
  if (!row) {
    return null;
  }

  const perNutrient = {};
  NUTRIENT_DEFINITIONS.forEach((def) => {
    const index = findHeaderIndex(headerRow, [def.masterHeader]);
    perNutrient[def.key] = index === -1 ? 0 : Number(row[index]) || 0;
  });
  return perNutrient;
}

// 栄養素マスタを1回だけ読んで {食材名: {energy, iron, ...}} にする(記録1件ごとにシートを読み直さない)
function getNutrientMap() {
  const sheet = getOrCreateSheet(SHEET_NAMES.nutrients, HEADERS.nutrients);
  const values = sheet.getDataRange().getValues();
  const map = {};
  if (values.length < 2) {
    return map;
  }
  const headerRow = values[0].map((h) => String(h || "").trim());
  const nameIndex = findHeaderIndex(headerRow, ["食材名マスタ", "食材名"]);
  const indexes = NUTRIENT_DEFINITIONS.map((def) =>
    findHeaderIndex(headerRow, [def.masterHeader]),
  );

  values.slice(1).forEach((row) => {
    const name = String(row[nameIndex] || "").trim();
    if (!name || name in map) {
      return;
    }
    const perNutrient = {};
    NUTRIENT_DEFINITIONS.forEach((def, i) => {
      perNutrient[def.key] =
        indexes[i] === -1 ? 0 : Number(row[indexes[i]]) || 0;
    });
    map[name] = perNutrient;
  });
  return map;
}

// 記録シートを「下(新しい方)から」読み、startDate より前の記録だけの塊に当たったら止める。
// 記録は基本的に追記順なので、直近の数日分を見るだけなら全件を読まずに済む。
// 日付を後から過去に入力した場合に備えて、1行ずつではなく塊(150行)単位で判定する。
function readRecordRowsSince(sheet, startDate) {
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (lastRow < 2 || lastColumn < 1) {
    return { headerRow: [], rows: [] };
  }
  const headerRow = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map((h) => String(h || "").trim());
  const dateIndex = findHeaderIndex(headerRow, ["日時"]);
  const CHUNK = 150;
  let rows = [];
  let endRow = lastRow;

  while (endRow >= 2) {
    const firstRow = Math.max(2, endRow - CHUNK + 1);
    const chunk = sheet
      .getRange(firstRow, 1, endRow - firstRow + 1, lastColumn)
      .getValues();
    rows = rows.concat(chunk);
    const allOlder = chunk.every((row) => {
      const date = new Date(row[dateIndex]);
      return !Number.isNaN(date.getTime()) && date < startDate;
    });
    if (allOlder) {
      break;
    }
    endRow = firstRow - 1;
  }
  return { headerRow, rows };
}

function getDateRangeForPeriod(dateStr, period) {
  const baseDate = new Date(`${dateStr}T00:00:00`);
  if (period === "week") {
    const dayOfWeek = baseDate.getDay(); // 0=日曜
    const start = new Date(baseDate);
    start.setDate(start.getDate() - dayOfWeek);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { start, end, days: 7 };
  }
  const start = new Date(baseDate);
  const end = new Date(baseDate);
  end.setDate(end.getDate() + 1);
  return { start, end, days: 1 };
}

function parsePercentage(value) {
  const str = String(value || "").trim();
  if (!str) {
    return null;
  }
  if (str.endsWith("%")) {
    const num = Number(str.replace("%", ""));
    return Number.isNaN(num) ? null : num / 100;
  }
  // スプレッドシート側で自動的に数値化されているケース(例: "80%" → 0.8)
  const num = Number(str);
  if (Number.isNaN(num)) {
    return null;
  }
  return Math.abs(num) <= 1 ? num : num / 100;
}

function estimateGrams(record) {
  const preparedGrams = record.amountGram
    ? Number(record.amountGram)
    : record.spoonCount
      ? Number(record.spoonCount) * 5
      : 0;

  const percentage = parsePercentage(record.amountLabel);
  return preparedGrams * (percentage === null ? 1 : percentage);
}

function getNutrientStatus(params) {
  const period = params.period === "week" ? "week" : "day";
  const dateStr =
    params.date ||
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");

  const settingsResult = getSettings();
  const birthDate = settingsResult.settings["生年月日"];
  const absorptionRate =
    Number(settingsResult.settings["鉄吸収率"] || 10) / 100;

  if (!birthDate) {
    return { success: false, message: "生年月日が設定されていません" };
  }

  const months = getMonthsOld(birthDate, dateStr);
  const ageBand = getAgeBand(months);

  if (!ageBand) {
    return {
      success: false,
      message: "まだ補完食の対象月齢(5ヶ月)に達していません",
    };
  }

  const gaps = getNutrientTargetGaps(ageBand);
  if (!gaps) {
    return {
      success: false,
      message: "該当する月齢帯の摂取基準が見つかりません",
    };
  }

  const { start, end, days } = getDateRangeForPeriod(dateStr, period);

  const recordSheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  const { headerRow, rows: recentRows } = readRecordRowsSince(
    recordSheet,
    start,
  );
  const dateIndex = findHeaderIndex(headerRow, ["日時"]);
  const foodIndex = findHeaderIndex(headerRow, ["食材名"]);
  const gramIndex = findHeaderIndex(headerRow, ["グラム数"]);
  const spoonIndex = findHeaderIndex(headerRow, ["さじ杯数"]);
  const amountLabelIndex = findHeaderIndex(headerRow, ["量ラベル"]);
  const nutrientMap = getNutrientMap();

  const totals = {};
  NUTRIENT_DEFINITIONS.forEach((def) => {
    totals[def.key] = 0;
  });
  let unmeasuredCount = 0;
  const activeDates = new Set(); // 記録のある日(週の平均を出すための日数)
  const tz = Session.getScriptTimeZone();

  recentRows.forEach((row) => {
    const recordDate = new Date(row[dateIndex]);
    if (recordDate < start || recordDate >= end) {
      return;
    }
    activeDates.add(Utilities.formatDate(recordDate, tz, "yyyy-MM-dd"));

    const foodName = String(row[foodIndex] || "").trim();
    const grams = estimateGrams({
      amountGram: row[gramIndex],
      spoonCount: spoonIndex === -1 ? "" : row[spoonIndex],
      amountLabel: amountLabelIndex === -1 ? "" : row[amountLabelIndex],
    });

    if (!grams) {
      unmeasuredCount += 1;
      return;
    }

    const nutrientPer100g = nutrientMap[foodName];
    if (!nutrientPer100g) {
      return;
    }

    NUTRIENT_DEFINITIONS.forEach((def) => {
      totals[def.key] += (grams / 100) * nutrientPer100g[def.key];
    });
  });

  // 今週は「合計」ではなく、記録のある日の1日あたり平均で出す(例: 3日分の記録なら3日間の平均)。
  // 目標は1日あたりの値のまま比べる。
  const isWeek = period === "week";
  const activeDays = activeDates.size;
  const divisor = isWeek ? Math.max(activeDays, 1) : 1;

  const result = {
    success: true,
    period,
    ageBand,
    unmeasuredCount,
    activeDays,
    isAverage: isWeek,
  };

  NUTRIENT_DEFINITIONS.forEach((def) => {
    const gap = gaps[def.key];
    const rawTotal = def.usesAbsorptionRate
      ? totals[def.key] * absorptionRate
      : totals[def.key];
    const rawIntake = rawTotal / divisor;
    const intake = Math.round(rawIntake * 100) / 100;

    if (gap === null || gap === undefined) {
      result[def.key] = {
        label: def.label,
        unit: def.unit,
        intake,
        target: null,
        percentage: null,
      };
      return;
    }

    const target = gap; // 1日あたり
    result[def.key] = {
      label: def.label,
      unit: def.unit,
      intake,
      target: Math.round(target * 100) / 100,
      percentage: target > 0 ? Math.round((rawIntake / target) * 100) : null,
    };
  });

  return result;
}

function testEstimateGrams() {
  Logger.log(
    estimateGrams({ amountGram: 10, spoonCount: "", amountLabel: "80%" }),
  ); // → 8
  Logger.log(
    estimateGrams({ amountGram: "", spoonCount: 2, amountLabel: "50%" }),
  ); // → 5 (2杯×5g×50%)
  Logger.log(
    estimateGrams({ amountGram: 10, spoonCount: "", amountLabel: "普通" }),
  ); // → 10 (割合不明なので100%扱い)
}

function testGetNutrientStatus() {
  const result = getNutrientStatus({
    period: "day",
    date: Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      "yyyy-MM-dd",
    ),
  });
  Logger.log(JSON.stringify(result, null, 2));
}

const WRITE_ACTIONS = [
  "addRecord",
  "addRecords",
  "addFood",
  "addMasterFood",
  "addMixFood",
  "saveSetting",
];
const API_TOKEN = "2vN9mP8xR4wK7zL3jT1q"; // 例: 'babybites-9f3k2x'

function checkRateLimit() {
  const cache = CacheService.getScriptCache();
  const key = "request_count";
  const count = Number(cache.get(key) || 0);
  if (count > 60) {
    // 60秒間に60回まで
    throw new Error(
      "リクエストが多すぎます。しばらく待ってから再度お試しください。",
    );
  }
  cache.put(key, String(count + 1), 60);
}

function checkMasterConsistency() {
  const masterFoodNames = new Set(
    getDataRows(getOrCreateSheet(SHEET_NAMES.masterFoods, HEADERS.masterFoods))
      .map((row) => String(row[0] || "").trim())
      .filter(Boolean),
  );

  const nutrientFoodNames = new Set(
    getDataRows(getOrCreateSheet(SHEET_NAMES.nutrients, HEADERS.nutrients))
      .map((row) => String(row[0] || "").trim())
      .filter(Boolean),
  );

  const result = {
    masterVsNutrients: {
      inMasterNotInNutrients: [...masterFoodNames].filter(
        (name) => !nutrientFoodNames.has(name),
      ),
      inNutrientsNotInMaster: [...nutrientFoodNames].filter(
        (name) => !masterFoodNames.has(name),
      ),
    },
    unmatchedByLocation: [],
  };

  const checks = [
    {
      label: "調理法",
      sheetName: SHEET_NAMES.cookingMethods,
      headers: HEADERS.cookingMethods,
      nameHeaders: ["食材名", "食材", "材料"],
      splitComma: false,
    },
    {
      label: "注意点",
      sheetName: SHEET_NAMES.cautions,
      headers: HEADERS.cautions,
      nameHeaders: ["食材名", "食材", "材料"],
      splitComma: false,
    },
    {
      label: "インスタ記録(使用食材)",
      sheetName: SHEET_NAMES.instaRecords,
      headers: HEADERS.instaRecords,
      nameHeaders: ["使用食材"],
      splitComma: true,
    },
  ];

  checks.forEach(({ label, sheetName, headers, nameHeaders, splitComma }) => {
    const sheet = getOrCreateInfoSheet(sheetName, headers);
    const values = sheet.getDataRange().getValues();
    if (values.length < 2) {
      return;
    }
    const headerRow = values[0].map((h) => String(h || "").trim());
    const nameIndex = findHeaderIndex(headerRow, nameHeaders);
    if (nameIndex === -1) {
      return;
    }

    values.slice(1).forEach((row) => {
      const rawValue = String(row[nameIndex] || "").trim();
      if (!rawValue) {
        return;
      }
      const names = splitComma
        ? rawValue
            .split(",")
            .map((n) => n.trim())
            .filter(Boolean)
        : [rawValue];

      names.forEach((name) => {
        if (!masterFoodNames.has(name)) {
          result.unmatchedByLocation.push({ location: label, name });
        }
      });
    });
  });

  // レシピシートは列構成が確定しているので、使用食材列を突き合わせる
  const recipeSheet = getOrCreateSheet(SHEET_NAMES.recipes, HEADERS.recipes);
  const recipeValues = recipeSheet.getDataRange().getValues();
  if (recipeValues.length >= 2) {
    const headerRow = recipeValues[0].map((h) => String(h || "").trim());
    const nameIndex = findHeaderIndex(headerRow, ["使用食材"]);
    if (nameIndex !== -1) {
      recipeValues.slice(1).forEach((row) => {
        const rawValue = String(row[nameIndex] || "").trim();
        if (!rawValue) {
          return;
        }
        rawValue
          .split(",")
          .map((n) => n.trim())
          .filter(Boolean)
          .forEach((name) => {
            if (!masterFoodNames.has(name)) {
              result.unmatchedByLocation.push({
                location: "レシピ(使用食材)",
                name,
              });
            }
          });
      });
    }
  }

  return result;
}

function testCheckMasterConsistency() {
  Logger.log(JSON.stringify(checkMasterConsistency(), null, 2));
}

function getRecipes(params) {
  const week = params.week ? Number(params.week) : null;
  const day = params.day ? Number(params.day) : null;
  const keyword = String(params.keyword || "").trim();

  const sheet = getOrCreateSheet(SHEET_NAMES.recipes, HEADERS.recipes);
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return { success: true, records: [], availableWeeks: [] };
  }

  const headerRow = values[0].map((h) => String(h || "").trim());
  const dayIndex = findHeaderIndex(headerRow, ["日目"]);
  const mealIndex = findHeaderIndex(headerRow, ["食目"]);
  const nameIndex = findHeaderIndex(headerRow, ["レシピ名"]);
  const ingredientIndex = findHeaderIndex(headerRow, ["材料"]);
  const usedFoodsIndex = findHeaderIndex(headerRow, ["使用食材"]);

  const allRecords = values.slice(1).reduce((items, row) => {
    const recordDay = Number(row[dayIndex]);
    if (!recordDay) {
      return items;
    }
    const usedFoods =
      usedFoodsIndex === -1
        ? []
        : String(row[usedFoodsIndex] || "")
            .split(",")
            .map((food) => food.trim())
            .filter(Boolean);

    items.push({
      day: recordDay,
      week: Math.ceil(recordDay / 7),
      meal: mealIndex === -1 ? "" : String(row[mealIndex] || "").trim(),
      recipeName: nameIndex === -1 ? "" : String(row[nameIndex] || "").trim(),
      ingredients:
        ingredientIndex === -1 ? "" : String(row[ingredientIndex] || "").trim(),
      usedFoods,
    });
    return items;
  }, []);

  const availableWeeks = [...new Set(allRecords.map((r) => r.week))].sort(
    (a, b) => a - b,
  );

  const filtered = allRecords.filter((record) => {
    const matchesDay = day ? record.day === day : true;
    const matchesWeek = week ? record.week === week : true;
    const matchesKeyword = keyword
      ? record.recipeName.includes(keyword) ||
        record.ingredients.includes(keyword) ||
        record.usedFoods.includes(keyword)
      : true;
    return matchesDay && matchesWeek && matchesKeyword;
  });

  filtered.sort((a, b) => a.day - b.day || a.meal.localeCompare(b.meal, "ja"));

  return { success: true, records: filtered, availableWeeks };
}

// ---------------------------------------------------------------
// [追加 ①] 食材マスタに「食材名+カテゴリ」だけ追加
// 栄養素マスタには追加しない(栄養計算の対象外になるだけ)。
// すでに同じ食材(表記ゆれ含む)があれば追加せず、既存の名前を返す。
// ---------------------------------------------------------------
const MASTER_CATEGORIES = [
  "炭水化物",
  "野菜",
  "果物",
  "タンパク質",
  "乳製品",
  "ベビーフード",
  "その他",
];

function addMasterFood(params) {
  const name = String(params.name || "").trim();
  const category = String(params.category || "").trim();

  if (!name) {
    return { success: false, message: "name is required" };
  }
  if (!MASTER_CATEGORIES.includes(category)) {
    return { success: false, message: "invalid category" };
  }

  const sheet = getOrCreateSheet(SHEET_NAMES.masterFoods, HEADERS.masterFoods);
  const values = sheet.getDataRange().getValues();
  const headerRow = values[0].map((h) => String(h || "").trim());
  const nameIndex = findHeaderIndex(headerRow, [
    "食材名マスタ",
    "食材名",
    "食材",
  ]);
  const dateIndex = findHeaderIndex(headerRow, ["登録日"]);
  const categoryIndex = findHeaderIndex(headerRow, ["カテゴリ"]);

  if (nameIndex === -1) {
    return { success: false, message: "食材マスタの見出しが見つかりません" };
  }

  const normalized = normalizeFoodName(name);
  const existing = values
    .slice(1)
    .map((row) => String(row[nameIndex] || "").trim())
    .find(
      (existingName) =>
        existingName === name || normalizeFoodName(existingName) === normalized,
    );

  if (existing) {
    return { success: true, added: false, name: existing };
  }

  const newRow = new Array(Math.max(headerRow.length, 1)).fill("");
  newRow[nameIndex] = name;
  if (dateIndex !== -1) {
    newRow[dateIndex] = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      "yyyy/MM/dd",
    );
  }
  if (categoryIndex !== -1) {
    newRow[categoryIndex] = category;
  }
  sheet.appendRow(newRow);

  return { success: true, added: true, name, category };
}

// ---------------------------------------------------------------
// [追加 ③] 複数食材をまとめて記録
// params: date, mealType, reaction, memo(共通)
//         items = JSON文字列 [{foodName, amountLabel, amountGram, spoonCount}, ...]
// 「初回」はバッチ内の同じ食材が2つ以上あっても、最初の1件だけ true になる。
// ---------------------------------------------------------------
function addRecords(params) {
  let items;
  try {
    items = JSON.parse(params.items || "[]");
  } catch (e) {
    return { success: false, message: "items is not valid JSON" };
  }

  if (!Array.isArray(items) || items.length === 0) {
    return { success: false, message: "items is required" };
  }
  if (items.length > 20) {
    return { success: false, message: "too many items (max 20)" };
  }

  const sheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  const recordedNames = new Set(
    getDataRows(sheet).map((row) => String(row[1] || "").trim()),
  );

  const rows = [];
  const results = [];

  items.forEach((item) => {
    const foodName = String(item.foodName || "").trim();
    if (!foodName) {
      return;
    }
    const isFirstTime = !recordedNames.has(foodName);
    recordedNames.add(foodName);

    rows.push([
      params.date || "",
      foodName,
      item.amountLabel || "",
      item.amountGram || "",
      item.spoonCount || "",
      params.mealType || "",
      params.reaction || "",
      params.memo || "",
      isFirstTime,
    ]);
    results.push({ foodName, isFirstTime });
  });

  if (rows.length === 0) {
    return { success: false, message: "no valid items" };
  }

  const startRow = sheet.getLastRow() + 1;
  sheet
    .getRange(startRow, 1, rows.length, HEADERS.records.length)
    .setValues(rows);

  // 履歴(MRU)は入力順に更新 → 最後に入れた食材が一番上に来る
  results.forEach((result) => addFood({ foodName: result.foodName }));

  return {
    success: true,
    count: rows.length,
    results,
    firstTimeFoods: results.filter((r) => r.isFirstTime).map((r) => r.foodName),
  };
}

// ---------------------------------------------------------------
// [追加 ②] 1日ごとの摂取エネルギー推移
// params: days(7/14/30 など。最大60), date(基準日 yyyy-MM-dd。省略時は今日)
// 戻り値: days = [{ date, energy, target, recordCount }]
//   target は「必要エネルギー − 母乳エネルギー」(月齢帯は日ごとに判定)
//   生年月日が未設定、または補完食開始前の日は target = null
// ---------------------------------------------------------------
function getEnergyPer100gMap() {
  const sheet = getOrCreateSheet(SHEET_NAMES.nutrients, HEADERS.nutrients);
  const values = sheet.getDataRange().getValues();
  const map = {};
  if (values.length < 2) {
    return map;
  }
  const headerRow = values[0].map((h) => String(h || "").trim());
  const nameIndex = findHeaderIndex(headerRow, ["食材名マスタ", "食材名"]);
  const energyIndex = findHeaderIndex(headerRow, ["エネルギー"]);
  if (nameIndex === -1 || energyIndex === -1) {
    return map;
  }
  values.slice(1).forEach((row) => {
    const name = String(row[nameIndex] || "").trim();
    if (name) {
      map[name] = Number(row[energyIndex]) || 0;
    }
  });
  return map;
}

function getDailyEnergy(params) {
  const tz = Session.getScriptTimeZone();
  const days = Math.min(Math.max(Number(params.days) || 14, 1), 60);
  const baseStr =
    params.date || Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const baseDate = new Date(`${baseStr}T00:00:00`);

  const dateKeys = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() - i);
    dateKeys.push(Utilities.formatDate(d, tz, "yyyy-MM-dd"));
  }

  const birthDate = getSettings().settings["生年月日"];
  const gapsByBand = {};
  const targetFor = (dateKey) => {
    if (!birthDate) {
      return null;
    }
    const band = getAgeBand(getMonthsOld(birthDate, dateKey));
    if (!band) {
      return null;
    }
    if (!(band in gapsByBand)) {
      const gaps = getNutrientTargetGaps(band);
      gapsByBand[band] = gaps && gaps.energy !== undefined ? gaps.energy : null;
    }
    return gapsByBand[band];
  };

  const energyMap = getEnergyPer100gMap();
  const totals = {};
  const counts = {};
  const mealTotals = {};
  dateKeys.forEach((key) => {
    totals[key] = 0;
    counts[key] = 0;
    mealTotals[key] = { breakfast: 0, lunch: 0, snack: 0, dinner: 0, other: 0 };
  });

  const recordSheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  const rangeStart = new Date(`${dateKeys[0]}T00:00:00`);
  const { headerRow, rows: recentRows } = readRecordRowsSince(
    recordSheet,
    rangeStart,
  );

  if (recentRows.length >= 1) {
    const dateIndex = findHeaderIndex(headerRow, ["日時"]);
    const foodIndex = findHeaderIndex(headerRow, ["食材名"]);
    const gramIndex = findHeaderIndex(headerRow, ["グラム数"]);
    const spoonIndex = findHeaderIndex(headerRow, ["さじ杯数"]);
    const labelIndex = findHeaderIndex(headerRow, ["量ラベル"]);
    const mealIndex = findHeaderIndex(headerRow, ["食事区分"]);

    recentRows.forEach((row) => {
      const recordDate = new Date(row[dateIndex]);
      if (Number.isNaN(recordDate.getTime())) {
        return;
      }
      const key = Utilities.formatDate(recordDate, tz, "yyyy-MM-dd");
      if (!(key in totals)) {
        return;
      }
      counts[key] += 1;

      const foodName = String(row[foodIndex] || "").trim();
      if (!(foodName in energyMap)) {
        return;
      }
      const grams = estimateGrams({
        amountGram: row[gramIndex],
        spoonCount: spoonIndex === -1 ? "" : row[spoonIndex],
        amountLabel: labelIndex === -1 ? "" : row[labelIndex],
      });
      const kcal = (grams / 100) * energyMap[foodName];
      totals[key] += kcal;
      const meal = mealIndex === -1 ? "" : String(row[mealIndex] || "").trim();
      const mealKey =
        meal.indexOf("朝") !== -1
          ? "breakfast"
          : meal.indexOf("昼") !== -1
            ? "lunch"
            : meal.indexOf("おやつ") !== -1
              ? "snack"
              : meal.indexOf("夜") !== -1 || meal.indexOf("夕") !== -1
                ? "dinner"
                : "other";
      mealTotals[key][mealKey] += kcal;
    });
  }

  return {
    success: true,
    days: dateKeys.map((key) => {
      const target = targetFor(key);
      return {
        date: key,
        energy: Math.round(totals[key] * 10) / 10,
        target: target === null ? null : Math.round(target * 10) / 10,
        recordCount: counts[key],
        meals: {
          breakfast: Math.round(mealTotals[key].breakfast * 10) / 10,
          lunch: Math.round(mealTotals[key].lunch * 10) / 10,
          snack: Math.round(mealTotals[key].snack * 10) / 10,
          dinner: Math.round(mealTotals[key].dinner * 10) / 10,
          other: Math.round(mealTotals[key].other * 10) / 10,
        },
      };
    }),
  };
}

function testGetDailyEnergy() {
  Logger.log(JSON.stringify(getDailyEnergy({ days: 7 }), null, 2));
}

function showConsistency() {
  Logger.log(JSON.stringify(checkMasterConsistency(), null, 2));
}

// ---------------------------------------------------------------
// ミックス食材の登録
// params: name(ミックス名), category(カテゴリ),
//         items = JSON文字列 [{ name, grams, category? }, ...]  ← category は食材マスタにない食材のときだけ使う
//         totalGrams = 完成後の総量(g)。省略したら材料のグラム数の合計を使う
// 処理:
//   1. 材料の栄養素を (グラム/100 × 100gあたり栄養素) で足し合わせ、総量で割って「100gあたり」にする
//   2. 食材マスタ(名前+カテゴリ)と栄養素マスタ(100gあたりの値)にミックスを登録する
//   3. 食材マスタにない材料は、新規食材として食材マスタに追加する
//   4. 栄養素マスタにない材料は、栄養0として計算し(重さには含める)、missingNutrients で返す
// すでに栄養素マスタに同名の食材がある場合は登録せずエラーにする。
// ---------------------------------------------------------------
function addMixFood(params) {
  const name = String(params.name || "").trim();
  const category = String(params.category || "").trim();

  if (!name) {
    return { success: false, message: "ミックスの名前を入力してください" };
  }
  if (!MASTER_CATEGORIES.includes(category)) {
    return { success: false, message: "invalid category" };
  }

  let items;
  try {
    items = JSON.parse(params.items || "[]");
  } catch (e) {
    return { success: false, message: "items is not valid JSON" };
  }
  if (!Array.isArray(items) || items.length < 2) {
    return { success: false, message: "材料を2つ以上入力してください" };
  }
  if (items.length > 20) {
    return { success: false, message: "材料が多すぎます(最大20)" };
  }

  const ingredients = items.map((item) => ({
    name: String(item.name || "").trim(),
    grams: Number(item.grams),
    category: String(item.category || "").trim(),
  }));
  if (ingredients.some((i) => !i.name || !(i.grams > 0))) {
    return {
      success: false,
      message: "材料の名前とグラム数(0より大きい数)を入力してください",
    };
  }
  if (new Set(ingredients.map((i) => i.name)).size !== ingredients.length) {
    return {
      success: false,
      message: "同じ食材が複数あります。1つにまとめてください",
    };
  }

  const nutrientSheet = getOrCreateSheet(
    SHEET_NAMES.nutrients,
    HEADERS.nutrients,
  );
  const nutrientMap = getNutrientMap();
  if (name in nutrientMap) {
    return {
      success: false,
      message: `「${name}」はすでに栄養素マスタにあります。別の名前にしてください`,
    };
  }

  // 合計を計算
  const totals = {};
  NUTRIENT_DEFINITIONS.forEach((def) => {
    totals[def.key] = 0;
  });
  let ingredientGrams = 0;
  const missingNutrients = [];

  ingredients.forEach((ingredient) => {
    ingredientGrams += ingredient.grams;
    const per100 = nutrientMap[ingredient.name];
    if (!per100) {
      missingNutrients.push(ingredient.name);
      return;
    }
    NUTRIENT_DEFINITIONS.forEach((def) => {
      totals[def.key] += (ingredient.grams / 100) * per100[def.key];
    });
  });

  // 総量が入力されていれば、材料のグラム数の合計ではなく、その総量で割る
  const hasTotalInput =
    params.totalGrams !== undefined && String(params.totalGrams).trim() !== "";
  const totalGrams = hasTotalInput
    ? Number(params.totalGrams)
    : ingredientGrams;
  if (!(totalGrams > 0)) {
    return { success: false, message: "総量は0より大きい数を入力してください" };
  }

  const per100g = {};
  NUTRIENT_DEFINITIONS.forEach((def) => {
    per100g[def.key] =
      Math.round((totals[def.key] / totalGrams) * 100 * 100) / 100;
  });

  // 食材マスタ: 食材マスタにない材料(新規食材)とミックス本体を追加
  const masterNames = new Set(getFoodMaster().foods.map((food) => food.name));
  const newIngredients = [];
  ingredients.forEach((ingredient) => {
    if (masterNames.has(ingredient.name)) {
      return;
    }
    const result = addMasterFood({
      name: ingredient.name,
      category: MASTER_CATEGORIES.includes(ingredient.category)
        ? ingredient.category
        : "その他",
    });
    if (result.success && result.added) {
      newIngredients.push(ingredient.name);
    }
  });
  addMasterFood({ name, category });

  // 栄養素マスタ: ミックスの100gあたりを追加
  const headerRow = nutrientSheet
    .getRange(1, 1, 1, nutrientSheet.getLastColumn())
    .getValues()[0]
    .map((h) => String(h || "").trim());
  const newRow = new Array(headerRow.length).fill("");
  const nameIndex = findHeaderIndex(headerRow, ["食材名マスタ", "食材名"]);
  const sourceIndex = findHeaderIndex(headerRow, ["出典"]);
  newRow[nameIndex] = name;
  NUTRIENT_DEFINITIONS.forEach((def) => {
    const index = findHeaderIndex(headerRow, [def.masterHeader]);
    if (index !== -1) {
      newRow[index] = per100g[def.key];
    }
  });
  if (sourceIndex !== -1) {
    newRow[sourceIndex] =
      `ミックス: ${ingredients.map((i) => `${i.name}${i.grams}g`).join("+")}${hasTotalInput ? ` → 総量${totalGrams}g` : ""}`;
  }
  nutrientSheet.appendRow(newRow);

  return {
    success: true,
    name,
    category,
    totalGrams,
    ingredientGrams,
    per100g,
    missingNutrients,
    newIngredients,
  };
}

// ---------------------------------------------------------------
// 進め方(シート名「進め方」: テーマ / 内容 / 参照元URL / 種別)
// 「参照元URL」列に「21日目1食目」「56日目2食目/57日目2食目」のような日目が書いてあれば、
// その日目から週を求める(複数あれば一番早い日目)。http で始まる値はリンクとして扱う。
// params: week(その週のものだけ), keyword(テーマ・内容・参照元・種別から検索)
// ---------------------------------------------------------------
function getTips(params) {
  const week = params.week ? Number(params.week) : null;
  const keyword = String(params.keyword || "").trim();

  const sheet = getOrCreateSheet(SHEET_NAMES.tips, HEADERS.tips);
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return { success: true, records: [], availableWeeks: [] };
  }

  const headerRow = values[0].map((h) => String(h || "").trim());
  const themeIndex = findHeaderIndex(headerRow, ["テーマ"]);
  const contentIndex = findHeaderIndex(headerRow, ["内容"]);
  const sourceIndex = findHeaderIndex(headerRow, ["参照元"]);
  const kindIndex = findHeaderIndex(headerRow, ["種別"]);

  const cell = (row, index) =>
    index === -1 ? "" : String(row[index] || "").trim();

  const allRecords = values.slice(1).reduce((items, row) => {
    const theme = cell(row, themeIndex);
    const content = cell(row, contentIndex);
    if (!theme && !content) {
      return items;
    }
    const source = cell(row, sourceIndex);
    const days = (source.match(/(\d+)\s*日目/g) || []).map((m) =>
      Number(m.replace(/\D/g, "")),
    );
    const day = days.length > 0 ? Math.min(...days) : null;

    items.push({
      theme,
      content,
      source,
      url: /^https?:\/\//.test(source) ? source : "",
      kind: cell(row, kindIndex),
      day,
      week: day ? Math.ceil(day / 7) : null,
    });
    return items;
  }, []);

  const availableWeeks = [
    ...new Set(allRecords.map((r) => r.week).filter((w) => w !== null)),
  ].sort((a, b) => a - b);

  const filtered = allRecords.filter((record) => {
    const matchesWeek = week ? record.week === week : true;
    const matchesKeyword = keyword
      ? [record.theme, record.content, record.source, record.kind].some(
          (text) => text.includes(keyword),
        )
      : true;
    return matchesWeek && matchesKeyword;
  });

  // 日目の早い順(日目がないものは最後)
  filtered.sort(
    (a, b) =>
      (a.day === null ? Infinity : a.day) - (b.day === null ? Infinity : b.day),
  );

  return { success: true, records: filtered, availableWeeks };
}

// 食材ごとの「自分の記録で食べたか」「インスタで紹介されたか」を返す(食材チェック画面用)
function getFoodCoverage() {
  const master = getFoodMaster().foods;
  const tz = Session.getScriptTimeZone();

  // 自分の記録: 食材名 -> { count, firstDate }
  const eaten = {};
  const recordSheet = getOrCreateSheet(SHEET_NAMES.records, HEADERS.records);
  getDataRows(recordSheet).forEach((row) => {
    const key = normalizeFoodName(row[1]);
    if (!key) return;
    const date =
      row[0] instanceof Date
        ? Utilities.formatDate(row[0], tz, "yyyy-MM-dd")
        : String(row[0] || "").slice(0, 10);
    if (!eaten[key]) eaten[key] = { count: 0, firstDate: "" };
    eaten[key].count += 1;
    if (date && (!eaten[key].firstDate || date < eaten[key].firstDate))
      eaten[key].firstDate = date;
  });

  // インスタ: 食材名 -> 紹介された日目の一覧
  const insta = {};
  const instaNames = {};
  const instaSheet = getOrCreateSheet(
    SHEET_NAMES.instaRecords,
    HEADERS.instaRecords,
  );
  const values = instaSheet.getDataRange().getValues();
  if (values.length > 1) {
    const header = values[0].map((h) => String(h || "").trim());
    const dayIndex = findHeaderIndex(header, ["日目"]);
    const usedIndex = findHeaderIndex(header, ["使用食材"]);
    if (dayIndex !== -1 && usedIndex !== -1) {
      values.slice(1).forEach((row) => {
        const day = Number(row[dayIndex]);
        if (!day) return;
        String(row[usedIndex] || "")
          .split(/[,、，]/)
          .forEach((raw) => {
            const key = normalizeFoodName(raw);
            if (!key) return;
            instaNames[key] = String(raw).trim();
            if (!insta[key]) insta[key] = [];
            if (insta[key].indexOf(day) === -1) insta[key].push(day);
          });
      });
    }
  }

  const masterKeys = {};
  master.forEach((food) => {
    masterKeys[normalizeFoodName(food.name)] = true;
  });
  const foods = master
    .filter((food) => {
      // 使用しない食材は、食べた記録があるときだけ表示する
      return (
        food.category !== RETIRED_CATEGORY ||
        !!eaten[normalizeFoodName(food.name)]
      );
    })
    .map((food) => {
      const key = normalizeFoodName(food.name);
      masterKeys[key] = true;
      const mine = eaten[key];
      const days = (insta[key] || []).slice().sort((a, b) => a - b);
      return {
        name: food.name,
        category: food.category,
        eaten: !!mine,
        count: mine ? mine.count : 0,
        firstDate: mine ? mine.firstDate : "",
        instaDays: days,
      };
    });

  // マスタにない名前(表記ゆれの確認用)
  const instaOnly = Object.keys(insta)
    .filter((k) => !masterKeys[k])
    .map((k) => ({
      name: instaNames[k],
      instaDays: insta[k].sort((a, b) => a - b),
      eaten: !!eaten[k],
    }));
  const recordOnly = Object.keys(eaten).filter(
    (k) => !masterKeys[k] && !insta[k],
  ).length;

  return { success: true, foods, instaOnly, recordOnlyCount: recordOnly };
}
