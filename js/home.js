import { listExams, loadCatalog, getFileUrl, deleteExam, approveExam, fileExt, updateExamMeta } from "./api.js";
import { el, icon, initLayout, openPreviewModal, showMessage } from "./ui.js";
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
const BASE_TYPES = ["Final", "Midterm", "Quiz", "Practice", "Exercise", "Lecture", "Textbook", "Lab", "Outline"];
let exams = [];
let selectedSubject = "";
const selected = new Set();
let lastFiltered = [];
const isAdmin = Boolean(user && user.isAdmin);

function allTypes() {
  const extra = [...new Set(exams.map((e) => e.exam_type).filter((x) => x && !BASE_TYPES.includes(x)))].sort();
  return [...BASE_TYPES, ...extra];
}

function renderTypeFilter() {
  const cur = type.value;
  type.textContent = "";
  type.append(el("option", { value: "" }, t("home.allTypes")));
  for (const v of allTypes()) {
    const o = el("option", { value: v }, label("type", v));
    if (v === cur) o.selected = true;
    type.append(o);
  }
}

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
              renderTypeFilter();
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

  if (isAdmin) {
    actions.append(el("button", { type: "button", class: "btn small", onclick: () => openEditor([exam]) }, t("edit.btn")));
  }

  const topRow = el(
    "div",
    { class: "card-top" },
    el("span", { class: `file-tag ${ext}` }, icon("file", 12), (ext || "FILE").toUpperCase()),
    el(
      "span",
      { class: `type-tag ${["Outline", "Lecture", "Textbook", "Lab"].includes(exam.exam_type) ? "outline" : ""}` },
      label("type", exam.exam_type)
    )
  );

  if (isAdmin) {
    const cb = el("input", { type: "checkbox", class: "pick", title: t("edit.select") });
    cb.checked = selected.has(exam.id);
    cb.addEventListener("change", () => {
      if (cb.checked) selected.add(exam.id);
      else selected.delete(exam.id);
      updateBulkBar();
    });
    topRow.prepend(cb);
  }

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
  lastFiltered = filtered;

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
  renderTypeFilter();
  renderSubjectPills();
  render();
} catch (err) {
  exams = await loadCatalog();
  updateStats();
  renderTypeFilter();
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

/* ---------- Admin: edit one or many documents ---------- */
const bulkBar = el("div", { class: "bulk-bar", hidden: "" });
document.body.append(bulkBar);

function updateBulkBar() {
  bulkBar.textContent = "";
  bulkBar.hidden = selected.size === 0;
  if (!selected.size) return;
  bulkBar.append(
    el("span", {}, t("edit.selected", { n: selected.size })),
    el("button", { type: "button", class: "btn primary small", onclick: () => openEditor(exams.filter((e) => selected.has(e.id))) }, t("edit.bulk")),
    el("button", { type: "button", class: "btn small", onclick: () => { selected.clear(); updateBulkBar(); render(); } }, t("edit.clear"))
  );
}

function openEditor(items) {
  const single = items.length === 1;
  const ex = items[0];
  const KEEP = "__keep";
  const CUSTOM = "__custom";
  const subjects = [...new Set(exams.map((e) => e.subject_code).filter(Boolean))].sort();
  const select = (values, prefix, current, withCustom = false) => {
    const s = el("select", {});
    if (!single) s.append(el("option", { value: KEEP }, t("edit.keep")));
    for (const v of values) {
      const o = el("option", { value: v }, v ? label(prefix, v) : "—");
      if (single && v === (current || "")) o.selected = true;
      s.append(o);
    }
    if (withCustom) s.append(el("option", { value: CUSTOM }, t("edit.customType")));
    return s;
  };
  const fTitle = el("input", { type: "text" });
  fTitle.value = ex.title || "";
  const fSubj = el("input", { type: "text", list: "subjList", placeholder: single ? "" : t("edit.keep") });
  if (single) fSubj.value = ex.subject_code || "";
  const fType = select(allTypes(), "type", ex.exam_type, true);
  const fCustomType = el("input", { type: "text", placeholder: t("edit.customTypePh"), hidden: "" });
  fType.addEventListener("change", () => {
    fCustomType.hidden = fType.value !== CUSTOM;
    if (!fCustomType.hidden) fCustomType.focus();
  });
  const fSem = select(["", "HK1", "HK2", "HK Hè"], "sem", ex.semester);
  const fYear = el("input", { type: "text", placeholder: single ? "2024-2025" : t("edit.keep") });
  if (single) fYear.value = ex.year || "";
  const msg = el("p", { class: "msg" });
  const saveBtn = el("button", { type: "submit", class: "btn primary" }, t("edit.save"));
  const field = (key, ...inputs) => el("label", {}, el("span", {}, t(key)), ...inputs);

  const form = el(
    "form",
    { class: "form edit-form" },
    single ? field("upload.fieldTitle", fTitle) : null,
    field("upload.subject", fSubj),
    el("datalist", { id: "subjList" }, ...subjects.map((s) => el("option", { value: s }))),
    el("div", { class: "row" }, field("upload.type", fType, fCustomType), field("upload.semester", fSem)),
    field("upload.year", fYear),
    el("div", { class: "actions" }, saveBtn, el("button", { type: "button", class: "btn", onclick: () => modal.remove() }, t("edit.cancel"))),
    msg
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const patch = {};
    if (single && fTitle.value.trim()) patch.title = fTitle.value.trim();
    if (fSubj.value.trim()) patch.subject_code = fSubj.value.trim();
    if (fType.value === CUSTOM) {
      if (!fCustomType.value.trim()) return fCustomType.focus();
      patch.exam_type = fCustomType.value.trim();
    } else if (fType.value !== KEEP) {
      patch.exam_type = fType.value;
    }
    if (fSem.value !== KEEP) patch.semester = fSem.value;
    const y = fYear.value.trim();
    if (y && !/^\d{4}-\d{4}$/.test(y)) return showMessage(msg, t("upload.badYear"));
    if (y || single) patch.year = y;
    if (!Object.keys(patch).length) return modal.remove();
    saveBtn.disabled = true;
    try {
      for (const x of items) {
        await updateExamMeta(x, patch);
        Object.assign(x, patch);
      }
      selected.clear();
      modal.remove();
      updateStats();
      renderTypeFilter();
      renderSubjectPills();
      render();
      updateBulkBar();
    } catch (err) {
      showMessage(msg, err.message);
      saveBtn.disabled = false;
    }
  });

  const title = single ? t("edit.title") : t("edit.bulkTitle", { n: items.length });
  const modal = el(
    "div",
    { class: "modal-backdrop", onclick: (e) => { if (e.target === modal) modal.remove(); } },
    el("div", { class: "modal-card compact" }, el("div", { class: "modal-head" }, el("div", { class: "modal-title" }, title)), form)
  );
  document.body.append(modal);
}

