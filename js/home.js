import { listExams, loadCatalog, getFileUrl, deleteExam, approveExam, fileExt } from "./api.js";
import { el, icon, initLayout, openPreviewModal } from "./ui.js";
import { t, label, dateLocale } from "./i18n.js";

const user = await initLayout("home");
const heroUploadBtn = document.getElementById("heroUploadBtn");
if (heroUploadBtn) {
  heroUploadBtn.prepend(icon("upload", 16));
}

const list = document.getElementById("list");
const status = document.getElementById("status");
const resultsCount = document.getElementById("resultsCount");
const subjectBar = document.getElementById("subjectBar");
const search = document.getElementById("search");
const semester = document.getElementById("semester");
const type = document.getElementById("type");

const PREVIEWABLE = new Set(["pdf", "png", "jpg", "jpeg"]);
let exams = [];
let selectedSubject = "";

function updateStats() {
  const subjects = new Set(exams.map((e) => e.subject_code).filter(Boolean));
  const outlines = exams.filter((e) => e.exam_type === "Outline").length;
  document.getElementById("statTotal").textContent = String(exams.length);
  document.getElementById("statSubjects").textContent = String(subjects.size);
  document.getElementById("statExams").textContent = String(exams.length - outlines);
  document.getElementById("statOutlines").textContent = String(outlines);
}

function renderSubjectPills() {
  const counts = new Map();
  for (const e of exams) {
    const key = e.subject_code || "—";
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  subjectBar.textContent = "";
  const makePill = (subj, labelText, count) =>
    el(
      "button",
      {
        type: "button",
        class: `subject-pill ${selectedSubject === subj ? "active" : ""}`,
        onclick: () => {
          selectedSubject = selectedSubject === subj ? "" : subj;
          renderSubjectPills();
          render();
        },
      },
      labelText,
      el("span", { class: "subject-count" }, `(${count})`)
    );

  subjectBar.append(
    el(
      "button",
      {
        type: "button",
        class: `subject-pill ${selectedSubject === "" ? "active" : ""}`,
        onclick: () => {
          selectedSubject = "";
          renderSubjectPills();
          render();
        },
      },
      t("home.allSubjects"),
      el("span", { class: "subject-count" }, `(${exams.length})`)
    )
  );

  for (const [subj, count] of sorted) {
    subjectBar.append(makePill(subj, subj, count));
  }
}

function card(exam) {
  const isStatic = Boolean(exam.file_url);
  const isPending = exam.status === "pending";
  const canDelete = !isStatic && user && (user.isAdmin || user.id === exam.uploader_id);
  const ext = fileExt(exam.file_name || "");
  const canPreview = PREVIEWABLE.has(ext);

  const actions = el("div", { class: "actions" });

  if (canPreview) {
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "btn subtle small",
          onclick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
              const url = await getFileUrl(exam);
              openPreviewModal({ title: exam.title, url, ext, fileName: exam.file_name });
            } catch (err) {
              alert(err.message);
            } finally {
              btn.disabled = false;
            }
          },
        },
        icon("eye", 14),
        t("card.preview")
      )
    );
  }

  actions.append(
    el(
      "button",
      {
        type: "button",
        class: "btn primary small",
        onclick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const url = await getFileUrl(exam);
            const a = el("a", { href: url, download: exam.file_name, target: "_blank", rel: "noopener" });
            document.body.append(a);
            a.click();
            a.remove();
          } catch (err) {
            alert(err.message);
          } finally {
            btn.disabled = false;
          }
        },
      },
      icon("download", 14),
      t("card.download")
    )
  );

  if (!isStatic && isPending && user && user.isAdmin) {
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "btn small ok-btn",
          onclick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
              await approveExam(exam);
              exam.status = "approved";
              render();
            } catch (err) {
              alert(err.message);
              btn.disabled = false;
            }
          },
        },
        icon("check", 14),
        t("card.approve")
      )
    );
  }

  if (canDelete) {
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "btn small danger",
          onclick: async () => {
            if (!confirm(t("card.confirmDelete"))) return;
            try {
              await deleteExam(exam);
              exams = exams.filter((x) => x.id !== exam.id);
              updateStats();
              renderSubjectPills();
              render();
            } catch (err) {
              alert(err.message);
            }
          },
        },
        icon("trash", 14),
        t("card.delete")
      )
    );
  }

  const topRow = el(
    "div",
    { class: "card-top" },
    el("span", { class: `file-tag ${ext}` }, icon("file", 12), (ext || "FILE").toUpperCase()),
    el(
      "span",
      { class: `type-tag ${exam.exam_type === "Outline" ? "outline" : ""}` },
      label("type", exam.exam_type)
    )
  );

  const termStr = `${exam.semester ? label("sem", exam.semester) : ""} ${exam.year}`.trim();
  const metaRow = el(
    "div",
    { class: "meta" },
    el("span", { class: "subject-chip" }, icon("book", 13), exam.subject_code)
  );
  if (termStr) metaRow.append(el("span", {}, `· ${termStr}`));
  if (isPending) metaRow.append(el("span", { class: "badge pending" }, t("badge.pending")));

  const by = t("card.by", {
    name: exam.uploader_id ? exam.uploader_name : t("card.library"),
    date: new Date(exam.created_at).toLocaleDateString(dateLocale()),
  });

  return el(
    "article",
    { class: `card ${isPending ? "card-pending" : ""}` },
    topRow,
    el("h3", {}, exam.title),
    metaRow,
    exam.description ? el("p", { class: "desc" }, exam.description) : null,
    el("div", { class: "card-foot" }, el("div", { class: "by" }, by), actions)
  );
}

function render() {
  const q = search.value.trim().toLowerCase();
  const filtered = exams.filter(
    (e) =>
      (!selectedSubject || e.subject_code === selectedSubject) &&
      (!q || e.title.toLowerCase().includes(q) || e.subject_code.toLowerCase().includes(q)) &&
      (!semester.value || e.semester === semester.value) &&
      (!type.value || e.exam_type === type.value)
  );
  list.textContent = "";
  filtered.forEach((e) => list.append(card(e)));

  if (resultsCount) {
    resultsCount.textContent = t("home.resultsCount", {
      shown: filtered.length,
      total: exams.length,
    });
  }
  if (!status.classList.contains("error")) {
    status.className = "msg";
    status.textContent = filtered.length ? "" : exams.length ? t("home.noMatch") : t("home.empty");
  }
}

try {
  exams = await listExams();
  updateStats();
  renderSubjectPills();
  render();
} catch (err) {
  exams = await loadCatalog();
  updateStats();
  renderSubjectPills();
  status.className = "msg error";
  status.textContent = t("home.loadError", { msg: err.message });
  render();
}

[search, semester, type].forEach((c) =>
  c.addEventListener("input", () => {
    status.classList.remove("error");
    render();
  })
);
