import "./nav.js";
import { getDailyEnergy, getNutrientStatus } from "./api.js";

const periodInputs = document.querySelectorAll('input[name="period"]');
const nutritionStatus = document.querySelector("#nutrition-status");

const NUTRIENT_ORDER = [
  "energy",
  "iron",
  "protein",
  "zinc",
  "calcium",
  "vitaminD",
  "vitaminC",
];

let selectedPeriod = "day";

function todayString() {
  const now = new Date();
  const offsetDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return offsetDate.toISOString().slice(0, 10);
}

periodInputs.forEach((input) => {
  input.addEventListener("change", () => {
    selectedPeriod = input.value;
    loadStatus();
  });
});

function renderNutrientCard(data) {
  if (!data) {
    return "";
  }

  if (data.target === null || data.target === undefined) {
    // 目標(摂取基準マスタ)が未設定の栄養素は、摂取量だけ表示する
    return `
      <div class="nutrient-card">
        <h3>${data.label}</h3>
        <p class="nutrient-values">
          <span class="nutrient-intake">${data.intake ?? 0}${data.unit}</span>
          <span class="nutrient-target"> / 目標 未設定</span>
        </p>
      </div>
    `;
  }

  const percentage = data.percentage ?? 0;
  const isOver = percentage >= 100;

  return `
    <div class="nutrient-card">
      <h3>${data.label}</h3>
      <p class="nutrient-values">
        <span class="nutrient-intake">${data.intake}${data.unit}</span>
        <span class="nutrient-target"> / 目標 ${data.target}${data.unit}</span>
      </p>
      <div class="nutrient-bar-track">
        <div class="nutrient-bar-fill ${isOver ? "is-over" : ""}" style="width: ${Math.min(percentage, 100)}%"></div>
      </div>
      <p class="nutrient-percentage ${isOver ? "is-over" : ""}">${percentage}%</p>
    </div>
  `;
}

async function loadStatus() {
  nutritionStatus.innerHTML = `<p class="food-info-loading">読み込んでいます...</p>`;

  try {
    const data = await getNutrientStatus({
      period: selectedPeriod,
      date: todayString(),
    });

    if (!data.success) {
      nutritionStatus.innerHTML = `<p class="food-info-empty">${data.message || "計算できませんでした。設定画面で生年月日を登録してください。"}</p>`;
      return;
    }

    const unmeasuredNote =
      data.unmeasuredCount > 0
        ? `<p class="helper-text">グラム数・さじ杯数が未入力の記録が${data.unmeasuredCount}件あり、集計に含まれていません。</p>`
        : "";

    const cards = NUTRIENT_ORDER.map((key) =>
      renderNutrientCard(data[key]),
    ).join("");

    const averageNote = data.isAverage
      ? data.activeDays > 0
        ? `<p class="helper-text">今週は、記録のある${data.activeDays}日間の1日あたり平均です(目標も1日あたり)。</p>`
        : `<p class="helper-text">今週はまだ記録がありません。</p>`
      : "";

    nutritionStatus.innerHTML = `
      <p class="helper-text">対象月齢帯: ${data.ageBand}か月</p>
      ${averageNote}
      <div class="nutrient-grid">
        ${cards}
      </div>
      ${unmeasuredNote}
    `;
  } catch (error) {
    console.warn(error);
    nutritionStatus.innerHTML = `<p class="food-info-empty">栄養素状況の取得に失敗しました。時間をおいて再度お試しください。</p>`;
  }
}

loadStatus();

// ----- 1日の摂取カロリー推移(SVG積み上げ棒グラフ: 朝/昼/おやつ/夕) -----

const MEAL_SERIES = [
  { key: "breakfast", label: "朝食", className: "bar-breakfast" },
  { key: "lunch", label: "昼食", className: "bar-lunch" },
  { key: "snack", label: "おやつ", className: "bar-snack" },
  { key: "dinner", label: "夕食", className: "bar-dinner" },
  { key: "other", label: "その他", className: "bar-other" }, // 食事区分が未入力の記録(ある場合だけ表示)
];

function mealValue(d, key) {
  return d.meals && typeof d.meals[key] === "number" ? d.meals[key] : 0;
}

const trendRangeInputs = document.querySelectorAll('input[name="trend-range"]');
const energyChartEl = document.querySelector("#energy-chart");
let trendDays = 14;
let trendData = [];

trendRangeInputs.forEach((input) => {
  input.addEventListener("change", () => {
    trendDays = Number(input.value);
    loadEnergyTrend();
  });
});

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(name, attrs = {}) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([key, value]) =>
    node.setAttribute(key, String(value)),
  );
  return node;
}

