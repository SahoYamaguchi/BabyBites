import "./nav.js";
import {
  addMasterFood,
  addRecords,
  getFoodList,
  getFoodMaster,
  getSettings,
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
// 「料理」ごとに食材を選ぶ。1つの料理の中の食材には、同じ「食べた割合」を共通で適用する。
// 例: 一品目=卵がゆ(卵・粥)、二品目=野菜豆腐(野菜・豆腐)
let nextDishId = 1;
function newDish() {
  return { id: nextDishId++, ratio: "100", total: "", eaten: "" }; // total/eaten: 作った総量(g)と食べた量(g)。入れると割合を自動計算する
}
let dishes = [newDish()];
let activeDishId = dishes[0].id; // 「履歴」「食材を探す」で選んだ食材が追加される料理
let selectedItems = []; // [{ foodName, dishId, gram }]
let selectedMealType = "";
let selectedReaction = "";
let messageTimer;

// カテゴリを「使用しない」にした食材は、選択肢には出さない(過去の記録のカロリー計算には使われる)
const RETIRED_CATEGORY = "使用しない";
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

const DISH_NUMBERS = [
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
  "十",
];

function dishLabel(dishId) {
  const index = dishes.findIndex((dish) => dish.id === dishId);
  return `${DISH_NUMBERS[index] || index + 1}品目`;
}

function hasItem(foodName) {
  return selectedItems.some(
    (item) => item.dishId === activeDishId && item.foodName === foodName,
  );
}

function activeCount() {
  return selectedItems.filter((item) => item.dishId === activeDishId).length;
}

function roundGrams(value) {
  return Math.round(value * 10) / 10;
}

// 1つの料理の「食べた割合」を決める。
// 「食べた量」が入っていれば、食べた量 ÷ 総量(未入力なら材料のグラム合計)で自動計算する。なければ割合の欄(空欄は100%)。
function resolveDishRatio(dish) {
  const eatenText = dish.eaten.trim();
  if (eatenText !== "") {
    const dishItems = selectedItems.filter((item) => item.dishId === dish.id);
    const sum = dishItems.reduce(
      (total, item) => total + (Number(item.gram) || 0),
      0,
    );
    const eaten = Number(eatenText);
    const total = dish.total.trim() !== "" ? Number(dish.total) : sum;
    if (!(eaten > 0) || !(total > 0)) {
      return { error: "総量と食べた量は、0より大きい数を入力してください。" };
    }
    if (eaten > total) {
      return { error: "食べた量が総量より多くなっています。" };
    }
    return {
      ratio: Math.round((eaten / total) * 10000) / 100,
      usedSum: dish.total.trim() === "" ? sum : null,
    };
  }
  const ratioText = dish.ratio.trim();
  if (ratioText === "") {
    return { ratio: 100 };
  }
  const ratio = Number(ratioText);
  if (Number.isNaN(ratio) || ratio <= 0 || ratio > 100) {
    return { error: "食べた割合は 1〜100 の数字で入力してください。" };
  }
  return { ratio };
}

function unitField(input, unit) {
  const wrap = document.createElement("label");
  wrap.className = "unit-field";
  wrap.append(input, unit);
  return wrap;
}

function numberInput(placeholder, label, value) {
  const input = document.createElement("input");
  input.type = "number";
  input.inputMode = "decimal";
  input.min = "0";
  input.step = "any";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  input.value = value;
  return input;
}

function setActiveDish(dishId) {
  if (activeDishId === dishId) {
    return;
  }
  activeDishId = dishId;
  selectedItemsEl.querySelectorAll(".dish-card").forEach((card) => {
    card.classList.toggle("is-active", Number(card.dataset.dishId) === dishId);
  });
}

function renderSelectedItems() {
  selectedItemsEl.innerHTML = "";

  dishes.forEach((dish) => {
    const dishItems = selectedItems.filter((item) => item.dishId === dish.id);
    const label = dishLabel(dish.id);

    const card = document.createElement("div");
    card.className = `item-row dish-card${dish.id === activeDishId ? " is-active" : ""}`;
    card.dataset.dishId = String(dish.id);
    card.addEventListener("focusin", () => setActiveDish(dish.id));

    // 見出し: ○品目 と、料理ごと外すボタン
    const head = document.createElement("div");
    head.className = "item-line dish-head";
    const title = document.createElement("strong");
    title.className = "item-name";
    title.textContent = label;
    head.append(title);
    if (dishes.length > 1) {
      const removeDish = document.createElement("button");
      removeDish.type = "button";
      removeDish.className = "item-icon-button";
      removeDish.setAttribute("aria-label", `${label}を外す`);
      removeDish.textContent = "×";
      removeDish.addEventListener("click", () => {
        dishes = dishes.filter((d) => d.id !== dish.id);
        selectedItems = selectedItems.filter((item) => item.dishId !== dish.id);
        if (activeDishId === dish.id) {
          activeDishId = dishes[dishes.length - 1].id;
        }
        renderSelectedItems();
      });
      head.append(removeDish);
    }
    card.append(head);

    // 食材(グラム数は、この料理に入れた量)
    dishItems.forEach((item) => {
      const line = document.createElement("div");
      line.className = "item-line";
      const name = document.createElement("span");
      name.className = "item-name";
      name.textContent = item.foodName;
      name.title = item.foodName;

      const gramInput = numberInput(
        "量",
        `${item.foodName}のグラム数`,
        item.gram,
      );
      gramInput.addEventListener("input", () => {
        item.gram = gramInput.value.trim();
        refreshDishNote();
      });

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "item-icon-button";
      removeButton.setAttribute("aria-label", `${item.foodName}を外す`);
      removeButton.textContent = "×";
      removeButton.addEventListener("click", () => {
        selectedItems = selectedItems.filter((other) => other !== item);
        renderSelectedItems();
      });

      line.append(name, unitField(gramInput, "g"), removeButton);
      card.append(line);
    });

    if (dishItems.length === 0) {
      const empty = document.createElement("p");
      empty.className = "helper-text dish-empty";
      empty.textContent = "食材を追加してください。";
      card.append(empty);
    }

    const addFoodButton = document.createElement("button");
    addFoodButton.type = "button";
    addFoodButton.className = "secondary-button add-food-button";
    addFoodButton.textContent = "＋ 食材を追加";
    addFoodButton.addEventListener("click", () => {
      activeDishId = dish.id;
      openFoodSearchModal();
    });
    card.append(addFoodButton);

    // 食べた割合(この料理の食材すべてに共通)
    const ratioLine = document.createElement("div");
    ratioLine.className = "item-line dish-ratio-line";
    const ratioInput = numberInput(
      "100",
      `${label}の食べた割合(%)`,
      dish.ratio,
    );
    ratioInput.max = "100";
    const ratioLabel = document.createElement("span");
    ratioLabel.className = "item-name";
    ratioLabel.textContent = "食べた割合";
    ratioLine.append(ratioLabel, unitField(ratioInput, "%"));

    // 総量と食べた量から、割合を自動計算
    const amountLine = document.createElement("div");
    amountLine.className = "item-line dish-amount-line";
    const totalInput = numberInput(
      "総量",
      `${label}の作った総量(g)`,
      dish.total,
    );
    const eatenInput = numberInput(
      "食べた量",
      `${label}の食べた量(g)`,
      dish.eaten,
    );
    const totalLabel = document.createElement("span");
    totalLabel.className = "item-name";
    totalLabel.textContent = "食べた量/総量";
    amountLine.append(
      totalLabel,
      unitField(eatenInput, "g"),
      unitField(totalInput, "g"),
    );

    const note = document.createElement("p");
    note.className = "helper-text dish-note";

    const suggestEl = document.createElement("div");
    suggestEl.className = "ratio-suggest";
    suggestEl.hidden = true;

    function refreshDishNote() {
      if (dish.eaten.trim() === "") {
        note.textContent = "総量と食べた量を入れると、割合を自動で計算します。";
        return;
      }
      const result = resolveDishRatio(dish);
      if (result.error) {
        note.textContent = result.error;
        return;
      }
      ratioInput.value = String(result.ratio);
      dish.ratio = String(result.ratio);
      note.textContent = `食べた割合 ${result.ratio}% として記録します${result.usedSum !== null ? `(総量は材料の合計 ${roundGrams(result.usedSum)}g)` : ""}。`;
    }

    function refreshSuggest() {
      const own = ratioInput.value.trim();
      const values = [
        ...new Set(
          dishes
            .filter((other) => other.id !== dish.id)
            .map((other) => other.ratio.trim())
            .filter((v) => v !== "" && v !== own),
        ),
      ];
      suggestEl.innerHTML = "";
      values.forEach((value) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "ratio-chip";
        chip.textContent = `${value}%`;
        chip.addEventListener("mousedown", (event) => event.preventDefault());
        chip.addEventListener("click", () => {
          ratioInput.value = value;
          dish.ratio = value;
          dish.total = "";
          dish.eaten = "";
          totalInput.value = "";
          eatenInput.value = "";
          refreshDishNote();
          refreshSuggest();
        });
        suggestEl.append(chip);
      });
      suggestEl.hidden = values.length === 0;
    }

    // 割合を直接入れたら、総量/食べた量の入力はクリアする(割合の手入力を優先)
    ratioInput.addEventListener("input", () => {
      dish.ratio = ratioInput.value.trim();
      dish.total = "";
      dish.eaten = "";
      totalInput.value = "";
      eatenInput.value = "";
      refreshDishNote();
      refreshSuggest();
    });
    ratioInput.addEventListener("focus", refreshSuggest);
    ratioInput.addEventListener("blur", () =>
      window.setTimeout(() => {
        suggestEl.hidden = true;
      }, 250),
    );
    totalInput.addEventListener("input", () => {
      dish.total = totalInput.value.trim();
      refreshDishNote();
    });
    eatenInput.addEventListener("input", () => {
      dish.eaten = eatenInput.value.trim();
      refreshDishNote();
    });

    refreshDishNote();
    card.append(ratioLine, suggestEl, amountLine, note);
    selectedItemsEl.append(card);
  });

  const addDishButton = document.createElement("button");
  addDishButton.type = "button";
  addDishButton.className = "secondary-button add-dish-button";
  addDishButton.textContent = "＋ 料理を追加(○品目)";
  addDishButton.addEventListener("click", () => {
    const dish = newDish();
    dishes.push(dish);
    activeDishId = dish.id;
    renderSelectedItems();
  });
  selectedItemsEl.append(addDishButton);
}

