import { listExams, loadCatalog, getFileUrl, deleteExam, approveExam, fileExt, updateExamMeta } from "./api.js";
import { el, icon, initLayout, openPreviewModal, showMessage } from "./ui.js";
import { t, label } from "./i18n.js";

const user = await initLayout("home");
const isAdmin = Boolean(user && user.isAdmin);
const $ = (id) => document.getElementById(id);

const heroUploadBtn = $("heroUploadBtn");
if (heroUploadBtn) heroUploadBtn.prepend(icon("upload", 15));

const PREVIEWABLE = new Set(["pdf", "png", "jpg", "jpeg"]);
const BASE_TYPES = ["Final", "Midterm", "Quiz", "Practice", "Exercise", "Lecture", "Textbook", "Lab", "Outline"];

const COURSE_CODES = {
  "Hóa đại cương": "CHE1051, CHE1091",
  "Hoá Đại cương 1 + 2": "CHE1051, CHE1052",
  "Hữu cơ 1 + 2": "CHE2030, CHE2031",
  "Vật liệu vô cơ": "CHE3020",
  "Cơ sở hóa vật liệu": "CHE3021",
  "PP phân tích cấu trúc trong Vô cơ": "CHE3025",
  "TT Đất hiếm": "CHE3028",
  "Các PP phân tích CT & ĐL": "CHE3012",
  "Báo cáo TTĐL": "CHE2015",
  "Thực tập Hóa lý 1": "CHE2021",
  "Thực tập Hoá lý 2": "CHE2022",
  "Hóa Kỹ thuật": "CHE3040",
  "Giải tích 2": "MAT1092",
  "Đại số tuyến tính": "MAT1093",
  "Triết học": "PHI1006",
  "KTCT Mác - Lênin": "PEC1008",
  "Lịch sử Đảng": "HIS1001",
};

const GROUP_ORDER = [
  "grp.genChem",
  "grp.orgChem",
  "grp.inorgChem",
  "grp.analChem",
  "grp.physChem",
  "grp.mathSci",
  "grp.politics",
  "grp.other",
];

function groupOfSubject(subj) {
  const s = (subj || "").toLowerCase();
  if (/(hóa|hoá)\s*đại\s*cương/.test(s)) return "grp.genChem";
  if (/hữu\s*cơ|polime|polymer/.test(s)) return "grp.orgChem";
  if (/vô\s*cơ|vật\s*liệu|đất\s*hiếm|tinh\s*thể|phức\s*chất/.test(s)) return "grp.inorgChem";
  if (/phân\s*tích\s*ct|định\s*lượng|ttđl|sắc\s*k[ýí]|quang\s*phổ|hóa\s*phân\s*tích/.test(s)) return "grp.analChem";
  if (/(hóa|hoá)\s*lý|k[ỹĩ]\s*thuật|điện\s*(hóa|hoá)|nhiệt\s*động/.test(s)) return "grp.physChem";
  if (/giải\s*tích|đại\s*số|toán|xác\s*suất|vật\s*lý/.test(s)) return "grp.mathSci";
  if (/triết|lịch\s*sử\s*đảng|ktct|kinh\s*tế\s*chính\s*trị|tư\s*tưởng/.test(s)) return "grp.politics";
  return "grp.other";
}

let exams = [];
let activeSubject = null;
const selected = new Set();
let lastFiltered = [];

const subjectsView = $("subjectsView");
const subjectDetailView = $("subjectDetailView");
const disciplineGroups = $("disciplineGroups");
const yearGroups = $("yearGroups");
const subjectSearch = $("subjectSearch");
const search = $("search");
const type = $("type");
const status = $("status");
const detailStatus = $("detailStatus");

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

/* ---------- Navigation between Level 1 & Level 2 ---------- */
function currentSubjectFromUrl() {
  const params = new URLSearchParams(location.search);
  return params.get("mon") || null;
}

function openSubject(subj, push = true) {
  activeSubject = subj;
  selected.clear();
  updateBulkBar();
  if (push) {
    const url = subj ? `?mon=${encodeURIComponent(subj)}` : location.pathname;
    history.pushState({ mon: subj }, "", url);
  }
  renderView();
  window.scrollTo(0, 0);
}

window.addEventListener("popstate", () => {
  activeSubject = currentSubjectFromUrl();
  selected.clear();
  updateBulkBar();
  renderView();
});

$("backAllLink").addEventListener("click", (e) => {
  e.preventDefault();
  openSubject(null);
});

