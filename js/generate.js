import {
  listGeneratedExams,
  saveGeneratedExam,
  listCustomPool,
  addCustomPoolQuestion,
  generateExamWithAI,
} from "./api.js";
import { el, icon, initLayout, showMessage } from "./ui.js";
import { t, dateLocale } from "./i18n.js";

const user = await initLayout("generate");
const isAdmin = Boolean(user && user.isAdmin);
const $ = (id) => document.getElementById(id);

const courseSelect = $("courseSelect");
const modeSelect = $("modeSelect");
const aiBox = $("aiBox");
const aiFocus = $("aiFocus");
const genMsg = $("genMsg");
const examSheet = $("examSheet");

let blueprints = [];
let currentPaper = null;
let showAnswers = false;

if (isAdmin) $("addPoolBtn").hidden = false;

modeSelect.addEventListener("change", () => {
  aiBox.hidden = modeSelect.value !== "ai";
});

function typesetMath(root) {
  const run = () => {
    if (window.renderMathInElement) {
      window.renderMathInElement(root, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
      });
    }
  };
  if (window.renderMathInElement) run();
  else window.addEventListener("load", run, { once: true });
}

/** Computes multi-year recurrence + due-cycle forecast score (55..96%). */
function scoreCandidate(item, currentYear = 2026) {
  const years = item.years || [];
  const span = 7;
  const freqRatio = Math.min(1, years.length / 5);
  const lastYear = years.length ? Math.max(...years) : currentYear - 3;
  const gap = currentYear - lastYear;
  // Patterns that appeared regularly (>=2 times) and skipped last year get a cycle-return boost
  const cycleBonus = years.length >= 2 && gap >= 2 ? 0.22 : gap === 1 ? -0.04 : 0.08;
  const raw = 0.48 + freqRatio * 0.34 + cycleBonus;
  const pct = Math.max(52, Math.min(95, Math.round(raw * 100)));
  return { pct, due: years.length >= 2 && gap >= 2, span };
}

function buildLocalPaper(bp, mode) {
  const currentYear = bp.CurrentYear || 2026;
  const questions = bp.slots.map((slot, sIdx) => {
    const scored = slot.pool.map((item) => ({
      item,
      ...scoreCandidate(item, currentYear),
    }));
    let chosen;
    if (mode === "forecast") {
      scored.sort((a, b) => b.pct - a.pct);
      chosen = scored[0];
    } else {
      chosen = scored[Math.floor(Math.random() * scored.length)];
    }
    return {
      slotIndex: sIdx,
      slot: slot.slot,
      topic: slot.topic,
      points: slot.points,
      itemId: chosen.item.id,
      pattern: chosen.item.pattern,
      years: chosen.item.years || [],
      forecastPct: chosen.pct,
      due: chosen.due,
      q: chosen.item.q,
      answer: chosen.item.answer,
    };
  });

  const codeNum = String(Math.floor(100 + Math.random() * 900));
  return {
    blueprintId: bp.id,
    subject: bp.subject,
    code: bp.code,
    faculty: bp.faculty,
    title: bp.title,
    duration: bp.duration,
    examCode: mode === "forecast" ? `FC-${currentYear}` : `MĐ-${codeNum}`,
    mode,
    questions,
  };
}

function swapQuestion(slotIndex) {
  if (!currentPaper) return;
  const bp = blueprints.find((b) => b.id === currentPaper.blueprintId);
  if (!bp || !bp.slots[slotIndex]) return;
  const slot = bp.slots[slotIndex];
  if (slot.pool.length < 2) return;
  const curId = currentPaper.questions[slotIndex].itemId;
  const others = slot.pool.filter((p) => p.id !== curId);
  const next = others[Math.floor(Math.random() * others.length)];
  const sc = scoreCandidate(next, bp.CurrentYear || 2026);
  currentPaper.questions[slotIndex] = {
    slotIndex,
    slot: slot.slot,
    topic: slot.topic,
    points: slot.points,
    itemId: next.id,
    pattern: next.pattern,
    years: next.years || [],
    forecastPct: sc.pct,
    due: sc.due,
    q: next.q,
    answer: next.answer,
  };
  renderPaper();
}

function renderLines(text) {
  const box = el("div", { class: "q-lines" });
  for (const line of String(text || "").split("\n")) {
    if (line.trim()) box.append(el("p", {}, line));
  }
  return box;
}

