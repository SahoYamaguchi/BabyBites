// 全ページ共通の画面遷移メニュー。各ページの js から `import "./nav.js";` で読み込む。
// 既存の <nav class="nav-links"> を、6項目(入力/履歴/栄養素/参考/ツール/設定)のメニューとハンバーガーメニューに置き換える。
const MENU = [
  { label: "入力", href: "index.html" },
  { label: "履歴", href: "history.html" },
  { label: "栄養素", href: "nutrition.html" },
  {
    label: "参考",
    children: [
      { label: "図鑑", href: "foods.html" },
      { label: "投稿", href: "insta.html" },
      { label: "進め方", href: "tips.html" },
      { label: "レシピ", href: "recipe.html" },
    ],
  },
  {
    label: "ツール",
    children: [
      { label: "ミックス", href: "mix.html" },
      { label: "食材チェック", href: "food-check.html" },
    ],
  },
  { label: "設定", href: "settings.html" },
];

const currentPage = (
  location.pathname.split("/").pop() || "index.html"
).toLowerCase();

function isCurrent(href) {
  return href === currentPage;
}

function link(item, className = "") {
  const a = document.createElement("a");
  a.href = item.href;
  a.textContent = item.label;
  if (className) a.className = className;
  if (isCurrent(item.href)) a.setAttribute("aria-current", "page");
  return a;
}

function buildNav() {
  const header = document.querySelector(".app-header");
  if (!header) return;
  header
    .querySelectorAll(
      ".nav-links, .site-nav, .nav-burger, .nav-drawer, .nav-backdrop",
    )
    .forEach((el) => el.remove());

  // ---- 上部のメニュー(6項目) ----
  const nav = document.createElement("nav");
  nav.className = "nav-links site-nav";
  nav.setAttribute("aria-label", "画面切り替え");

  const dropdowns = [];
  MENU.forEach((item) => {
    if (!item.children) {
      nav.append(link(item));
      return;
    }
    const wrap = document.createElement("div");
    wrap.className = "nav-dropdown";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-dropdown-button";
    button.setAttribute("aria-expanded", "false");
    button.textContent = `${item.label} ▾`;
    if (item.children.some((child) => isCurrent(child.href)))
      button.setAttribute("aria-current", "page");
    const menu = document.createElement("div");
    menu.className = "nav-dropdown-menu";
    menu.hidden = true;
    item.children.forEach((child) => menu.append(link(child)));
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const open = menu.hidden;
      closeDropdowns();
      menu.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
    });
    wrap.append(button, menu);
    nav.append(wrap);
    dropdowns.push({ button, menu });
  });

  function closeDropdowns() {
    dropdowns.forEach(({ button, menu }) => {
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
    });
  }

  // ---- ハンバーガーメニュー(全ページを一覧表示) ----
  const burger = document.createElement("button");
  burger.type = "button";
  burger.className = "nav-burger";
  burger.setAttribute("aria-label", "メニューを開く");
  burger.setAttribute("aria-expanded", "false");
  burger.innerHTML = "<span></span><span></span><span></span>";

  const backdrop = document.createElement("div");
  backdrop.className = "nav-backdrop";
  backdrop.hidden = true;

  const drawer = document.createElement("nav");
  drawer.className = "nav-drawer";
  drawer.setAttribute("aria-label", "メニュー");
  drawer.hidden = true;
  MENU.forEach((item) => {
    if (!item.children) {
      drawer.append(link(item, "nav-drawer-link"));
      return;
    }
    const heading = document.createElement("p");
    heading.className = "nav-drawer-heading";
    heading.textContent = item.label;
    drawer.append(heading);
    item.children.forEach((child) =>
      drawer.append(link(child, "nav-drawer-link nav-drawer-child")),
    );
  });

  function setDrawer(open) {
    drawer.hidden = !open;
    backdrop.hidden = !open;
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute(
      "aria-label",
      open ? "メニューを閉じる" : "メニューを開く",
    );
  }
  burger.addEventListener("click", (event) => {
    event.stopPropagation();
    closeDropdowns();
    setDrawer(drawer.hidden);
  });
  backdrop.addEventListener("click", () => setDrawer(false));
  document.addEventListener("click", closeDropdowns);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeDropdowns();
      setDrawer(false);
    }
  });

  header.append(nav, burger);
  document.body.append(backdrop, drawer);
}

buildNav();
