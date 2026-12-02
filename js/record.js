import {
  addMasterFood,
  addRecords,
  getFoodList,
  getFoodMaster,
} from "./api.js";

const CATEGORY_ORDER = [
  "炭水化物",
  "野菜",
  "果物",
  "タンパク質",
  "乳製品",
  "ベビーフード",
  "その他",
];

const selectedItemsEl = document.querySelector("#selected-items");
const openFoodSearchButton = document.querySelector("#open-food-search-button");
const openFoodHistoryButton = document.querySelector(
  "#open-food-history-button",
);
const form = document.querySelector("#record-form");
const mealTypeInput = document.querySelector("#meal-type");
const mealTypeButtons = document.querySelectorAll(".meal-type-button");
const reactionInput = document.querySelector("#reaction");
const reactionButtons = document.querySelectorAll(".reaction-button");
const dateTimeInput = document.querySelector("#date-time");
const memoInput = document.querySelector("#memo");
const statusMessage = document.querySelector("#status-message");
const submitButton = document.querySelector("#submit-button");

const foodSearchModal = document.querySelector("#food-search-modal");
const foodSearchModalClose = document.querySelector("#food-search-modal-close");
const foodSearchModalInput = document.querySelector("#food-search-modal-input");
const foodSearchModalList = document.querySelector("#food-search-modal-list");
const foodSearchModalDone = document.querySelector("#food-search-modal-done");

const foodHistoryModal = document.querySelector("#food-history-modal");
const foodHistoryModalClose = document.querySelector(
  "#food-history-modal-close",
);
const foodHistoryModalInput = document.querySelector(
  "#food-history-modal-input",
);
const foodHistoryModalList = document.querySelector("#food-history-modal-list");
const foodHistoryModalDone = document.querySelector("#food-history-modal-done");

const quickAddDetails = document.querySelector("#quick-add");
const quickAddName = document.querySelector("#quick-add-name");
const quickAddCategory = document.querySelector("#quick-add-category");
const quickAddButton = document.querySelector("#quick-add-button");
const quickAddStatus = document.querySelector("#quick-add-status");

let recordedFoods = []; // これまで記録した食材(履歴モーダル用)
let selectedItems = []; // [{ foodName, portions: [{ gram, ratio(0〜100の数字の文字列) }] }] まとめて記録する食材
// 1つの食材に複数の「量×割合」を入力できる(例: 50gの50% と 30gの100%)。記録するときに合計グラムへ変換する。
let selectedMealType = "";
let selectedReaction = "";
let messageTimer;

let foodMaster = []; // [{ name, category, displayGroup }] (食材を探すモーダル用)
let foodMasterLoaded = false;
let modalSearchTerm = "";
let historySearchTerm = "";
let concentrationPickerGroup = null; // { displayGroup, category, names } (お粥などの濃度選択中に使う)

function formatDateTimeLocal(date = new Date()) {
  const offsetDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000,
  );
  return offsetDate.toISOString().slice(0, 16);
}

function showMessage(message, type = "info", autoHide = false) {
  window.clearTimeout(messageTimer);
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;

  if (autoHide) {
    messageTimer = window.setTimeout(() => {
      statusMessage.textContent = "";
      statusMessage.className = "status-message";
    }, 4000);
  }
}