function renderPaper() {
  examSheet.textContent = "";
  if (!currentPaper) return;
  const p = currentPaper;
  const bp = blueprints.find((b) => b.id === p.blueprintId);

  const head = el(
    "header",
    { class: "sheet-header" },
    el(
      "div",
      { class: "sheet-org" },
      el("div", {}, t("gen.paperUni")),
      el("div", { class: "sheet-school" }, t("gen.paperSchool")),
      el("div", { class: "sheet-faculty" }, p.faculty || "")
    ),
    el(
      "div",
      { class: "sheet-title-box" },
      el("div", { class: "sheet-exam-title" }, (p.title || p.subject).toUpperCase()),
      el("div", { class: "sheet-sub" }, `${p.subject}${p.code ? ` (${p.code})` : ""}`),
      el("div", { class: "sheet-time" }, t("gen.paperTime", { m: p.duration || 90 })),
      p.examCode ? el("span", { class: "sheet-code" }, p.examCode) : null
    )
  );

  const qContainer = el("div", { class: "sheet-questions" });
  p.questions.forEach((q, idx) => {
    const badges = el("div", { class: "q-badges no-print" });
    if (p.mode === "ai") {
      badges.append(el("span", { class: "badge ok" }, t("gen.aiTag")));
      if (q.forecast_reason) badges.append(el("span", { class: "q-reason" }, q.forecast_reason));
    } else {
      if (p.mode === "forecast" && q.forecastPct) {
        badges.append(
          el(
            "span",
            { class: "badge pending" },
            `${t("gen.forecastBadge", { pct: q.forecastPct })}${q.due ? ` · ${t("gen.dueGap")}` : ""}`
          )
        );
      }
      if (q.years && q.years.length) {
        badges.append(el("span", { class: "badge" }, t("gen.years", { y: q.years.join(", ") })));
      }
      if (bp && bp.slots[idx] && bp.slots[idx].pool.length > 1) {
        badges.append(
          el(
            "button",
            { type: "button", class: "link-btn small-swap", onclick: () => swapQuestion(idx) },
            `↻ ${t("gen.swap")}`
          )
        );
      }
    }

    const qHead = el(
      "div",
      { class: "q-head" },
      el(
        "strong",
        {},
        `${q.slot || `Câu ${idx + 1}`} (${t("gen.points", { p: q.points ?? "—" })}): `
      ),
      el("span", { class: "q-topic" }, q.pattern ? `${q.topic} — ${q.pattern}` : q.topic || "")
    );

    const ansBlock = showAnswers
      ? el(
          "div",
          { class: "model-answer sheet-ans" },
          el("div", { class: "study-label" }, t("gen.paperAnsHead")),
          renderLines(q.answer)
        )
      : null;

    qContainer.append(el("section", { class: "sheet-q" }, qHead, badges, renderLines(q.q), ansBlock));
  });

  examSheet.append(head, qContainer);
  typesetMath(examSheet);
}

/* ---------- Modals: Gemini API Key & Admin Add Question ---------- */
function openKeyModal(retryAfter = false) {
  const input = el("input", {
    type: "password",
    placeholder: "AIzaSy...",
    value: localStorage.getItem("dt_gemini_key") || "",
  });
  const form = el(
    "form",
    { class: "form edit-form" },
    el("p", { class: "study-meta" }, t("gen.keyDesc")),
    el(
      "p",
      { class: "study-meta" },
      el("a", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener" }, "→ https://aistudio.google.com/apikey")
    ),
    input,
    el(
      "div",
      { class: "actions" },
      el("button", { type: "submit", class: "btn primary" }, t("edit.save")),
      el("button", { type: "button", class: "btn", onclick: () => modal.remove() }, t("edit.cancel"))
    )
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (v) localStorage.setItem("dt_gemini_key", v);
    else localStorage.removeItem("dt_gemini_key");
    modal.remove();
    if (retryAfter && v) $("buildBtn").click();
  });
  const modal = el(
    "div",
    { class: "modal-backdrop", onclick: (e) => { if (e.target === modal) modal.remove(); } },
    el("div", { class: "modal-card compact" }, el("div", { class: "modal-head" }, el("div", { class: "modal-title" }, t("gen.keyTitle"))), form)
  );
  document.body.append(modal);
}

function openAddPoolModal() {
  const bp = blueprints.find((b) => b.id === courseSelect.value);
  if (!bp) return;
  const fSlot = el("select", {}, ...bp.slots.map((s, i) => el("option", { value: String(i) }, `${s.slot} — ${s.topic}`)));
  const fPattern = el("input", { type: "text", placeholder: "vd: Phương trình Nernst & Pin nồng độ", required: "" });
  const fYears = el("input", { type: "text", placeholder: "2021, 2023, 2025", required: "" });
  const fQ = el("textarea", { rows: "4", placeholder: "Nội dung câu hỏi (hỗ trợ công thức LaTeX $...$)", required: "" });
  const fAns = el("textarea", { rows: "3", placeholder: "Đáp án / Hướng dẫn giải gợi ý", required: "" });
  const saveBtn = el("button", { type: "submit", class: "btn primary" }, t("edit.save"));

  const field = (lbl, node) => el("label", {}, el("span", {}, lbl), node);
  const form = el(
    "form",
    { class: "form edit-form" },
    field("Vị trí câu trong cấu trúc", fSlot),
    field("Dạng câu hỏi (Pattern)", fPattern),
    field("Các năm đã ra thi", fYears),
    field("Đề bài", fQ),
    field("Đáp án gợi ý", fAns),
    el("div", { class: "actions" }, saveBtn, el("button", { type: "button", class: "btn", onclick: () => modal.remove() }, t("edit.cancel")))
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const slotIdx = Number(fSlot.value);
    const years = fYears.value
      .split(/[^0-9]+/)
      .map(Number)
      .filter((n) => n >= 2000 && n <= 2100);
    const entry = {
      blueprint_id: bp.id,
      slot_index: slotIdx,
      pattern: fPattern.value.trim(),
      years,
      q: fQ.value.trim(),
      answer: fAns.value.trim(),
    };
    saveBtn.disabled = true;
    await addCustomPoolQuestion(entry);
    bp.slots[slotIdx].pool.push({ id: "custom-" + Date.now(), ...entry });
    modal.remove();
    buildCurrent();
  });
  const modal = el(
    "div",
    { class: "modal-backdrop", onclick: (e) => { if (e.target === modal) modal.remove(); } },
    el("div", { class: "modal-card compact" }, el("div", { class: "modal-head" }, el("div", { class: "modal-title" }, `${bp.subject} — Thêm câu hỏi`)), form)
  );
  document.body.append(modal);
}

