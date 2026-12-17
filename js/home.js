import { listExams, loadCatalog, getFileUrl, deleteExam, approveExam } from "./api.js";
import { el, initLayout } from "./ui.js";
import { t, label, dateLocale } from "./i18n.js";

const user = await initLayout("home");
const list = document.getElementById("list");
const status = document.getElementById("status");
const search = document.getElementById("search");
const semester = document.getElementById("semester");
const type = document.getElementById("type");

let exams = [];

function card(exam) {
  const isStatic = Boolean(exam.file_url);
  const isPending = exam.status === "pending";
  const canDelete = !isStatic && user && (user.isAdmin || user.id === exam.uploader_id);

  const actions = el("div", { class: "actions" });
  actions.append(
    el("button", {
      class: "btn primary small",
      onclick: async (e) => {
        e.target.disabled = true;
        try {
          const url = await getFileUrl(exam);
          const a = el("a", { href: url, download: exam.file_name, target: "_blank", rel: "noopener" });
          document.body.append(a);
          a.click();
          a.remove();
        } catch (err) {
          alert(err.message);
        } finally {
          e.target.disabled = false;
        }
      },
    }, t("card.download"))
  );

  if (!isStatic && isPending && user && user.isAdmin) {
    actions.append(
      el("button", {
        class: "btn small ok-btn",
        onclick: async (e) => {
          e.target.disabled = true;
          try {
            await approveExam(exam);
            exam.status = "approved";
            render();
          } catch (err) {
            alert(err.message);
            e.target.disabled = false;
          }
        },
      }, t("card.approve"))
    );
  }

  if (canDelete) {
    actions.append(
      el("button", {
        class: "btn small danger",
        onclick: async () => {
          if (!confirm(t("card.confirmDelete"))) return;
          try {
            await deleteExam(exam);
            exams = exams.filter((x) => x.id !== exam.id);
            render();
          } catch (err) {
            alert(err.message);
          }
        },
      }, t("card.delete"))
    );
  }

  const metaRow = el(
    "div",
    { class: "meta" },
    [exam.subject_code, label("type", exam.exam_type), `${exam.semester ? label("sem", exam.semester) : ""} ${exam.year}`.trim()]
      .filter(Boolean)
      .join(" · ")
  );
  if (isPending) {
    metaRow.append(" ", el("span", { class: "badge pending" }, t("badge.pending")));
  }

  const by = t("card.by", {
    name: exam.uploader_id ? exam.uploader_name : t("card.library"),
    date: new Date(exam.created_at).toLocaleDateString(dateLocale()),
  });
  return el(
    "article",
    { class: `card ${isPending ? "card-pending" : ""}` },
    metaRow,
    el("h3", {}, exam.title),
    el("p", { class: "desc" }, exam.description || ""),
    el("div", { class: "by" }, by),
    actions
  );
}

function render() {
  const q = search.value.trim().toLowerCase();
  const filtered = exams.filter(
    (e) =>
      (!q || e.title.toLowerCase().includes(q) || e.subject_code.toLowerCase().includes(q)) &&
      (!semester.value || e.semester === semester.value) &&
      (!type.value || e.exam_type === type.value)
  );
  list.textContent = "";
  filtered.forEach((e) => list.append(card(e)));
  status.className = "msg";
  status.textContent = filtered.length ? "" : exams.length ? t("home.noMatch") : t("home.empty");
}

try {
  exams = await listExams();
  render();
} catch (err) {
  exams = await loadCatalog();
  render();
  status.className = "msg error";
  status.textContent = t("home.loadError", { msg: err.message });
}

[search, semester, type].forEach((c) => c.addEventListener("input", render));