function normalizeFoods(foodList) {
  return [
    ...new Set(foodList.map((food) => String(food).trim()).filter(Boolean)),
  ];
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

function hasItem(foodName) {
  return selectedItems.some((item) => item.foodName === foodName);
}

function renderSelectedItems() {
  selectedItemsEl.innerHTML = "";

  if (selectedItems.length === 0) {
    const empty = document.createElement("p");
    empty.className = "food-info-empty";
    empty.textContent = "食材が選ばれていません。";
    selectedItemsEl.append(empty);
    return;
  }

  selectedItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = "item-row";

    const totalEl = document.createElement("p");
    totalEl.className = "helper-text portion-total";

    // 1行に「食材名 | g | % | ＋ | ×」を並べる。割合を追加したときは、量の行だけが下に増える。
    item.portions.forEach((portion, index) => {
      const line = document.createElement("div");
      line.className = "item-line";

      const name = document.createElement("strong");
      name.className = "item-name";
      if (index === 0) {
        name.textContent = item.foodName;
        name.title = item.foodName;
      }

      const gramWrap = document.createElement("label");
      gramWrap.className = "unit-field";
      const gramInput = document.createElement("input");
      gramInput.type = "number";
      gramInput.inputMode = "decimal";
      gramInput.min = "0";
      gramInput.step = "any";
      gramInput.placeholder = "量";
      gramInput.setAttribute("aria-label", `${item.foodName}のグラム数`);
      gramInput.value = portion.gram;
      gramInput.addEventListener("input", () => {
        portion.gram = gramInput.value.trim();
        updateItemTotal(item, totalEl);
      });
      gramWrap.append(gramInput, "g");

      // 食べた割合は自由入力(0〜100の数字。空欄なら100%扱い)
      const ratioWrap = document.createElement("label");
      ratioWrap.className = "unit-field";
      const ratioInput = document.createElement("input");
      ratioInput.type = "number";
      ratioInput.inputMode = "decimal";
      ratioInput.min = "0";
      ratioInput.max = "100";
      ratioInput.step = "any";
      ratioInput.placeholder = "100";
      ratioInput.setAttribute("aria-label", `${item.foodName}の食べた割合(%)`);
      ratioInput.value = portion.ratio;
      ratioWrap.append(ratioInput, "%");

      // 割合の候補: すでに入力した「別の食材(別の量)」の割合を、タップで入れられるようにする。
      // 入力欄を触っている間だけ表示し、一度入力した割合を保存はしない。
      const suggestEl = document.createElement("div");
      suggestEl.className = "ratio-suggest";
      suggestEl.hidden = true;
      const updateSuggest = () => {
        const own = ratioInput.value.trim();
        const values = [
          ...new Set(
            selectedItems
              .flatMap((other) =>
                other.portions.filter((p) => p !== portion).map((p) => p.ratio),
              )
              .filter((value) => value !== "" && value !== own),
          ),
        ];
        suggestEl.innerHTML = "";
        values.forEach((value) => {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "ratio-chip";
          chip.textContent = `${value}%`;
          chip.addEventListener("mousedown", (event) => event.preventDefault()); // 入力欄のフォーカスを外さない
          chip.addEventListener("click", () => {
            ratioInput.value = value;
            portion.ratio = value;
            updateItemTotal(item, totalEl);
            updateSuggest();
          });
          suggestEl.append(chip);
        });
        suggestEl.hidden = values.length === 0;
      };
      ratioInput.addEventListener("input", () => {
        portion.ratio = ratioInput.value.trim();
        updateItemTotal(item, totalEl);
        updateSuggest();
      });
      ratioInput.addEventListener("focus", updateSuggest);
      ratioInput.addEventListener("blur", () =>
        window.setTimeout(() => {
          suggestEl.hidden = true;
        }, 250),
      );

      line.append(name, gramWrap, ratioWrap);

      const lastPortion = index === item.portions.length - 1;
      if (lastPortion) {
        const addPortionButton = document.createElement("button");
        addPortionButton.type = "button";
        addPortionButton.className = "item-icon-button";
        addPortionButton.setAttribute(
          "aria-label",
          `${item.foodName}に別の割合を追加(例: 50gの50% と 30gの100%)`,
        );
        addPortionButton.title = "別の割合を追加";
        addPortionButton.textContent = "＋";
        addPortionButton.addEventListener("click", () => {
          item.portions.push(newPortion());
          renderSelectedItems();
        });
        line.append(addPortionButton);
      }

      // ×: 1行目は食材ごと外す。2行目以降は、その量だけ外す。
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "item-icon-button";
      if (index === 0) {
        removeButton.setAttribute("aria-label", `${item.foodName}を外す`);
        removeButton.addEventListener("click", () => removeItem(item.foodName));
      } else {
        removeButton.setAttribute(
          "aria-label",
          `${item.foodName}の${index + 1}つ目の量を外す`,
        );
        removeButton.addEventListener("click", () => {
          item.portions.splice(index, 1);
          renderSelectedItems();
        });
      }
      removeButton.textContent = "×";
      line.append(removeButton);

      row.append(line, suggestEl);
    });

    updateItemTotal(item, totalEl);
    row.append(totalEl);
    selectedItemsEl.append(row);
  });
}

