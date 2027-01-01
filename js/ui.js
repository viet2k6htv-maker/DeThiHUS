import { getUser, signOut, useSupabase } from "./api.js";
import { t, getLang, setLang, applyI18n } from "./i18n.js";

// Apply saved theme immediately (default: ice-blue light academic theme)
const savedTheme = localStorage.getItem("dt_theme");
if (savedTheme === "dark") {
  document.documentElement.dataset.theme = "dark";
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c != null) node.append(c);
  }
  return node;
}

const ICONS = {
  crest: '<path d="M12 3L2 8l10 5 10-5-10-5z"/><path d="M6 10.5v5.2c0 1.8 2.7 3.3 6 3.3s6-1.5 6-3.3v-5.2"/><path d="M22 8v6"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
};

export function icon(name, size = 15) {
  const span = document.createElement("span");
  span.style.display = "inline-flex";
  span.style.alignItems = "center";
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  return span.firstElementChild;
}

export function showMessage(target, text, type = "error") {
  target.textContent = text;
  target.className = `msg ${text ? type : ""}`;
}

/** Opens an in-page academic preview modal for PDF or Image files. */
export function openPreviewModal({ title, url, ext, fileName }) {
  const existing = document.getElementById("previewModal");
  if (existing) existing.remove();

  const body = el("div", { class: "modal-body" });
  if (ext === "pdf") {
    body.append(el("iframe", { src: url, title }));
  } else {
    body.append(el("img", { src: url, alt: title }));
  }

  const close = () => {
    modal.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey);

  const modal = el(
    "div",
    {
      id: "previewModal",
      class: "modal-backdrop",
      onclick: (e) => {
        if (e.target === modal) close();
      },
    },
    el(
      "div",
      { class: "modal-card", role: "dialog", "aria-modal": "true" },
      el(
        "div",
        { class: "modal-head" },
        el("div", { class: "modal-title" }, title),
        el(
          "div",
          { class: "modal-actions" },
          el(
            "a",
            { href: url, target: "_blank", rel: "noopener", class: "btn small" },
            t("card.openTab")
          ),
          el(
            "a",
            { href: url, download: fileName, class: "btn primary small" },
            icon("download", 14),
            t("card.download")
          ),
          el(
            "button",
            { class: "icon-toggle", title: t("card.close"), onclick: close },
            icon("close", 16)
          )
        )
      ),
      body
    )
  );
  document.body.append(modal);
}

/** Renders formal academic crest, header nav, theme/lang switches, banner, and footer. */
export async function initLayout(active) {
  applyI18n();

  // Upgrade plain brand link into formal academic crest + subtitle
  const brandLink = document.querySelector(".site-header .brand");
  if (brandLink && !brandLink.closest(".brand-wrap")) {
    const wrap = el(
      "a",
      { href: "index.html", class: "brand-wrap" },
      el("span", { class: "brand-crest" }, icon("crest", 19)),
      el(
        "span",
        { class: "brand-text" },
        el("span", { class: "brand" }, t("brand")),
        el("span", { class: "brand-sub" }, t("brandSub"))
      )
    );
    brandLink.replaceWith(wrap);
  }

  const user = await getUser();
  const nav = document.getElementById("nav");
  const links = [
    ["index.html", t("nav.exams"), "home"],
    ["study.html", t("nav.study"), "study"],
    ["generate.html", t("nav.generate"), "generate"],
    ["upload.html", t("nav.upload"), "upload"],
  ];
  if (user && user.isAdmin) {
    links.push(["admin.html", t("nav.admin"), "admin"]);
  }
  nav.textContent = "";
  for (const [href, text, key] of links) {
    nav.append(el("a", { href, class: key === active ? "active" : "" }, text));
  }
  if (user) {
    const who = el("span", { class: "who" }, t("nav.hi", { name: user.name }));
    if (user.isAdmin) {
      who.append(el("span", { class: "badge admin" }, t("badge.admin")));
    }
    nav.append(who);
    nav.append(
      el(
        "button",
        {
          class: "link-btn",
          onclick: async () => {
            await signOut();
            location.href = "index.html";
          },
        },
        t("nav.logout")
      )
    );
  } else {
    nav.append(el("a", { href: "auth.html", class: active === "auth" ? "active" : "" }, t("nav.login")));
  }

  // Light / Dark academic theme button
  const isDark = () => document.documentElement.dataset.theme === "dark";
  const themeBtn = el(
    "button",
    {
      class: "icon-toggle",
      type: "button",
      title: t("theme.toggle"),
      "aria-label": t("theme.toggle"),
      onclick: () => {
        const nextDark = !isDark();
        if (nextDark) {
          document.documentElement.dataset.theme = "dark";
          localStorage.setItem("dt_theme", "dark");
        } else {
          delete document.documentElement.dataset.theme;
          localStorage.setItem("dt_theme", "light");
        }
        themeBtn.textContent = "";
        themeBtn.append(icon(nextDark ? "sun" : "moon", 15));
      },
    },
    icon(isDark() ? "sun" : "moon", 15)
  );
  nav.append(themeBtn);

  // Language switcher
  const switcher = el("div", { class: "lang-switch", role: "group", "aria-label": "Language" });
  for (const code of ["vi", "en"]) {
    switcher.append(
      el(
        "button",
        {
          class: `lang-btn ${getLang() === code ? "active" : ""}`,
          type: "button",
          "aria-pressed": String(getLang() === code),
          onclick: () => getLang() !== code && setLang(code),
        },
        code.toUpperCase()
      )
    );
  }
  nav.append(switcher);

  if (!useSupabase) {
    const banner = document.getElementById("banner");
    if (banner) {
      banner.hidden = false;
      banner.textContent = t("banner.demo");
    }
  }

  // Ensure formal academic footer is present
  if (!document.querySelector(".site-footer")) {
    document.body.append(
      el(
        "footer",
        { class: "site-footer" },
        el(
          "div",
          { class: "wrap footer-inner" },
          el("span", {}, `© ${new Date().getFullYear()} ${t("brand")} · HUS-VNU`),
          el("span", {}, t("footer.note"))
        )
      )
    );
  }

  return user;
}
