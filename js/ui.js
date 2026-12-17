import { getUser, signOut, useSupabase } from "./api.js";
import { t, getLang, setLang, applyI18n } from "./i18n.js";

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

export function showMessage(target, text, type = "error") {
  target.textContent = text;
  target.className = `msg ${text ? type : ""}`;
}

/** Renders header nav, language switch and demo-mode banner. Returns the current user (or null). */
export async function initLayout(active) {
  applyI18n();
  const user = await getUser();
  const nav = document.getElementById("nav");
  const links = [
    ["index.html", t("nav.exams"), "home"],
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
      who.append(" ", el("span", { class: "badge admin" }, t("badge.admin")));
    }
    nav.append(who);
    nav.append(
      el("button", {
        class: "link-btn",
        onclick: async () => {
          await signOut();
          location.href = "index.html";
        },
      }, t("nav.logout"))
    );
  } else {
    nav.append(el("a", { href: "auth.html", class: active === "auth" ? "active" : "" }, t("nav.login")));
  }

  const switcher = el("div", { class: "lang-switch", role: "group", "aria-label": "Language" });
  for (const code of ["vi", "en"]) {
    switcher.append(
      el("button", {
        class: `lang-btn ${getLang() === code ? "active" : ""}`,
        "aria-pressed": String(getLang() === code),
        onclick: () => getLang() !== code && setLang(code),
      }, code.toUpperCase())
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
  return user;
}