function newPortion() {
  return { gram: "", ratio: "100" };
}

// 1つの「量×割合」を実際に食べたグラム数にする。量が未入力なら null。
function portionGrams(portion) {
  const base = portion.gram ? Number(portion.gram) : null;
  if (base === null || Number.isNaN(base)) {
    return null;
  }
  const ratio = portion.ratio === "" ? 100 : Number(portion.ratio);
  return base * (ratio / 100);
}

function roundGrams(value) {
  return Math.round(value * 10) / 10;
}

// 複数の量があるときだけ、合計グラムを表示する
function updateItemTotal(item, totalEl) {
  if (item.portions.length < 2) {
    totalEl.textContent = "";
    return;
  }
  const values = item.portions.map(portionGrams).filter((v) => v !== null);
  const total = values.reduce((sum, v) => sum + v, 0);
  totalEl.textContent =
    values.length > 0 ? `合計 ${roundGrams(total)}g として記録されます。` : "";
}

function addItem(foodName) {
  if (!foodName || hasItem(foodName)) {
    return;
  }
  selectedItems.push({ foodName, portions: [newPortion()] });
  renderSelectedItems();
}

function removeItem(foodName) {
  selectedItems = selectedItems.filter((item) => item.foodName !== foodName);
  renderSelectedItems();
}

// 選んだ食材を記録リストに追加する(追加済みなら何もしない)
function selectFood(foodName) {
  addItem(foodName);
}

// 選んだ食材の表示グループに複数の食材名(お粥の濃度違いなど)がある場合は、
// 「食材を探す」モーダルを濃度選択画面として開く。なければそのまま追加する。
function handleFoodSelection(foodName) {
  const entry = foodMaster.find((food) => food.name === foodName);

  if (entry) {
    const groupNames = foodMaster
      .filter((food) => food.displayGroup === entry.displayGroup)
      .map((food) => food.name);

    if (groupNames.length > 1) {
      concentrationPickerGroup = {
        displayGroup: entry.displayGroup,
        names: groupNames,
      };
      modalSearchTerm = "";
      foodSearchModalInput.value = "";
      foodSearchModal.hidden = false;
      renderFoodSearchModalList();
      return;
    }
  }

  selectFood(foodName);
}

// 食事区分を選んだら、日時の「時刻」だけをプリセットにする(日付はそのまま)。おやつは変更しない。
const MEAL_TIME_PRESETS = {
  朝ごはん: "08:00",
  昼ごはん: "12:30",
  夜ごはん: "18:00",
};

function applyMealTimePreset(mealType) {
  const time = MEAL_TIME_PRESETS[mealType];
  if (!time) {
    return;
  }
  const datePart = (dateTimeInput.value || formatDateTimeLocal()).slice(0, 10);
  dateTimeInput.value = `${datePart}T${time}`;
}

function renderMealTypes() {
  mealTypeInput.value = selectedMealType;
  mealTypeButtons.forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.mealType === selectedMealType),
    );
  });
}

function renderReactions() {
  reactionInput.value = selectedReaction;
  reactionButtons.forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.reaction === selectedReaction),
    );
  });
}

function resetForm() {
  form.reset();
  selectedItems = [];
  selectedMealType = "";
  selectedReaction = "";
  dateTimeInput.value = formatDateTimeLocal();
  renderSelectedItems();
  renderMealTypes();
  renderReactions();
}

mealTypeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const mealType = button.dataset.mealType;
    selectedMealType = selectedMealType === mealType ? "" : mealType;
    applyMealTimePreset(selectedMealType);
    renderMealTypes();
  });
});

reactionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const reaction = button.dataset.reaction;
    selectedReaction = selectedReaction === reaction ? "" : reaction;
    renderReactions();
  });
});

// ----- 履歴モーダル(これまで記録した食材) -----

function getFilteredRecordedFoods() {
  if (!historySearchTerm) {
    return recordedFoods;
  }
  return recordedFoods.filter((food) => food.includes(historySearchTerm));
}

function renderFoodHistoryModalList() {
  const filtered = getFilteredRecordedFoods();
  foodHistoryModalList.innerHTML = "";

  if (filtered.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "food-info-empty";
    emptyMessage.textContent = "該当する食材が見つかりません。";
    foodHistoryModalList.append(emptyMessage);
    return;
  }

  // 履歴の食材は具体的な食材名(例: 10倍粥)なので、濃度選択を挟まず、そのまま追加/解除する。
  // 複数選べるように、選んでもモーダルは閉じない(「完了」か×で閉じる)。
  filtered.forEach((food) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "food-button";
    button.textContent = food;
    button.setAttribute("aria-pressed", String(hasItem(food)));
    button.addEventListener("click", () => {
      if (hasItem(food)) {
        removeItem(food);
      } else {
        addItem(food);
      }
      button.setAttribute("aria-pressed", String(hasItem(food)));
      refreshHistoryDone();
    });
    foodHistoryModalList.append(button);
  });
  refreshHistoryDone();
}

function refreshHistoryDone() {
  foodHistoryModalDone.textContent =
    selectedItems.length > 0 ? `完了(${selectedItems.length}件選択中)` : "完了";
}

async function loadRecordedFoodsIfNeeded() {
  foodHistoryModalList.innerHTML = `<p class="food-info-loading">履歴を読み込んでいます...</p>`;

  try {
    const data = await getFoodList();
    recordedFoods = normalizeFoods(Array.isArray(data.foods) ? data.foods : []);
    renderFoodHistoryModalList();
  } catch (error) {
    console.warn(error);
    foodHistoryModalList.innerHTML = `<p class="food-info-empty">履歴の取得に失敗しました。時間をおいて再度お試しください。</p>`;
  }
}

function openFoodHistoryModal() {
  foodHistoryModal.hidden = false;
  historySearchTerm = "";
  foodHistoryModalInput.value = "";
  loadRecordedFoodsIfNeeded();
  window.setTimeout(() => foodHistoryModalInput.focus(), 0);
}

function closeFoodHistoryModal() {
  foodHistoryModal.hidden = true;
}

openFoodHistoryButton.addEventListener("click", openFoodHistoryModal);
foodHistoryModalClose.addEventListener("click", closeFoodHistoryModal);
foodHistoryModalDone.addEventListener("click", closeFoodHistoryModal);
foodHistoryModal.addEventListener("click", (event) => {
  if (event.target === foodHistoryModal) {
    closeFoodHistoryModal();
  }
});
foodHistoryModalInput.addEventListener("input", () => {
  historySearchTerm = foodHistoryModalInput.value.trim();
  renderFoodHistoryModalList();
});

// ----- 食材マスタ検索モーダル(全部の食材) -----

function normalizeFoodMaster(list) {
  const seen = new Set();
  return list.reduce((items, food) => {
    const name = String(food?.name || "").trim();
    if (!name || seen.has(name)) {
      return items;
    }
    seen.add(name);
    const category = String(food?.category || "").trim() || "その他";
    const displayGroup = String(food?.displayGroup || "").trim() || name;
    items.push({ name, category, displayGroup });
    return items;
  }, []);
}