function openCategoryManager() {
  const fKind = el(
    "select",
    {},
    el("option", { value: "exam_type" }, t("edit.kindType")),
    el("option", { value: "subject_code" }, t("edit.kindSubject"))
  );
  const fFrom = el("select", {});
  const fTo = el("input", { type: "text", list: "catTargetList", required: "" });
  const targetList = el("datalist", { id: "catTargetList" });
  const msg = el("p", { class: "msg" });
  const saveBtn = el("button", { type: "submit", class: "btn primary" }, t("edit.save"));

  const populate = () => {
    const key = fKind.value;
    const counts = new Map();
    for (const e of exams) {
      const v = e[key] || "";
      if (v) counts.set(v, (counts.get(v) || 0) + 1);
    }
    fFrom.textContent = "";
    targetList.textContent = "";
    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    for (const [v, n] of entries) {
      const disp = key === "exam_type" ? label("type", v) : v;
      fFrom.append(el("option", { value: v }, `${disp} (${n})`));
    }
    const suggestions = key === "exam_type" ? allTypes() : entries.map(([v]) => v);
    for (const v of suggestions) targetList.append(el("option", { value: v }, key === "exam_type" ? label("type", v) : v));
    fTo.value = fFrom.value ? (key === "exam_type" ? label("type", fFrom.value) : fFrom.value) : "";
  };
  fKind.addEventListener("change", populate);
  fFrom.addEventListener("change", () => {
    fTo.value = fKind.value === "exam_type" ? label("type", fFrom.value) : fFrom.value;
  });
  populate();

  const field = (key, input) => el("label", {}, el("span", {}, t(key)), input);
  const form = el(
    "form",
    { class: "form edit-form" },
    field("upload.type", fKind),
    field("edit.from", fFrom),
    field("edit.to", fTo),
    targetList,
    el("div", { class: "actions" }, saveBtn, el("button", { type: "button", class: "btn", onclick: () => modal.remove() }, t("edit.cancel"))),
    msg
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = fKind.value;
    const fromVal = fFrom.value;
    let toVal = fTo.value.trim();
    if (!fromVal || !toVal) return;
    if (key === "exam_type") {
      const matchedCode = allTypes().find((c) => c.toLowerCase() === toVal.toLowerCase() || label("type", c).toLowerCase() === toVal.toLowerCase());
      if (matchedCode) toVal = matchedCode;
    }
    if (fromVal === toVal) return modal.remove();
    const targets = exams.filter((x) => x[key] === fromVal);
    saveBtn.disabled = true;
    try {
      for (const x of targets) {
        await updateExamMeta(x, { [key]: toVal });
        x[key] = toVal;
      }
      if (key === "subject_code" && selectedSubject === fromVal) selectedSubject = toVal;
      modal.remove();
      updateStats();
      renderTypeFilter();
      renderSubjectPills();
      render();
    } catch (err) {
      showMessage(msg, err.message);
      saveBtn.disabled = false;
    }
  });

  const modal = el(
    "div",
    { class: "modal-backdrop", onclick: (e) => { if (e.target === modal) modal.remove(); } },
    el("div", { class: "modal-card compact" }, el("div", { class: "modal-head" }, el("div", { class: "modal-title" }, t("edit.manageTitle"))), form)
  );
  document.body.append(modal);
}

if (isAdmin && resultsCount) {
  resultsCount.after(
    el(
      "div",
      { class: "actions" },
      el("button", { type: "button", class: "link-btn", onclick: openCategoryManager }, t("edit.manageCats")),
      el(
        "button",
        {
          type: "button",
          class: "link-btn",
          onclick: () => {
            lastFiltered.forEach((e) => selected.add(e.id));
            updateBulkBar();
            render();
          },
        },
        t("edit.selectVisible")
      )
    )
  );
}