/* ---------- Level 1: Subjects grouped by discipline ---------- */
function renderSubjectsView() {
  subjectsView.hidden = false;
  subjectDetailView.hidden = true;

  const subjCounts = new Map();
  for (const e of exams) {
    const s = e.subject_code || "Chưa phân loại";
    subjCounts.set(s, (subjCounts.get(s) || 0) + 1);
  }
  $("archiveSummary").textContent = t("home.summary", {
    docs: exams.length,
    subjects: subjCounts.size,
  });

  const q = subjectSearch.value.trim().toLowerCase();
  disciplineGroups.textContent = "";

  // If user typed a search query on Level 1, show matching subjects AND matching exam rows
  const buckets = new Map(GROUP_ORDER.map((g) => [g, []]));
  for (const [subj, count] of subjCounts.entries()) {
    const code = COURSE_CODES[subj] || "";
    if (q && !subj.toLowerCase().includes(q) && !code.toLowerCase().includes(q)) continue;
    buckets.get(groupOfSubject(subj)).push({ subj, count, code });
  }

  let anyRendered = false;
  for (const gKey of GROUP_ORDER) {
    const rows = buckets.get(gKey);
    if (!rows.length) continue;
    anyRendered = true;
    rows.sort((a, b) => a.subj.localeCompare(b.subj, "vi"));

    const ul = el("div", { class: "gdh-list" });
    for (const r of rows) {
      ul.append(
        el(
          "a",
          {
            href: `?mon=${encodeURIComponent(r.subj)}`,
            class: "gdh-row gdh-subject-row",
            onclick: (e) => {
              e.preventDefault();
              openSubject(r.subj);
            },
          },
          el("span", { class: "gdh-subj-name" }, r.subj),
          el("span", { class: "gdh-subj-right" },
            r.code ? el("span", { class: "gdh-code" }, r.code) : null,
            el("span", { class: "gdh-count" }, t("home.itemUnit", { n: r.count }))
          )
        )
      );
    }

    disciplineGroups.append(
      el("section", { class: "gdh-section" }, el("h2", { class: "gdh-h2" }, t(gKey)), ul)
    );
  }

  // Also show direct matching documents when searching from Level 1
  if (q) {
    const direct = exams.filter(
      (e) => e.title.toLowerCase().includes(q) || (e.description || "").toLowerCase().includes(q)
    );
    if (direct.length) {
      anyRendered = true;
      const ul = el("div", { class: "gdh-list" });
      direct.slice(0, 40).forEach((e) => ul.append(examRow(e, true)));
      disciplineGroups.append(
        el(
          "section",
          { class: "gdh-section" },
          el("h2", { class: "gdh-h2" }, t("home.resultsCount", { shown: Math.min(40, direct.length), total: direct.length })),
          ul
        )
      );
    }
  }

  if (!status.classList.contains("error")) {
    status.textContent = anyRendered ? "" : t("home.noMatch");
  }
}