/* ---------- Saved Papers List ---------- */
async function renderSavedList() {
  const items = await listGeneratedExams();
  $("savedHeading").textContent = t("gen.savedHeading", { n: items.length });
  const box = $("savedList");
  box.textContent = "";
  if (!items.length) {
    box.append(el("p", { class: "msg" }, t("gen.savedEmpty")));
    return;
  }
  for (const row of items) {
    const p = row.payload || {};
    box.append(
      el(
        "article",
        { class: "card" },
        el(
          "div",
          { class: "card-top" },
          el("span", { class: `type-tag ${row.mode === "ai" ? "outline" : ""}` }, row.mode === "ai" ? t("gen.aiTag") : row.mode.toUpperCase()),
          el("span", { class: "badge" }, row.subject || "")
        ),
        el("h3", {}, row.title || p.title || row.subject),
        el(
          "div",
          { class: "card-foot" },
          el("div", { class: "by" }, `${row.creator_name || "—"} · ${new Date(row.created_at).toLocaleDateString(dateLocale())}`),
          el(
            "div",
            { class: "actions" },
            el(
              "button",
              {
                type: "button",
                class: "btn subtle small",
                onclick: () => {
                  currentPaper = p;
                  renderPaper();
                  examSheet.scrollIntoView({ behavior: "smooth" });
                },
              },
              icon("eye", 14),
              t("gen.openPaper")
            )
          )
        )
      )
    );
  }
}

async function buildCurrent() {
  const bp = blueprints.find((b) => b.id === courseSelect.value);
  if (!bp) return;
  const mode = modeSelect.value;
  showMessage(genMsg, "");

  if (mode !== "ai") {
    currentPaper = buildLocalPaper(bp, mode);
    renderPaper();
    return;
  }

  const btn = $("buildBtn");
  btn.disabled = true;
  showMessage(genMsg, t("gen.buildingAi"), "ok");
  try {
    const ai = await generateExamWithAI({ blueprint: bp, focus: aiFocus.value.trim() });
    currentPaper = {
      blueprintId: bp.id,
      subject: bp.subject,
      code: bp.code,
      faculty: bp.faculty,
      title: ai.title || `${bp.title} (AI Forecast)`,
      duration: bp.duration,
      examCode: `AI-${bp.CurrentYear || 2026}`,
      mode: "ai",
      questions: ai.questions,
    };
    showMessage(genMsg, "");
    renderPaper();
  } catch (err) {
    if (err.code === "NEED_GEMINI_KEY") {
      showMessage(genMsg, "");
      openKeyModal(true);
    } else {
      showMessage(genMsg, err.message);
    }
  } finally {
    btn.disabled = false;
  }
}

$("buildBtn").addEventListener("click", buildCurrent);
$("toggleAnsBtn").addEventListener("click", () => {
  showAnswers = !showAnswers;
  renderPaper();
});
$("printBtn").addEventListener("click", () => window.print());
$("keyBtn").addEventListener("click", () => openKeyModal(false));
$("addPoolBtn").addEventListener("click", openAddPoolModal);
$("savePaperBtn").addEventListener("click", async () => {
  if (!currentPaper) return;
  await saveGeneratedExam(currentPaper);
  showMessage(genMsg, t("gen.savedOk"), "ok");
  await renderSavedList();
});
courseSelect.addEventListener("change", () => {
  if (modeSelect.value !== "ai") buildCurrent();
});

/* ---------- Boot ---------- */
const [bpRes, customPool] = await Promise.all([
  fetch("quiz/blueprints.json", { cache: "no-cache" }).then((r) => r.json()),
  listCustomPool(),
]);
blueprints = bpRes;
for (const c of customPool) {
  const bp = blueprints.find((b) => b.id === c.blueprint_id);
  if (bp && bp.slots[c.slot_index]) {
    bp.slots[c.slot_index].pool.push({
      id: c.id || "custom-" + Math.random(),
      pattern: c.pattern,
      years: c.years || [],
      q: c.q,
      answer: c.answer,
    });
  }
}

for (const bp of blueprints) {
  courseSelect.append(el("option", { value: bp.id }, `${bp.subject} (${bp.code})`));
}

buildCurrent();
renderSavedList();
