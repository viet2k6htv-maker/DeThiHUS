import { signUp, signIn } from "./api.js";
import { initLayout, showMessage } from "./ui.js";
import { t } from "./i18n.js";

const user = await initLayout("auth");
if (user) location.replace(user.isAdmin ? "admin.html" : "upload.html");

const signupForm = document.getElementById("signupForm");
const loginForm = document.getElementById("loginForm");
const signupMsg = document.getElementById("signupMsg");
const loginMsg = document.getElementById("loginMsg");

// Tabs
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    const isSignup = tab.dataset.tab === "signup";
    signupForm.hidden = !isSignup;
    loginForm.hidden = isSignup;
  });
});
if (location.hash === "#login") document.querySelector('[data-tab="login"]').click();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(signupForm);
  const name = f.get("name").trim();
  const email = f.get("email").trim();
  const password = f.get("password");

  if (!name) return showMessage(signupMsg, t("auth.needName"));
  if (!EMAIL_RE.test(email)) return showMessage(signupMsg, t("auth.badEmail"));
  if (password.length < 6) return showMessage(signupMsg, t("auth.shortPw"));
  if (password !== f.get("confirm")) return showMessage(signupMsg, t("auth.mismatch"));

  const btn = signupForm.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const res = await signUp({ name, email, password });
    if (res.user) {
      location.href = res.user.isAdmin ? "admin.html" : "upload.html";
    } else {
      showMessage(signupMsg, res.message, "ok");
    }
  } catch (err) {
    showMessage(signupMsg, err.message);
  } finally {
    btn.disabled = false;
  }
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(loginForm);
  const btn = loginForm.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const res = await signIn({ email: f.get("email").trim(), password: f.get("password") });
    location.href = res.user && res.user.isAdmin ? "admin.html" : "upload.html";
  } catch (err) {
    showMessage(loginMsg, err.message);
  } finally {
    btn.disabled = false;
  }
});