function niceCeil(value) {
  if (value <= 0) {
    return 100;
  }
  const step = value <= 200 ? 50 : value <= 600 ? 100 : 200;
  return Math.ceil(value / step) * step;
}

function formatShortDate(dateKey) {
  const [, month, day] = dateKey.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function renderEnergyChart() {
  energyChartEl.innerHTML = "";

  if (trendData.length === 0) {
    return;
  }

  const width = Math.max(energyChartEl.clientWidth || 320, 280);
  const height = 240;
  const margin = { top: 16, right: 16, bottom: 28, left: 40 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  const targets = trendData.map((d) => d.target).filter((t) => t !== null);
  const maxValue = niceCeil(
    Math.max(...trendData.map((d) => d.energy), ...targets, 0) * 1.1,
  );

  const bandWidth = plotWidth / trendData.length;
  const barWidth = Math.min(Math.max(bandWidth * 0.62, 4), 36);
  const xAt = (index) => margin.left + bandWidth * (index + 0.5);
  const hasOther = trendData.some((d) => mealValue(d, "other") > 0);
  const series = MEAL_SERIES.filter((item) => item.key !== "other" || hasOther);
  const yAt = (value) =>
    margin.top + plotHeight - (value / maxValue) * plotHeight;

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": `直近${trendDays}日の摂取エネルギー(kcal)の食事別の積み上げ棒グラフ`,
  });
  svg.classList.add("energy-svg");

  // 横罫線(4分割)と縦軸ラベル
  for (let i = 0; i <= 4; i += 1) {
    const value = (maxValue / 4) * i;
    const y = yAt(value);
    svg.append(
      svgEl("line", {
        x1: margin.left,
        x2: width - margin.right,
        y1: y,
        y2: y,
        class: "chart-grid",
      }),
    );
    const label = svgEl("text", {
      x: margin.left - 6,
      y: y + 4,
      "text-anchor": "end",
      class: "chart-axis-text",
    });
    label.textContent = Math.round(value);
    svg.append(label);
  }

  // 横軸ラベル(混み合わないよう間引く)
  const labelEvery = Math.ceil(trendData.length / 7);
  trendData.forEach((d, index) => {
    if (index % labelEvery !== 0 && index !== trendData.length - 1) {
      return;
    }
    const label = svgEl("text", {
      x: xAt(index),
      y: height - 8,
      "text-anchor": "middle",
      class: "chart-axis-text",
    });
    label.textContent = formatShortDate(d.date);
    svg.append(label);
  });

  // 目標ライン
  const targetPoints = trendData
    .map((d, index) =>
      d.target === null ? null : `${xAt(index)},${yAt(d.target)}`,
    )
    .filter(Boolean);
  if (targetPoints.length > 1) {
    svg.append(
      svgEl("polyline", {
        points: targetPoints.join(" "),
        class: "chart-target-line",
        fill: "none",
      }),
    );
  }
  const lastTargetIndex = trendData.reduce(
    (found, d, i) => (d.target === null ? found : i),
    -1,
  );
  if (lastTargetIndex !== -1) {
    const targetLabel = svgEl("text", {
      x: width - margin.right,
      y: yAt(trendData[lastTargetIndex].target) - 6,
      "text-anchor": "end",
      class: "chart-axis-text",
    });
    targetLabel.textContent = `目標 ${trendData[lastTargetIndex].target}kcal`;
    svg.append(targetLabel);
  }

  // 積み上げ棒(下から 朝 → 昼 → おやつ → 夕)
  trendData.forEach((d, index) => {
    let stacked = 0;
    series.forEach((item) => {
      const value = mealValue(d, item.key);
      if (value <= 0) {
        return;
      }
      const yTop = yAt(stacked + value);
      const yBottom = yAt(stacked);
      svg.append(
        svgEl("rect", {
          x: xAt(index) - barWidth / 2,
          y: yTop,
          width: barWidth,
          height: Math.max(yBottom - yTop, 0.5),
          class: `chart-bar ${item.className}`,
        }),
      );
      stacked += value;
    });
  });

  // ホバー: 十字線とツールチップ
  const crosshair = svgEl("line", {
    y1: margin.top,
    y2: margin.top + plotHeight,
    class: "chart-crosshair",
    visibility: "hidden",
  });
  svg.append(crosshair);

  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";
  tooltip.hidden = true;

  function showAt(clientX) {
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    trendData.forEach((_, index) => {
      if (Math.abs(xAt(index) - x) < Math.abs(xAt(nearest) - x)) {
        nearest = index;
      }
    });
    const d = trendData[nearest];
    crosshair.setAttribute("x1", xAt(nearest));
    crosshair.setAttribute("x2", xAt(nearest));
    crosshair.setAttribute("visibility", "visible");

    tooltip.innerHTML = "";
    const valueLine = document.createElement("div");
    valueLine.className = "chart-tooltip-value";
    valueLine.textContent =
      d.recordCount > 0 ? `合計 ${d.energy} kcal` : "記録なし";
    const dateLine = document.createElement("div");
    dateLine.className = "chart-tooltip-date";
    dateLine.textContent = formatShortDate(d.date);
    tooltip.append(valueLine, dateLine);
    if (d.recordCount > 0) {
      series.forEach((item) => {
        const value = mealValue(d, item.key);
        if (value > 0) {
          const line = document.createElement("div");
          line.className = "chart-tooltip-date";
          line.textContent = `${item.label} ${Math.round(value)} kcal`;
          tooltip.append(line);
        }
      });
    }
    if (d.target !== null) {
      const targetLine = document.createElement("div");
      targetLine.className = "chart-tooltip-date";
      targetLine.textContent = `目標 ${d.target} kcal`;
      tooltip.append(targetLine);
    }
    tooltip.hidden = false;
    const left = (xAt(nearest) / width) * rect.width;
    tooltip.style.left = `${Math.min(Math.max(left, 50), rect.width - 50)}px`;
  }

  function hide() {
    crosshair.setAttribute("visibility", "hidden");
    tooltip.hidden = true;
  }

  svg.addEventListener("pointermove", (event) => showAt(event.clientX));
  svg.addEventListener("pointerdown", (event) => showAt(event.clientX));
  svg.addEventListener("pointerleave", hide);

  const wrapper = document.createElement("div");
  wrapper.className = "energy-chart-plot";
  wrapper.append(svg, tooltip);
  energyChartEl.append(wrapper);

  const legend = document.createElement("div");
  legend.className = "chart-legend";
  series.forEach((item) => {
    const entry = document.createElement("span");
    entry.className = "chart-legend-item";
    const swatch = document.createElement("span");
    swatch.className = `chart-legend-swatch ${item.className}`;
    entry.append(swatch, document.createTextNode(item.label));
    legend.append(entry);
  });
  energyChartEl.append(legend);

  const note = document.createElement("p");
  note.className = "helper-text";
  note.textContent =
    targets.length > 0
      ? "細い線は1日の目標です(設定で、母乳からの摂取量を引くかどうか選べます)。記録のない日は棒が出ません。栄養素マスタに登録がない食材は含まれません。"
      : "生年月日を設定すると目標ラインが表示されます。棒は食事区分ごとの積み上げです。";
  energyChartEl.append(note);

  // 表ビュー(ホバーできない環境・読み上げ用)
  const details = document.createElement("details");
  details.className = "chart-table-view";
  const summary = document.createElement("summary");
  summary.textContent = "数値を表で見る";
  const table = document.createElement("table");
  table.className = "chart-table";
  const headRow = document.createElement("tr");
  [
    "日付",
    "合計(kcal)",
    "朝食",
    "昼食",
    "おやつ",
    "夕食",
    "目標(kcal)",
  ].forEach((text) => {
    const th = document.createElement("th");
    th.textContent = text;
    headRow.append(th);
  });
  table.append(headRow);
  [...trendData].reverse().forEach((d) => {
    const tr = document.createElement("tr");
    [
      formatShortDate(d.date),
      d.recordCount > 0 ? d.energy : "記録なし",
      d.recordCount > 0 ? Math.round(mealValue(d, "breakfast")) : "-",
      d.recordCount > 0 ? Math.round(mealValue(d, "lunch")) : "-",
      d.recordCount > 0 ? Math.round(mealValue(d, "snack")) : "-",
      d.recordCount > 0 ? Math.round(mealValue(d, "dinner")) : "-",
      d.target ?? "-",
    ].forEach((value) => {
      const td = document.createElement("td");
      td.textContent = value;
      tr.append(td);
    });
    table.append(tr);
  });
  details.append(summary, table);
  energyChartEl.append(details);
}

async function loadEnergyTrend() {
  energyChartEl.style.opacity = "0.5";
  try {
    const data = await getDailyEnergy({ days: trendDays, date: todayString() });
    trendData = Array.isArray(data.days) ? data.days : [];
    energyChartEl.style.opacity = "";
    renderEnergyChart();
  } catch (error) {
    console.warn(error);
    energyChartEl.style.opacity = "";
    energyChartEl.innerHTML = `<p class="food-info-empty">カロリー推移の取得に失敗しました。時間をおいて再度お試しください。</p>`;
  }
}

let resizeTimer;
window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(renderEnergyChart, 150);
});

loadEnergyTrend();