function groupItemsByCategory(items) {
  const groups = new Map();

  items.forEach((item) => {
    if (!groups.has(item.category)) {
      groups.set(item.category, []);
    }
    groups.get(item.category).push(item);
  });

  const orderedCategories = [
    ...CATEGORY_ORDER.filter((category) => groups.has(category)),
    ...[...groups.keys()].filter(
      (category) => !CATEGORY_ORDER.includes(category),
    ),
  ];

  return orderedCategories.map((category) => ({
    category,
    items: groups.get(category),
  }));
}

// 表示グループ単位でまとめる。1グループに複数の食材名マスタが含まれる場合、
// お粥の濃度選択のようにサブ画面で個別の食材名を選ばせる対象になる。
function buildDisplayGroups(foods) {
  const groupMap = new Map(); // displayGroup -> { category, names: [] }

  foods.forEach((food) => {
    if (!groupMap.has(food.displayGroup)) {
      groupMap.set(food.displayGroup, { category: food.category, names: [] });
    }
    groupMap.get(food.displayGroup).names.push(food.name);
  });

  return [...groupMap.entries()].map(([displayGroup, { category, names }]) => ({
    displayGroup,
    category,
    names,
  }));
}

function getFilteredFoodMaster() {
  if (!modalSearchTerm) {
    return foodMaster;
  }
  return foodMaster.filter((food) => food.name.includes(modalSearchTerm));
}

// 「食べ物を探す」モーダルは複数選択できる。押すと追加、もう一度押すと外す。
// モーダルは閉じず、「完了」ボタンか×で閉じる。
function toggleFoodFromMaster(foodName) {
  if (hasItem(foodName)) {
    removeItem(foodName);
  } else {
    selectFood(foodName);
  }
  refreshModalSelectionState();
}

function refreshModalSelectionState() {
  foodSearchModalList
    .querySelectorAll("button[data-names]")
    .forEach((button) => {
      const names = JSON.parse(button.dataset.names);
      button.setAttribute(
        "aria-pressed",
        String(names.some((name) => hasItem(name))),
      );
    });
  foodSearchModalDone.textContent =
    selectedItems.length > 0 ? `完了(${selectedItems.length}件選択中)` : "完了";
}

function createMasterButton(label, names, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "food-button";
  button.textContent = label;
  button.dataset.names = JSON.stringify(names);
  button.setAttribute(
    "aria-pressed",
    String(names.some((name) => hasItem(name))),
  );
  button.addEventListener("click", onClick);
  return button;
}

// 表示グループのラベルとしては使うが、記録する具体的な食材としては
// 曖昧すぎるため濃度選択の候補からは除外したい食材名
const PICKER_EXCLUDED_NAMES = new Set(["つぶし粥"]);

function renderConcentrationPicker() {
  const { displayGroup, names } = concentrationPickerGroup;
  const selectableNames = names.filter(
    (name) => !PICKER_EXCLUDED_NAMES.has(name),
  );
  const namesToShow = selectableNames.length > 0 ? selectableNames : names;

  foodSearchModalList.innerHTML = "";

  const backButton = document.createElement("button");
  backButton.type = "button";
  backButton.className = "secondary-button food-picker-back-button";
  backButton.textContent = "← 戻る";
  backButton.addEventListener("click", () => {
    concentrationPickerGroup = null;
    renderFoodSearchModalList();
  });
  foodSearchModalList.append(backButton);

  const heading = document.createElement("p");
  heading.className = "helper-text";
  heading.textContent = `${displayGroup}の濃度を選んでください。`;
  foodSearchModalList.append(heading);

  const grid = document.createElement("div");
  grid.className = "food-grid";

  namesToShow.forEach((name) => {
    grid.append(
      createMasterButton(name, [name], () => toggleFoodFromMaster(name)),
    );
  });

  foodSearchModalList.append(grid);
  refreshModalSelectionState();
}

