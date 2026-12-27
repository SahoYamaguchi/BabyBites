import "./nav.js";
import { addMixFood, getFoodMaster } from "./api.js";

const CATEGORIES = [
  "炭水化物",
  "野菜",
  "果物",
  "タンパク質",
  "乳製品",
  "ベビーフード",
  "その他",
];

const form = document.querySelector("#mix-form");
const nameInput = document.querySelector("#mix-name");
const categorySelect = document.querySelector("#mix-category");
const rowsEl = document.querySelector("#mix-rows");
const addRowButton = document.querySelector("#mix-add-row");
const optionsEl = document.querySelector("#mix-food-options");
const statusEl = document.querySelector("#mix-status");
const submitButton = document.querySelector("#mix-submit");
const totalInput = document.querySelector("#mix-total");
const sumNote = document.querySelector("#mix-sum-note");

let masterFoods = new Map(); // 食材名 -> { category, hasNutrients }
let rows = [newRow(), newRow()];

function newRow() {
  return { name: "", gram: "", category: "その他" };
}

function showStatus(message, type = "info") {
  statusEl.textContent = message;
  statusEl.className = `status-message ${type}`;
}

function escapeText(value) {
  return String(value ?? "");
}

// 行ごとの注意書き(マスタにない食材 / 栄養データがない食材)
function updateSumNote() {
  const sum = rows.reduce(
    (total, row) => total + (Number(row.gram) > 0 ? Number(row.gram) : 0),
    0,
  );
  sumNote.textContent = `材料の合計: ${Math.round(sum * 10) / 10}g`;
}

function describeRow(row) {
  const name = row.name.trim();
  if (!name) {
    return { text: "", isNew: false };
  }
  const food = masterFoods.get(name);
  if (!food) {
    return {
      text: "新しい食材として食材マスタに追加します(栄養データなし → 栄養0として計算)",
      isNew: true,
    };
  }
  if (!food.hasNutrients) {
    return {
      text: "栄養データがないため、栄養0として計算します",
      isNew: false,
    };
  }
  return { text: "", isNew: false };
}

function renderRows() {
  rowsEl.innerHTML = "";

  rows.forEach((row, index) => {
    const card = document.createElement("div");
    card.className = "item-row";

    const line = document.createElement("div");
    line.className = "item-line";

    const nameField = document.createElement("input");
    nameField.type = "text";
    nameField.className = "mix-name-input";
    nameField.placeholder = "食材名";
    nameField.setAttribute("list", "mix-food-options");
    nameField.setAttribute("aria-label", `${index + 1}つ目の材料の名前`);
    nameField.autocomplete = "off";
    nameField.value = row.name;

    const gramWrap = document.createElement("label");
    gramWrap.className = "unit-field";
    const gramInput = document.createElement("input");
    gramInput.type = "number";
    gramInput.inputMode = "decimal";
    gramInput.min = "0";
    gramInput.step = "any";
    gramInput.placeholder = "量";
    gramInput.setAttribute("aria-label", `${index + 1}つ目の材料のグラム数`);
    gramInput.value = row.gram;
    gramWrap.append(gramInput, "g");

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "item-icon-button";
    removeButton.setAttribute("aria-label", `${index + 1}つ目の材料を外す`);
    removeButton.textContent = "×";
    removeButton.addEventListener("click", () => {
      rows.splice(index, 1);
      if (rows.length === 0) {
        rows.push(newRow());
      }
      renderRows();
    });

    line.append(nameField, gramWrap, removeButton);

    // マスタにない名前のときだけ、カテゴリを選べるようにする
    const noteLine = document.createElement("div");
    noteLine.className = "mix-row-note";
    const note = document.createElement("span");
    note.className = "helper-text";
    const rowCategory = document.createElement("select");
    rowCategory.className = "mix-row-category";
    rowCategory.setAttribute("aria-label", `${index + 1}つ目の材料のカテゴリ`);
    CATEGORIES.forEach((category) =>
      rowCategory.append(new Option(category, category)),
    );
    rowCategory.value = row.category;
    rowCategory.addEventListener("change", () => {
      row.category = rowCategory.value;
    });
    noteLine.append(note, rowCategory);

    const updateNote = () => {
      const { text, isNew } = describeRow(row);
      note.textContent = text;
      rowCategory.hidden = !isNew;
      noteLine.hidden = !text;
    };

    nameField.addEventListener("input", () => {
      row.name = nameField.value;
      updateNote();
    });
    gramInput.addEventListener("input", () => {
      row.gram = gramInput.value.trim();
      updateSumNote();
    });
    updateNote();

    card.append(line, noteLine);
    rowsEl.append(card);
  });
  updateSumNote();
}

