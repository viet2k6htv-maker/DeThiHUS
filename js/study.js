import { getStudyProgress, saveStudySession, listStudyAttempts, studySavesToCloud } from "./api.js";
import { el, icon, initLayout, showMessage } from "./ui.js";
import { t, dateLocale } from "./i18n.js";

const user = await initLayout("study");
const $ = (id) => document.getElementById(id);
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const COUNT_CHOICES = [10, 20, 40];

const views = ["setsView", "setupView", "runView", "resultView"];
function show(view) {
  for (const v of views) $(v).hidden = v !== view;
  window.scrollTo(0, 0);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const setCache = new Map();
async function loadSet(meta) {
  if (!setCache.has(meta.id)) {
    const res = await fetch(`quiz/${meta.file}`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    setCache.set(meta.id, await res.json());
  }
  return setCache.get(meta.id);
}

const isEssay = (set) => set.type === "essay";
const typeLabel = (type) => t(type === "essay" ? "study.typeEssay" : "study.typeMcq");

/* ---------- 1. Set list ---------- */
let index = [];

async function renderSets() {
  show("setsView");
  const hint = $("loginHint");
  hint.hidden = studySavesToCloud(user);
  hint.textContent = t("study.loginHint");

  const list = $("setsList");
  list.textContent = "";
  if (!index.length) {
    $("setsStatus").textContent = t("study.empty");
    return;
  }
  for (const meta of index) {
    const lastLine = el("div", { class: "by" }, t("study.never"));
    const card = el(
      "article",
      { class: "card" },
      el(
        "div",
        { class: "card-top" },
        el("span", { class: `type-tag ${meta.type === "essay" ? "outline" : ""}` }, typeLabel(meta.type)),
        el("span", { class: "badge" }, t("study.count", { n: meta.count }))
      ),
      el("h3", {}, meta.title),
      el("div", { class: "meta" }, el("span", { class: "subject-chip" }, icon("book", 13), meta.subject)),
      el(
        "div",
        { class: "card-foot" },
        lastLine,
        el(
          "div",
          { class: "actions" },
          el("button", { type: "button", class: "btn primary small", onclick: () => openSetup(meta) }, t("study.start"))
        )
      )
    );
    list.append(card);
    listStudyAttempts(meta.id, 1)
      .then(([last]) => {
        if (last) {
          lastLine.textContent = t("study.last", {
            score: last.score,
            total: last.total,
            date: new Date(last.created_at).toLocaleDateString(dateLocale()),
          });
        }
      })
      .catch(() => {});
  }
}

/* ---------- 2. Session setup ---------- */
let currentMeta = null;
let currentSet = null;
let progress = {};
let selectedTopics = new Set();
let selectedCount = 20;

function topicsOf(set) {
  return [...new Set(set.questions.map((q) => q.topic).filter(Boolean))];
}

function questionsInScope() {
  return currentSet.questions.filter((q) => !q.topic || selectedTopics.size === 0 || selectedTopics.has(q.topic));
}

function renderTopicPills() {
  const box = $("topicPills");
  box.textContent = "";
  const topics = topicsOf(currentSet);
  const all = selectedTopics.size === 0;
  box.append(
    el(
      "button",
      {
        type: "button",
        class: `subject-pill ${all ? "active" : ""}`,
        onclick: () => {
          selectedTopics = new Set();
          refreshSetup();
        },
      },
      t("study.allTopics")
    )
  );
  for (const topic of topics) {
    const n = currentSet.questions.filter((q) => q.topic === topic).length;
    box.append(
      el(
        "button",
        {
          type: "button",
          class: `subject-pill ${selectedTopics.has(topic) ? "active" : ""}`,
          onclick: () => {
            if (selectedTopics.has(topic)) selectedTopics.delete(topic);
            else selectedTopics.add(topic);
            if (selectedTopics.size === topics.length) selectedTopics = new Set();
            refreshSetup();
          },
        },
        topic,
        el("span", { class: "subject-count" }, `(${n})`)
      )
    );
  }
  $("topicPills").closest(".study-field").hidden = topics.length < 2;
}

function renderCountPills() {
  const box = $("countPills");
  box.textContent = "";
  const total = questionsInScope().length;
  const choices = COUNT_CHOICES.filter((c) => c < total);
  if (!choices.includes(selectedCount) && selectedCount !== Infinity) selectedCount = choices.length ? choices[choices.length - 1] : Infinity;
  for (const c of [...choices, Infinity]) {
    box.append(
      el(
        "button",
        {
          type: "button",
          class: `subject-pill ${selectedCount === c ? "active" : ""}`,
          onclick: () => {
            selectedCount = c;
            renderCountPills();
          },
        },
        c === Infinity ? t("study.all", { n: total }) : String(c)
      )
    );
  }
}

function wrongIdsInScope() {
  return questionsInScope()
    .filter((q) => progress[q.id] && progress[q.id].last_correct === false)
    .map((q) => q.id);
}

function refreshSetup() {
  renderTopicPills();
  renderCountPills();
  const ids = new Set(currentSet.questions.map((q) => q.id));
  const done = Object.keys(progress).filter((id) => ids.has(id)).length;
  const wrongAll = Object.entries(progress).filter(([id, p]) => ids.has(id) && p.last_correct === false).length;
  $("setupProgress").textContent = t("study.progressInfo", { done, total: currentSet.questions.length, wrong: wrongAll });
  const wrong = wrongIdsInScope();
  const btn = $("reviewWrongBtn");
  btn.disabled = wrong.length === 0;
  btn.textContent = wrong.length ? t("study.reviewWrong", { n: wrong.length }) : t("study.noWrong");
}

async function openSetup(meta) {
  try {
    currentMeta = meta;
    currentSet = await loadSet(meta);
  } catch (err) {
    showMessage($("setsStatus"), t("study.loadError", { msg: err.message }));
    return;
  }
  selectedTopics = new Set();
  selectedCount = 20;
  progress = {};
  show("setupView");
  $("setupType").textContent = typeLabel(currentSet.type);
  $("setupType").className = `type-tag ${isEssay(currentSet) ? "outline" : ""}`;
  $("setupSubject").textContent = currentSet.subject;
  $("setupTitle").textContent = currentSet.title;
  $("setupForecast").hidden = !currentSet.questions.some((q) => q.forecast);
  $("modeField").hidden = isEssay(currentSet);
  showMessage($("setupStatus"), "");
  refreshSetup();
  try {
    progress = await getStudyProgress(currentSet.id);
  } catch (err) {
    showMessage($("setupStatus"), t("study.saveError", { msg: err.message }));
  }
  refreshSetup();
}

$("backToSets").addEventListener("click", renderSets);
$("startBtn").addEventListener("click", () => {
  const pool = shuffle(questionsInScope());
  startSession(selectedCount === Infinity ? pool : pool.slice(0, selectedCount));
});
$("reviewWrongBtn").addEventListener("click", () => {
  const wrong = new Set(wrongIdsInScope());
  startSession(shuffle(currentSet.questions.filter((q) => wrong.has(q.id))));
});

/* ---------- 3. Running a session ---------- */
let session = null;

function startSession(questions) {
  if (!questions.length) return;
  const mode = isEssay(currentSet) ? "essay" : document.querySelector('input[name="mode"]:checked').value;
  session = {
    mode,
    idx: 0,
    items: questions.map((q) => ({
      q,
      order: q.options ? shuffle(q.options.map((_, i) => i)) : null,
      choice: null,
      draft: "",
      revealed: false,
      self: null,
    })),
  };
  show("runView");
  renderQuestion();
}

const answered = (item) => (session.mode === "essay" ? item.self !== null : item.choice !== null);
const isCorrect = (item) => (session.mode === "essay" ? item.self === "known" : item.choice === item.q.answer);
const optionText = (q, i) => (i === null || i === undefined ? t("study.noAnswer") : q.options[i]);

function letterFor(item, optIndex) {
  return LETTERS[item.order.indexOf(optIndex)];
}

function renderQuestion() {
  const { idx, items, mode } = session;
  const item = items[idx];
  const q = item.q;
  $("runCounter").textContent = t("study.qOf", { i: idx + 1, n: items.length });
  $("runBar").style.width = `${((idx + 1) / items.length) * 100}%`;
  $("runTopic").textContent = q.topic || currentSet.subject;
  $("runForecast").hidden = !q.forecast;
  $("runQuestion").textContent = q.q;
  const body = $("runBody");
  body.textContent = "";
  const feedback = $("runFeedback");
  feedback.textContent = "";
  feedback.className = "feedback";

  if (mode === "essay") {
    renderEssay(item, body, feedback);
  } else {
    const locked = mode === "practice" && item.choice !== null;
    item.order.forEach((optIndex, pos) => {
      let cls = "option";
      if (item.choice === optIndex) cls += " selected";
      if (locked) {
        if (optIndex === q.answer) cls += " correct";
        else if (item.choice === optIndex) cls += " wrong";
      }
      body.append(
        el(
          "button",
          {
            type: "button",
            class: cls,
            disabled: locked ? "" : null,
            onclick: () => choose(optIndex),
          },
          el("span", { class: "option-letter" }, LETTERS[pos]),
          el("span", { class: "option-text" }, q.options[optIndex])
        )
      );
    });
    if (locked) {
      const ok = item.choice === q.answer;
      feedback.className = `feedback ${ok ? "ok" : "bad"}`;
      feedback.textContent = ok
        ? t("study.correct")
        : t("study.wrong", { ans: `${letterFor(item, q.answer)}. ${q.options[q.answer]}` });
    }
  }

  $("prevBtn").disabled = idx === 0;
  const last = idx === items.length - 1;
  $("nextBtn").textContent = last ? t(mode === "test" ? "study.submit" : "study.finish") : t("study.next");
  renderNavigator();
}

function renderEssay(item, body, feedback) {
  const area = el("textarea", { class: "essay-input", rows: "7", placeholder: t("study.essayPh") });
  area.value = item.draft;
  area.addEventListener("input", () => (item.draft = area.value));
  body.append(area);

  if (!item.revealed) {
    body.append(
      el(
        "button",
        {
          type: "button",
          class: "btn subtle",
          onclick: () => {
            item.revealed = true;
            renderQuestion();
          },
        },
        icon("eye", 14),
        t("study.reveal")
      )
    );
    return;
  }

  body.append(
    el(
      "div",
      { class: "model-answer" },
      el("div", { class: "study-label" }, t("study.modelAnswer")),
      el("div", { class: "model-answer-text" }, item.q.answer || "—")
    ),
    el("div", { class: "study-label" }, t("study.selfAsk")),
    el(
      "div",
      { class: "actions" },
      el(
        "button",
        {
          type: "button",
          class: `btn small ok-btn ${item.self === "known" ? "is-picked" : ""}`,
          onclick: () => {
            item.self = "known";
            renderQuestion();
          },
        },
        icon("check", 14),
        t("study.selfKnown")
      ),
      el(
        "button",
        {
          type: "button",
          class: `btn small danger ${item.self === "unknown" ? "is-picked" : ""}`,
          onclick: () => {
            item.self = "unknown";
            renderQuestion();
          },
        },
        t("study.selfUnknown")
      )
    )
  );
  feedback.textContent = "";
}

function choose(optIndex) {
  const item = session.items[session.idx];
  if (session.mode === "practice" && item.choice !== null) return;
  item.choice = optIndex;
  renderQuestion();
}

function renderNavigator() {
  const nav = $("navigator");
  nav.textContent = "";
  const { items, idx, mode } = session;
  if (items.length > 60) {
    nav.hidden = true;
    return;
  }
  nav.hidden = false;
  items.forEach((item, i) => {
    let cls = "nav-dot";
    if (i === idx) cls += " current";
    if (answered(item)) {
      if (mode === "test") cls += " done";
      else cls += isCorrect(item) ? " right" : " miss";
    }
    nav.append(
      el(
        "button",
        {
          type: "button",
          class: cls,
          onclick: () => {
            session.idx = i;
            renderQuestion();
          },
        },
        String(i + 1)
      )
    );
  });
}

$("prevBtn").addEventListener("click", () => {
  if (session.idx > 0) {
    session.idx--;
    renderQuestion();
  }
});

$("nextBtn").addEventListener("click", () => {
  if (session.idx < session.items.length - 1) {
    session.idx++;
    renderQuestion();
    return;
  }
  const missing = session.items.filter((it) => !answered(it)).length;
  if (missing && !confirm(t("study.confirmSubmit", { n: missing }))) return;
  finishSession();
});

$("quitBtn").addEventListener("click", () => {
  if (confirm(t("study.confirmQuit"))) openSetup(currentMeta);
});

document.addEventListener("keydown", (e) => {
  if ($("runView").hidden || !session || session.mode === "essay") return;
  if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
  const item = session.items[session.idx];
  const key = e.key.toUpperCase();
  const pos = ["1", "2", "3", "4", "5", "6"].includes(key) ? Number(key) - 1 : LETTERS.indexOf(key);
  if (pos >= 0 && pos < item.order.length) {
    choose(item.order[pos]);
  } else if (e.key === "ArrowRight" || e.key === "Enter") {
    $("nextBtn").click();
  } else if (e.key === "ArrowLeft") {
    $("prevBtn").click();
  }
});

/* ---------- 4. Results ---------- */
async function finishSession() {
  const results = session.items.map((it) => ({ id: it.q.id, correct: isCorrect(it) }));
  const score = results.filter((r) => r.correct).length;
  const total = results.length;
  const pct = Math.round((score / total) * 100);

  show("resultView");
  $("resultPercent").textContent = `${pct}%`;
  $("resultScore").textContent = t("study.score", { score, total });
  $("resultMsg").textContent = t(pct >= 80 ? "study.msgGreat" : pct >= 50 ? "study.msgGood" : "study.msgKeep");

  const wrongItems = session.items.filter((it) => !isCorrect(it));
  const retry = $("retryWrongBtn");
  retry.hidden = wrongItems.length === 0;
  retry.textContent = t("study.retryWrong", { n: wrongItems.length });
  retry.onclick = () => startSession(shuffle(wrongItems.map((it) => it.q)));

  $("reviewHeading").textContent = t("study.reviewHeading", { n: wrongItems.length });
  const list = $("reviewList");
  list.textContent = "";
  if (!wrongItems.length) {
    list.append(el("p", { class: "msg ok" }, t("study.allCorrect")));
  }
  for (const it of wrongItems) {
    const q = it.q;
    const lines =
      session.mode === "essay"
        ? [el("div", { class: "model-answer-text" }, q.answer || "—")]
        : [
            el("div", { class: "review-bad" }, t("study.yourAnswer", { ans: optionText(q, it.choice) })),
            el("div", { class: "review-ok" }, t("study.correctAnswer", { ans: q.options[q.answer] })),
          ];
    list.append(
      el(
        "article",
        { class: "review-item" },
        q.topic ? el("div", { class: "by" }, q.topic) : null,
        el("div", { class: "review-q" }, q.q),
        ...lines
      )
    );
  }

  const saved = $("resultSaved");
  showMessage(saved, "");
  try {
    const res = await saveStudySession(currentSet.id, session.mode, results);
    showMessage(saved, t(res.savedTo === "cloud" ? "study.savedCloud" : "study.savedLocal"), "ok");
    progress = await getStudyProgress(currentSet.id);
  } catch (err) {
    showMessage(saved, t("study.saveError", { msg: err.message }));
  }
}

$("newRoundBtn").addEventListener("click", () => openSetup(currentMeta));
$("otherSetBtn").addEventListener("click", renderSets);

/* ---------- Boot ---------- */
try {
  const res = await fetch("quiz/index.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  index = await res.json();
} catch (err) {
  showMessage($("setsStatus"), t("study.loadError", { msg: err.message }));
}
renderSets();