function renderFoodSearchModalList() {
  if (concentrationPickerGroup) {
    renderConcentrationPicker();
    return;
  }

  const filtered = getFilteredFoodMaster();
  foodSearchModalList.innerHTML = "";

  if (filtered.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "food-info-empty";
    emptyMessage.textContent = "該当する食材が見つかりません。";
    foodSearchModalList.append(emptyMessage);
    return;
  }

  // 検索中は個別の食材名でそのままヒットさせたいので、表示グループでまとめない
  if (modalSearchTerm) {
    const grouped = groupItemsByCategory(filtered);
    grouped.forEach(({ category, items }) => {
      const details = document.createElement("details");
      details.className = "food-category";
      details.open = true;

      const summary = document.createElement("summary");
      summary.className = "food-category-summary";
      summary.textContent = `${category}(${items.length})`;
      details.append(summary);

      const grid = document.createElement("div");
      grid.className = "food-grid";

      items.forEach((food) => {
        grid.append(
          createMasterButton(food.name, [food.name], () =>
            toggleFoodFromMaster(food.name),
          ),
        );
      });

      details.append(grid);
      foodSearchModalList.append(details);
    });
    refreshModalSelectionState();
    return;
  }

  const displayGroups = buildDisplayGroups(filtered);
  const grouped = groupItemsByCategory(displayGroups.map((g) => ({ ...g })));

  grouped.forEach(({ category, items }) => {
    const details = document.createElement("details");
    details.className = "food-category";
    details.open = false;

    const summary = document.createElement("summary");
    summary.className = "food-category-summary";
    summary.textContent = `${category}(${items.length})`;
    details.append(summary);

    const grid = document.createElement("div");
    grid.className = "food-grid";

    items.forEach((group) => {
      grid.append(
        createMasterButton(group.displayGroup, group.names, () => {
          if (group.names.length > 1) {
            concentrationPickerGroup = group;
            renderFoodSearchModalList();
          } else {
            toggleFoodFromMaster(group.names[0]);
          }
        }),
      );
    });

    details.append(grid);
    foodSearchModalList.append(details);
  });
  refreshModalSelectionState();
}

async function loadFoodMasterIfNeeded() {
  if (foodMasterLoaded) {
    return;
  }
  if (!foodSearchModal.hidden) {
    foodSearchModalList.innerHTML = `<p class="food-info-loading">食材マスタを読み込んでいます...</p>`;
  }

  try {
    const data = await getFoodMaster();
    foodMaster = normalizeFoodMaster(
      Array.isArray(data.foods) ? data.foods : [],
    );
    foodMasterLoaded = true;
    if (!foodSearchModal.hidden) {
      renderFoodSearchModalList();
    }
  } catch (error) {
    console.warn(error);
    if (!foodSearchModal.hidden) {
      foodSearchModalList.innerHTML = `<p class="food-info-empty">食材マスタの取得に失敗しました。時間をおいて再度お試しください。</p>`;
    }
  }
}

function openFoodSearchModal() {
  foodSearchModal.hidden = false;
  modalSearchTerm = "";
  concentrationPickerGroup = null;
  foodSearchModalInput.value = "";
  loadFoodMasterIfNeeded().then(() => {
    if (foodMasterLoaded) {
      renderFoodSearchModalList();
    }
  });
  window.setTimeout(() => foodSearchModalInput.focus(), 0);
}

function closeFoodSearchModal() {
  foodSearchModal.hidden = true;
  concentrationPickerGroup = null;
}

openFoodSearchButton.addEventListener("click", openFoodSearchModal);
foodSearchModalClose.addEventListener("click", closeFoodSearchModal);
foodSearchModalDone.addEventListener("click", closeFoodSearchModal);
foodSearchModal.addEventListener("click", (event) => {
  if (event.target === foodSearchModal) {
    closeFoodSearchModal();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!foodSearchModal.hidden) {
      closeFoodSearchModal();
    }
    if (!foodHistoryModal.hidden) {
      closeFoodHistoryModal();
    }
  }
});
foodSearchModalInput.addEventListener("input", () => {
  modalSearchTerm = foodSearchModalInput.value.trim();
  renderFoodSearchModalList();
});

// ----- 新しい食材の簡易追加(食材名+カテゴリだけ) -----