/* ---------- Level 2: Exams in one subject grouped by Academic Year ---------- */
function examRow(exam, showSubjPill = false) {
  const isStatic = Boolean(exam.file_url);
  const isPending = exam.status === "pending";
  const canDelete = !isStatic && user && (user.isAdmin || user.id === exam.uploader_id);
  const ext = fileExt(exam.file_name || "");
  const canPreview = PREVIEWABLE.has(ext);
  const code = COURSE_CODES[exam.subject_code] ? COURSE_CODES[exam.subject_code].split(",")[0].trim() : "";

  const semText = exam.semester ? label("semShort", exam.semester) : t("home.unknownSem");

  const mainTitle = el(
    "div",
    { class: "gdh-exam-main" },
    el("strong", { class: "gdh-exam-type" }, label("type", exam.exam_type)),
    el("span", { class: "gdh-exam-title" }, exam.title),
    showSubjPill ? el("span", { class: "gdh-pill" }, exam.subject_code) : null,
    ext ? el("span", { class: `gdh-pill ext-${ext}` }, ext.toUpperCase()) : null,
    isPending ? el("span", { class: "badge pending" }, t("badge.pending")) : null
  );

  const openDoc = async () => {
    try {
      const url = await getFileUrl(exam);
      if (canPreview) {
        openPreviewModal({ title: exam.title, url, ext, fileName: exam.file_name });
      } else {
        const a = el("a", { href: url, download: exam.file_name, target: "_blank", rel: "noopener" });
        document.body.append(a);
        a.click();
        a.remove();
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const right = el("div", { class: "gdh-exam-right" });
  if (code) right.append(el("span", { class: "gdh-code" }, code));

  right.append(
    el(
      "button",
      {
        type: "button",
        class: "gdh-act",
        title: t("card.download"),
        onclick: async (e) => {
          e.stopPropagation();
          const url = await getFileUrl(exam);
          const a = el("a", { href: url, download: exam.file_name, target: "_blank", rel: "noopener" });
          document.body.append(a);
          a.click();
          a.remove();
        },
      },
      icon("download", 14)
    )
  );

  if (!isStatic && isPending && isAdmin) {
    right.append(
      el(
        "button",
        {
          type: "button",
          class: "gdh-act ok",
          onclick: async (e) => {
            e.stopPropagation();
            await approveExam(exam);
            exam.status = "approved";
            renderView();
          },
        },
        t("card.approve")
      )
    );
  }

  if (isAdmin) {
    right.append(
      el(
        "button",
        {
          type: "button",
          class: "gdh-act",
          onclick: (e) => {
            e.stopPropagation();
            openEditor([exam]);
          },
        },
        t("edit.btn")
      )
    );
  }

  if (canDelete) {
    right.append(
      el(
        "button",
        {
          type: "button",
          class: "gdh-act danger",
          onclick: async (e) => {
            e.stopPropagation();
            if (!confirm(t("card.confirmDelete"))) return;
            await deleteExam(exam);
            exams = exams.filter((x) => x.id !== exam.id);
            renderTypeFilter();
            renderView();
          },
        },
        t("card.delete")
      )
    );
  }

  const row = el(
    "div",
    {
      class: `gdh-row gdh-exam-row ${isPending ? "row-pending" : ""}`,
      role: "button",
      tabindex: "0",
      onclick: openDoc,
      onkeydown: (e) => {
        if (e.key === "Enter") openDoc();
      },
    },
    el("span", { class: "gdh-sem" }, semText),
    mainTitle,
    right
  );

  if (isAdmin) {
    const cb = el("input", {
      type: "checkbox",
      class: "pick",
      title: t("edit.select"),
      onclick: (e) => e.stopPropagation(),
    });
    cb.checked = selected.has(exam.id);
    cb.addEventListener("change", () => {
      if (cb.checked) selected.add(exam.id);
      else selected.delete(exam.id);
      updateBulkBar();
    });
    row.prepend(cb);
  }

  return row;
}

function formatYearHeading(y) {
  return y ? y.replace("-", "–") : t("home.unknownYear");
}

function renderSubjectDetailView() {
  subjectsView.hidden = true;
  subjectDetailView.hidden = false;

  const subj = activeSubject;
  $("crumbSubject").textContent = subj;
  $("detailTitle").textContent = subj;

  const allInSubj = exams.filter((e) => (e.subject_code || "Chưa phân loại") === subj);
  const code = COURSE_CODES[subj];
  $("detailMeta").textContent =
    t("home.subMeta", { n: allInSubj.length }) + (code ? " " + t("home.codeLabel", { code }) : "");

  const q = search.value.trim().toLowerCase();
  const filtered = allInSubj.filter(
    (e) =>
      (!q || e.title.toLowerCase().includes(q) || (e.description || "").toLowerCase().includes(q)) &&
      (!type.value || e.exam_type === type.value)
  );
  lastFiltered = filtered;

  // Group by academic year (newest first, empty year at the bottom)
  const byYear = new Map();
  for (const e of filtered) {
    const y = (e.year || "").trim();
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(e);
  }
  const years = [...byYear.keys()].sort((a, b) => {
    if (!a) return 1;
    if (!b) return -1;
    return b.localeCompare(a);
  });

  yearGroups.textContent = "";
  for (const y of years) {
    const items = byYear.get(y);
    const list = el("div", { class: "gdh-list" });
    items.forEach((e) => list.append(examRow(e)));
    yearGroups.append(
      el("section", { class: "gdh-section" }, el("h2", { class: "gdh-h2" }, formatYearHeading(y)), list)
    );
  }

  detailStatus.textContent = filtered.length ? "" : allInSubj.length ? t("home.noMatch") : t("home.empty");
}

function renderView() {
  if (activeSubject) renderSubjectDetailView();
  else renderSubjectsView();
}

/* ---------- Admin: edit one or many documents & manage categories ---------- */
const bulkBar = el("div", { class: "bulk-bar", hidden: "" });
document.body.append(bulkBar);

function updateBulkBar() {
  bulkBar.textContent = "";
  bulkBar.hidden = selected.size === 0;
  if (!selected.size) return;
  bulkBar.append(
    el("span", {}, t("edit.selected", { n: selected.size })),
    el("button", { type: "button", class: "btn primary small", onclick: () => openEditor(exams.filter((e) => selected.has(e.id))) }, t("edit.bulk")),
    el("button", { type: "button", class: "btn small", onclick: () => { selected.clear(); updateBulkBar(); renderView(); } }, t("edit.clear"))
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
      renderTypeFilter();
      if (activeSubject && patch.subject_code && !exams.some((e) => e.subject_code === activeSubject)) {
        openSubject(patch.subject_code);
      } else {
        renderView();
      }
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
    el("option", { value: "subject_code" }, t("edit.kindSubject")),
    el("option", { value: "exam_type" }, t("edit.kindType"))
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
      modal.remove();
      renderTypeFilter();
      if (key === "subject_code" && activeSubject === fromVal) openSubject(toVal);
      else renderView();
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

if (isAdmin) {
  $("adminTopActions").append(
    el("button", { type: "button", class: "link-btn", onclick: openCategoryManager }, t("edit.manageCats"))
  );
  $("adminDetailActions").append(
    el(
      "button",
      {
        type: "button",
        class: "link-btn",
        onclick: () => {
          lastFiltered.forEach((e) => selected.add(e.id));
          updateBulkBar();
          renderView();
        },
      },
      t("edit.selectVisible")
    )
  );
}

/* ---------- Boot ---------- */
activeSubject = currentSubjectFromUrl();
try {
  exams = await listExams();
} catch (err) {
  exams = await loadCatalog();
  status.className = "msg error";
  status.textContent = t("home.loadError", { msg: err.message });
}
renderTypeFilter();
renderView();

subjectSearch.addEventListener("input", renderSubjectsView);
[search, type].forEach((c) => c.addEventListener("input", renderSubjectDetailView));