addRowButton.addEventListener("click", () => {
  rows.push(newRow());
  renderRows();
});

async function loadMaster() {
  try {
    const data = await getFoodMaster();
    masterFoods = new Map();
    (Array.isArray(data.foods) ? data.foods : []).forEach((food) => {
      if (food.category === "使用しない") {
        return; // 使用しない食材は材料の候補に出さない
      }
      masterFoods.set(food.name, {
        category: food.category,
        hasNutrients: food.hasNutrients !== false,
      });
    });
    optionsEl.innerHTML = "";
    masterFoods.forEach((_, name) => {
      const option = document.createElement("option");
      option.value = name;
      optionsEl.append(option);
    });
    renderRows();
  } catch (error) {
    console.warn(error);
    showStatus(
      "食材の一覧を取得できませんでした。材料は手入力できますが、栄養データの有無は表示されません。",
      "error",
    );
  }
}

function formatPer100(per100g) {
  const labels = {
    energy: "エネルギー",
    iron: "鉄",
    protein: "たんぱく質",
    zinc: "亜鉛",
    calcium: "カルシウム",
    vitaminD: "ビタミンD",
    vitaminC: "ビタミンC",
  };
  return Object.entries(labels)
    .filter(([key]) => per100g && per100g[key] !== undefined)
    .map(([key, label]) => `${label} ${per100g[key]}`)
    .join(" / ");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = nameInput.value.trim();
  const filled = rows.filter((row) => row.name.trim() || row.gram);

  if (!name) {
    showStatus("ミックスの名前を入力してください。", "error");
    return;
  }
  if (filled.length < 2) {
    showStatus("材料を2つ以上入力してください。", "error");
    return;
  }
  const incomplete = filled.find(
    (row) => !row.name.trim() || !(Number(row.gram) > 0),
  );
  if (incomplete) {
    showStatus(
      "材料の名前とグラム数(0より大きい数)を入力してください。",
      "error",
    );
    return;
  }
  const names = filled.map((row) => row.name.trim());
  if (new Set(names).size !== names.length) {
    showStatus("同じ食材が複数あります。1つにまとめてください。", "error");
    return;
  }

  const totalText = totalInput.value.trim();
  if (totalText !== "" && !(Number(totalText) > 0)) {
    showStatus(
      "完成後の総量は0より大きい数を入力してください(空欄でも構いません)。",
      "error",
    );
    return;
  }

  const items = filled.map((row) => {
    const itemName = row.name.trim();
    return {
      name: itemName,
      grams: Number(row.gram),
      ...(masterFoods.has(itemName) ? {} : { category: row.category }),
    };
  });

  try {
    submitButton.disabled = true;
    showStatus("登録しています...", "info");
    const data = await addMixFood({
      name,
      category: categorySelect.value,
      items: JSON.stringify(items),
      totalGrams: totalText,
    });

    const notes = [];
    if (data.missingNutrients && data.missingNutrients.length > 0) {
      notes.push(
        `栄養データがない食材(${data.missingNutrients.join("、")})は栄養0として計算しています。`,
      );
    }
    if (data.newIngredients && data.newIngredients.length > 0) {
      notes.push(`新しい食材として追加: ${data.newIngredients.join("、")}`);
    }
    showStatus(
      `「${data.name}」を登録しました(総量${data.totalGrams}g で割って計算)。100gあたり: ${formatPer100(data.per100g)}。${notes.join(" ")}`,
      "success",
    );

    form.reset();
    rows = [newRow(), newRow()];
    await loadMaster();
  } catch (error) {
    console.warn(error);
    showStatus(
      "登録に失敗しました。名前がすでに登録されている可能性があります。栄養素マスタを確認してください。",
      "error",
    );
  } finally {
    submitButton.disabled = false;
  }
});

renderRows();
loadMaster();