function showQuickAddStatus(message) {
  quickAddStatus.textContent = message;
}

quickAddButton.addEventListener("click", async () => {
  const name = quickAddName.value.trim();
  if (!name) {
    showQuickAddStatus("食材名を入力してください。");
    return;
  }

  try {
    quickAddButton.disabled = true;
    showQuickAddStatus("追加しています...");
    const data = await addMasterFood({
      name,
      category: quickAddCategory.value,
    });
    const addedName = data.name || name;

    if (!foodMaster.some((food) => food.name === addedName)) {
      foodMaster.push({
        name: addedName,
        category: data.category || quickAddCategory.value,
        displayGroup: addedName,
      });
    }

    quickAddName.value = "";
    showQuickAddStatus("");
    quickAddDetails.open = false;
    selectFood(addedName);
    renderFoodSearchModalList();
    showMessage(
      data.added === false
        ? `「${addedName}」はすでに登録されているので、そのまま選びました。`
        : `「${addedName}」を食材マスタに追加しました。`,
      "success",
      true,
    );
  } catch (error) {
    console.error(error);
    showQuickAddStatus("追加に失敗しました。時間をおいて再度お試しください。");
  } finally {
    quickAddButton.disabled = false;
  }
});

// ----- フォーム送信(複数食材をまとめて記録) -----

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (selectedItems.length === 0) {
    showMessage("食材を選択してください。", "error");
    return;
  }

  const missing = selectedItems.find((item) =>
    item.portions.some((portion) => !portion.gram || Number(portion.gram) <= 0),
  );
  if (missing) {
    showMessage(
      `「${missing.foodName}」のグラム数を入力してください。`,
      "error",
    );
    return;
  }

  const badRatio = selectedItems.find((item) =>
    item.portions.some((portion) => {
      if (portion.ratio === "") {
        return false;
      }
      const value = Number(portion.ratio);
      return Number.isNaN(value) || value <= 0 || value > 100;
    }),
  );
  if (badRatio) {
    showMessage(
      `「${badRatio.foodName}」の食べた割合は 1〜100 の数字で入力してください。`,
      "error",
    );
    return;
  }

  // 量が1つだけの食材は、グラム数と割合のまま記録する。
  // 複数の量(例: 50gの50% と 30gの100%)がある食材は、割合を反映した合計グラム(55g)に変換して1件で記録する。
  const items = selectedItems.map((item) => {
    if (item.portions.length === 1) {
      const portion = item.portions[0];
      return {
        foodName: item.foodName,
        amountLabel: `${portion.ratio === "" ? 100 : Number(portion.ratio)}%`,
        amountGram: portion.gram ? Number(portion.gram) : "",
        spoonCount: "",
      };
    }
    const total = item.portions.reduce(
      (sum, portion) => sum + (portionGrams(portion) || 0),
      0,
    );
    return {
      foodName: item.foodName,
      amountLabel: "",
      amountGram: roundGrams(total),
      spoonCount: "",
    };
  });

  try {
    submitButton.disabled = true;
    showMessage("記録しています...", "info");
    const data = await addRecords({
      date: dateTimeInput.value,
      mealType: mealTypeInput.value,
      reaction: reactionInput.value,
      memo: memoInput.value.trim(),
      items: JSON.stringify(items),
    });

    resetForm();
    const firstFoods = data.firstTimeFoods || [];
    showMessage(
      firstFoods.length > 0
        ? `初めての食材です!🎉 ${firstFoods.join("、")}`
        : `${items.length}品を記録しました。`,
      "success",
      true,
    );
  } catch (error) {
    console.error(error);
    showMessage(
      "記録に失敗しました。入力内容を確認して再度お試しください。",
      "error",
    );
  } finally {
    submitButton.disabled = false;
  }
});

dateTimeInput.value = formatDateTimeLocal();
renderMealTypes();
renderReactions();
renderSelectedItems();
loadFoodMasterIfNeeded();