function addItem(foodName) {
  if (!foodName || hasItem(foodName)) {
    return;
  }
  selectedItems.push({ foodName, dishId: activeDishId, gram: "" });
  renderSelectedItems();
}

function removeItem(foodName) {
  selectedItems = selectedItems.filter(
    (item) => !(item.dishId === activeDishId && item.foodName === foodName),
  );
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
// 設定画面で変えた時刻があれば、読み込み後にここを上書きする(おやつは設定がなければ時刻を変えない)
const MEAL_TIME_PRESETS = {
  朝ごはん: "08:00",
  昼ごはん: "12:30",
  夜ごはん: "18:00",
};
const MEAL_TIME_SETTING_KEYS = {
  朝ごはん: "朝ごはん時刻",
  昼ごはん: "昼ごはん時刻",
  おやつ: "おやつ時刻",
  夜ごはん: "夜ごはん時刻",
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
  dishes = [newDish()];
  activeDishId = dishes[0].id;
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
    activeCount() > 0 ? `完了(${activeCount()}件選択中)` : "完了";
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

// モーダルの見出しに、いま食材を追加している料理(○品目)を出す
function updateModalTargets() {
  const label = dishLabel(activeDishId);
  const historyHeading = document.querySelector("#food-history-modal-heading");
  const searchHeading = document.querySelector("#food-search-modal-heading");
  if (historyHeading) {
    historyHeading.textContent = `履歴から選ぶ(${label}に追加)`;
  }
  if (searchHeading) {
    searchHeading.textContent = `食材を選ぶ(${label}に追加)`;
  }
}

function openFoodHistoryModal() {
  updateModalTargets();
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
    activeCount() > 0 ? `完了(${activeCount()}件選択中)` : "完了";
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
    ).filter((food) => food.category !== RETIRED_CATEGORY);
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
  updateModalTargets();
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
  // 濃度選択画面を開いたままでも、新しい検索語で結果を出す
  concentrationPickerGroup = null;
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

  // 料理ごとに「グラム数 × 食べた割合」を決め、同じ食材が複数の料理にあるときは1件にまとめる。
  const entries = new Map(); // 食材名 -> [{ gram, ratio }]
  for (const dish of dishes) {
    const dishItems = selectedItems.filter((item) => item.dishId === dish.id);
    if (dishItems.length === 0) {
      continue;
    }
    const missing = dishItems.find(
      (item) => !item.gram || Number(item.gram) <= 0,
    );
    if (missing) {
      showMessage(
        `${dishLabel(dish.id)}の「${missing.foodName}」のグラム数を入力してください。`,
        "error",
      );
      return;
    }
    const result = resolveDishRatio(dish);
    if (result.error) {
      showMessage(`${dishLabel(dish.id)}: ${result.error}`, "error");
      return;
    }
    dishItems.forEach((item) => {
      if (!entries.has(item.foodName)) {
        entries.set(item.foodName, []);
      }
      entries
        .get(item.foodName)
        .push({ gram: Number(item.gram), ratio: result.ratio });
    });
  }

  // 1回だけ出てくる食材は、グラム数と割合のまま記録する。
  // 複数の料理に出てくる食材は、割合を反映した合計グラムに変換して1件で記録する。
  const items = [...entries].map(([foodName, list]) => {
    if (list.length === 1) {
      return {
        foodName,
        amountLabel: `${list[0].ratio}%`,
        amountGram: list[0].gram,
        spoonCount: "",
      };
    }
    const total = list.reduce(
      (sum, entry) => sum + (entry.gram * entry.ratio) / 100,
      0,
    );
    return {
      foodName,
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

// 離乳食を始めて何日目か(開始日を1日目として数える)
async function loadSettingsForInput() {
  try {
    const data = await getSettings();
    Object.entries(MEAL_TIME_SETTING_KEYS).forEach(([mealType, key]) => {
      const value = String(data.settings?.[key] || "").trim();
      if (/^\d{1,2}:\d{2}$/.test(value)) {
        MEAL_TIME_PRESETS[mealType] = value.padStart(5, "0");
      }
    });
    showDayCount(data);
  } catch (error) {
    console.error(error);
  }
}

function showDayCount(data) {
  try {
    const startText = data.settings?.["開始日"] || "";
    const start = new Date(`${String(startText).slice(0, 10)}T00:00:00`);
    if (!startText || Number.isNaN(start.getTime())) {
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const day = Math.floor((today - start) / 86400000) + 1;
    const el = document.querySelector("#day-count");
    if (el && day >= 1) {
      el.textContent = `離乳食 ${day}日目(${Math.ceil(day / 7)}週目)`;
      el.hidden = false;
    }
  } catch (error) {
    console.error(error);
  }
}
loadSettingsForInput();
