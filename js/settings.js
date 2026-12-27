import "./nav.js";
import { getSettings, saveSetting } from "./api.js";

const birthDateInput = document.querySelector("#birth-date-input");
const startDateInput = document.querySelector("#start-date-input");
const absorptionRateInput = document.querySelector("#absorption-rate-input");
const breastMilkInput = document.querySelector("#breast-milk-input");
const saveSettingsButton = document.querySelector("#save-settings-button");
const settingsStatus = document.querySelector("#settings-status");

const DEFAULT_ABSORPTION_RATE = "10";

// 食事区分ごとの時刻設定(設定シートのキー / 入力欄 / 初期値)。おやつは初期値なし(空欄=時刻を変えない)
const MEAL_TIME_FIELDS = [
  {
    key: "朝ごはん時刻",
    input: document.querySelector("#time-breakfast-input"),
    fallback: "08:00",
  },
  {
    key: "昼ごはん時刻",
    input: document.querySelector("#time-lunch-input"),
    fallback: "12:30",
  },
  {
    key: "おやつ時刻",
    input: document.querySelector("#time-snack-input"),
    fallback: "",
  },
  {
    key: "夜ごはん時刻",
    input: document.querySelector("#time-dinner-input"),
    fallback: "18:00",
  },
];

function showStatus(message, type = "info") {
  settingsStatus.textContent = message;
  settingsStatus.className = `status-message ${type}`;
}

async function loadSettings() {
  try {
    const data = await getSettings();
    birthDateInput.value = data.settings?.["生年月日"] || "";
    startDateInput.value = data.settings?.["開始日"] || "";
    absorptionRateInput.value =
      data.settings?.["鉄吸収率"] || DEFAULT_ABSORPTION_RATE;
    breastMilkInput.value =
      data.settings?.["母乳"] === "なし" ? "なし" : "あり";
    MEAL_TIME_FIELDS.forEach(({ key, input, fallback }) => {
      input.value = data.settings?.[key] || fallback;
    });
  } catch (error) {
    console.warn(error);
    showStatus("設定の取得に失敗しました。", "error");
  }
}

saveSettingsButton.addEventListener("click", async () => {
  const birthDate = birthDateInput.value;
  const startDate = startDateInput.value;
  const absorptionRate = absorptionRateInput.value || DEFAULT_ABSORPTION_RATE;

  try {
    saveSettingsButton.disabled = true;
    showStatus("保存しています...", "info");

    if (birthDate) {
      await saveSetting("生年月日", birthDate);
    }
    if (startDate) {
      await saveSetting("開始日", startDate);
    }
    await saveSetting("鉄吸収率", absorptionRate);
    await saveSetting("母乳", breastMilkInput.value);
    const failedTimes = [];
    for (const { key, input } of MEAL_TIME_FIELDS) {
      // 空欄で保存すると、その食事区分は時刻を変えない(おやつ)/ 初期値に戻る(その他)
      try {
        await saveSetting(key, input.value);
      } catch (error) {
        console.error(key, error);
        failedTimes.push(key.replace("時刻", ""));
      }
    }
    if (failedTimes.length > 0) {
      showStatus(
        `基本設定は保存しました。時刻の保存に失敗: ${failedTimes.join("・")}(GASを再デプロイしたか確認してください)`,
        "error",
      );
      return;
    }

    showStatus("設定を保存しました。", "success");
  } catch (error) {
    console.error(error);
    showStatus("設定の保存に失敗しました。", "error");
  } finally {
    saveSettingsButton.disabled = false;
  }
});

loadSettings();
