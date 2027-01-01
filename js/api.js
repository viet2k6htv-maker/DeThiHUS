import { CONFIG } from "./config.js";
import { t } from "./i18n.js";

export const useSupabase = Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
export const backendName = useSupabase ? "Supabase" : "Local demo";

/* ---------- shared helpers ---------- */
export function fileExt(name) {
  return (name.split(".").pop() || "").toLowerCase();
}

export function validateFile(file) {
  if (!file) return t("err.noFile");
  if (!CONFIG.ALLOWED_EXT.includes(fileExt(file.name))) {
    return t("err.badType", { types: CONFIG.ALLOWED_EXT.join(", ") });
  }
  if (file.size > CONFIG.MAX_FILE_MB * 1024 * 1024) {
    return t("err.tooLarge", { mb: CONFIG.MAX_FILE_MB });
  }
  return null;
}

function isConfiguredAdminEmail(email) {
  return Boolean(email && CONFIG.ADMIN_EMAIL && email.toLowerCase() === CONFIG.ADMIN_EMAIL.toLowerCase());
}

/* ---------- Supabase backend ---------- */
let sbPromise = null;
function getSb() {
  if (!sbPromise) {
    sbPromise = import("https://esm.sh/@supabase/supabase-js@2").then((m) =>
      m.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
    );
  }
  return sbPromise;
}

async function fetchSbProfile(sb, authUser) {
  if (!authUser) return null;
  const fallbackName = (authUser.user_metadata && authUser.user_metadata.name) || authUser.email;
  const { data } = await sb.from("profiles").select("*").eq("id", authUser.id).maybeSingle();
  const role = (data && data.role) || (isConfiguredAdminEmail(authUser.email) ? "admin" : "user");
  const banned = Boolean(data && data.banned);
  return {
    id: authUser.id,
    email: authUser.email,
    name: (data && data.name) || fallbackName,
    role,
    banned,
    isAdmin: role === "admin" && !banned,
  };
}

const sbBackend = {
  async getUser() {
    const sb = await getSb();
    const { data } = await sb.auth.getSession();
    return fetchSbProfile(sb, data.session && data.session.user);
  },
  async signUp({ name, email, password }) {
    const sb = await getSb();
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
    if (error) throw new Error(error.message);
    if (!data.session) {
      return { user: null, message: t("msg.confirmEmail") };
    }
    return { user: await fetchSbProfile(sb, data.user) };
  },
  async signIn({ email, password }) {
    const sb = await getSb();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return { user: await fetchSbProfile(sb, data.user) };
  },
  async signOut() {
    const sb = await getSb();
    await sb.auth.signOut();
  },
  async listExams() {
    const sb = await getSb();
    const { data, error } = await sb.from("exams").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data;
  },
  async addExam(meta, file) {
    const sb = await getSb();
    const user = await this.getUser();
    if (!user) throw new Error(t("err.loginRequired"));
    if (user.banned) throw new Error(t("err.banned"));
    const path = `${user.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const up = await sb.storage.from(CONFIG.STORAGE_BUCKET).upload(path, file);
    if (up.error) throw new Error(up.error.message);
    const status = user.isAdmin ? "approved" : "pending";
    const row = {
      title: meta.title,
      subject_code: meta.subjectCode,
      semester: meta.semester,
      year: meta.year,
      exam_type: meta.examType,
      description: meta.description,
      file_path: path,
      file_name: file.name,
      uploader_id: user.id,
      uploader_name: user.name,
      status,
    };
    const { error } = await sb.from("exams").insert(row);
    if (error) throw new Error(error.message);
    return { status };
  },
  async approveExam(exam) {
    const sb = await getSb();
    const { error } = await sb.from("exams").update({ status: "approved" }).eq("id", exam.id);
    if (error) throw new Error(error.message);
  },
  async getFileUrl(exam) {
    const sb = await getSb();
    return sb.storage.from(CONFIG.STORAGE_BUCKET).getPublicUrl(exam.file_path).data.publicUrl;
  },
  async deleteExam(exam) {
    const sb = await getSb();
    await sb.storage.from(CONFIG.STORAGE_BUCKET).remove([exam.file_path]);
    const { error } = await sb.from("exams").delete().eq("id", exam.id);
    if (error) throw new Error(error.message);
  },
  async listUsers() {
    const sb = await getSb();
    const { data, error } = await sb.from("profiles").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data;
  },
  async setUserBanned(userId, banned) {
    const sb = await getSb();
    const { error } = await sb.from("profiles").update({ banned }).eq("id", userId);
    if (error) throw new Error(error.message);
  },
};

/* ---------- Local demo backend (browser only) ---------- */
const LS_USERS = "dt_users";
const LS_SESSION = "dt_session";
const LS_EXAMS = "dt_exams";

const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("dethi", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbOp(mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const req = fn(tx.objectStore("files"));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}

function mapLocalUser(u) {
  if (!u) return null;
  const role = u.role === "admin" || isConfiguredAdminEmail(u.email) ? "admin" : "user";
  const banned = Boolean(u.banned);
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role,
    banned,
    isAdmin: role === "admin" && !banned,
  };
}

const localBackend = {
  async getUser() {
    const id = localStorage.getItem(LS_SESSION);
    const u = read(LS_USERS, []).find((x) => x.id === id);
    return mapLocalUser(u);
  },
  async signUp({ name, email, password }) {
    const users = read(LS_USERS, []);
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error(t("err.emailTaken"));
    }
    const role = isConfiguredAdminEmail(email) ? "admin" : "user";
    const user = {
      id: crypto.randomUUID(),
      name,
      email,
      role,
      banned: false,
      created_at: new Date().toISOString(),
      hash: await sha256(password),
    };
    users.push(user);
    write(LS_USERS, users);
    localStorage.setItem(LS_SESSION, user.id);
    return { user: mapLocalUser(user) };
  },
  async signIn({ email, password }) {
    const hash = await sha256(password);
    const u = read(LS_USERS, []).find((x) => x.email.toLowerCase() === email.toLowerCase() && x.hash === hash);
    if (!u) throw new Error(t("err.wrongCreds"));
    localStorage.setItem(LS_SESSION, u.id);
    return { user: mapLocalUser(u) };
  },
  async signOut() {
    localStorage.removeItem(LS_SESSION);
  },
  async listExams() {
    const user = await this.getUser();
    const all = read(LS_EXAMS, []).map((e) => ({ status: "approved", ...e }));
    const visible = all.filter(
      (e) => e.status === "approved" || (user && (user.isAdmin || user.id === e.uploader_id))
    );
    return visible.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async addExam(meta, file) {
    const user = await this.getUser();
    if (!user) throw new Error(t("err.loginRequired"));
    if (user.banned) throw new Error(t("err.banned"));
    const id = crypto.randomUUID();
    await idbOp("readwrite", (s) => s.put(file, id));
    const status = user.isAdmin ? "approved" : "pending";
    const exams = read(LS_EXAMS, []);
    exams.push({
      id,
      title: meta.title,
      subject_code: meta.subjectCode,
      semester: meta.semester,
      year: meta.year,
      exam_type: meta.examType,
      description: meta.description,
      file_path: id,
      file_name: file.name,
      uploader_id: user.id,
      uploader_name: user.name,
      status,
      created_at: new Date().toISOString(),
    });
    write(LS_EXAMS, exams);
    return { status };
  },
  async approveExam(exam) {
    const user = await this.getUser();
    if (!user || !user.isAdmin) throw new Error(t("err.adminOnly"));
    const exams = read(LS_EXAMS, []).map((e) => (e.id === exam.id ? { ...e, status: "approved" } : e));
    write(LS_EXAMS, exams);
  },
  async getFileUrl(exam) {
    const blob = await idbOp("readonly", (s) => s.get(exam.file_path));
    if (!blob) throw new Error(t("err.fileMissing"));
    return URL.createObjectURL(blob);
  },
  async deleteExam(exam) {
    const user = await this.getUser();
    if (!user || (!user.isAdmin && user.id !== exam.uploader_id)) {
      throw new Error(t("err.adminOnly"));
    }
    await idbOp("readwrite", (s) => s.delete(exam.file_path));
    write(LS_EXAMS, read(LS_EXAMS, []).filter((e) => e.id !== exam.id));
  },
  async listUsers() {
    const user = await this.getUser();
    if (!user || !user.isAdmin) throw new Error(t("err.adminOnly"));
    return read(LS_USERS, [])
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role === "admin" || isConfiguredAdminEmail(u.email) ? "admin" : "user",
        banned: Boolean(u.banned),
        created_at: u.created_at || new Date().toISOString(),
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async setUserBanned(userId, banned) {
    const user = await this.getUser();
    if (!user || !user.isAdmin) throw new Error(t("err.adminOnly"));
    const users = read(LS_USERS, []).map((u) => (u.id === userId ? { ...u, banned: Boolean(banned) } : u));
    write(LS_USERS, users);
  },
};

const META_FIELDS = ["title", "subject_code", "exam_type", "semester", "year"];
const TAXONOMY_KEY = "__site_taxonomy__";
let metaCachePromise = null;

function fetchAllMeta() {
  if (!useSupabase) return Promise.resolve({});
  if (!metaCachePromise) {
    metaCachePromise = (async () => {
      try {
        const sb = await getSb();
        const { data, error } = await sb.from("exam_meta").select("*");
        if (error) return {};
        return Object.fromEntries(data.map((r) => [r.file, r]));
      } catch {
        return {};
      }
    })();
  }
  return metaCachePromise;
}

export async function loadTaxonomy() {
  const fallback = read("dt_taxonomy", {});
  if (!useSupabase) return fallback;
  const all = await fetchAllMeta();
  const row = all[TAXONOMY_KEY];
  if (!row || !row.title) return fallback;
  try {
    return JSON.parse(row.title) || {};
  } catch {
    return fallback;
  }
}

export async function saveTaxonomy(tax) {
  write("dt_taxonomy", tax);
  if (!useSupabase) return;
  const sb = await getSb();
  const { error } = await sb.from("exam_meta").upsert({
    file: TAXONOMY_KEY,
    title: JSON.stringify(tax),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  metaCachePromise = null;
}

/** Admin only. patch: subset of title, subject_code, exam_type, semester, year. */
export async function updateExamMeta(exam, patch) {
  if (!useSupabase) throw new Error(t("err.adminOnly"));
  const sb = await getSb();
  const { error } = exam.file_url
    ? await sb.from("exam_meta").upsert({ file: exam.file_name, ...patch, updated_at: new Date().toISOString() })
    : await sb.from("exams").update(patch).eq("id", exam.id);
  if (error) throw new Error(error.message);
  metaCachePromise = null;
}

/* ---------- Static catalog (files shipped with the site: catalog.json + files/) ---------- */
export async function loadCatalog() {
  try {
    const res = await fetch("catalog.json", { cache: "no-cache" });
    if (!res.ok) return [];
    const items = await res.json();
    const overrides = await fetchAllMeta();
    for (const i of items) {
      const o = overrides[i.file];
      if (o) for (const k of META_FIELDS) if (o[k] != null) i[k] = o[k];
    }
    return items.map((i) => ({
      id: "static-" + i.file,
      title: i.title,
      subject_code: i.subject_code,
      semester: i.semester || "",
      year: i.year || "",
      exam_type: i.exam_type,
      description: i.description || "",
      file_name: i.file,
      file_url: "files/" + encodeURIComponent(i.file),
      uploader_id: null,
      uploader_name: "",
      status: "approved",
      created_at: i.added || "2026-12-17T00:00:00Z",
    }));
  } catch {
    return [];
  }
}

const backend = useSupabase ? sbBackend : localBackend;
export const getUser = () => backend.getUser();
export const signUp = (d) => backend.signUp(d);
export const signIn = (d) => backend.signIn(d);
export const signOut = () => backend.signOut();
export const addExam = (m, f) => backend.addExam(m, f);
export const approveExam = (e) => backend.approveExam(e);
export const getFileUrl = async (e) => (e.file_url ? e.file_url : backend.getFileUrl(e));
export const deleteExam = (e) => (e.file_url ? Promise.resolve() : backend.deleteExam(e));
export const listUploadedExams = () => backend.listExams();
export const listUsers = () => backend.listUsers();
export const setUserBanned = (id, banned) => backend.setUserBanned(id, banned);
export async function listExams() {
  const [catalog, uploaded] = await Promise.all([loadCatalog(), backend.listExams()]);
  return [...uploaded, ...catalog];
}

/* ---------- Study (revision) progress ----------
   Signed-in members on Supabase: saved to study_progress / study_attempts.
   Everyone else: saved in this browser's localStorage. */
function localStudyKey(user) {
  return `dt_study_${user ? user.id : "guest"}`;
}

function readLocalStudy(user) {
  const store = read(localStudyKey(user), null);
  return store && store.progress && store.attempts ? store : { progress: {}, attempts: [] };
}

export function studySavesToCloud(user) {
  return Boolean(useSupabase && user);
}

export async function getStudyProgress(setId) {
  const user = await getUser();
  if (studySavesToCloud(user)) {
    try {
      const sb = await getSb();
      const { data, error } = await sb
        .from("study_progress")
        .select("question_id,last_correct,wrong_count")
        .eq("user_id", user.id)
        .eq("set_id", setId);
      if (error) throw new Error(error.message);
      return Object.fromEntries(
        data.map((r) => [r.question_id, { last_correct: r.last_correct, wrong_count: r.wrong_count }])
      );
    } catch {
      return readLocalStudy(user).progress[setId] || {};
    }
  }
  return readLocalStudy(user).progress[setId] || {};
}

/** results: [{ id, correct }] */
export async function saveStudySession(setId, mode, results) {
  const user = await getUser();
  const score = results.filter((r) => r.correct).length;
  const total = results.length;
  const prev = await getStudyProgress(setId);
  const now = new Date().toISOString();
  const rows = results.map((r) => ({
    question_id: r.id,
    last_correct: r.correct,
    wrong_count: ((prev[r.id] && prev[r.id].wrong_count) || 0) + (r.correct ? 0 : 1),
  }));

  if (studySavesToCloud(user)) {
    try {
      const sb = await getSb();
      if (rows.length) {
        const up = await sb
          .from("study_progress")
          .upsert(rows.map((r) => ({ ...r, user_id: user.id, set_id: setId, updated_at: now })));
        if (up.error) throw new Error(up.error.message);
      }
      const ins = await sb.from("study_attempts").insert({ user_id: user.id, set_id: setId, mode, score, total });
      if (ins.error) throw new Error(ins.error.message);
      return { score, total, savedTo: "cloud" };
    } catch {
      // Fall back to local browser storage if study tables haven't been created yet
    }
  }

  const store = readLocalStudy(user);
  const setProgress = { ...(store.progress[setId] || {}) };
  for (const r of rows) setProgress[r.question_id] = { last_correct: r.last_correct, wrong_count: r.wrong_count };
  store.progress[setId] = setProgress;
  store.attempts.push({ set_id: setId, mode, score, total, created_at: now });
  store.attempts = store.attempts.slice(-200);
  write(localStudyKey(user), store);
  return { score, total, savedTo: "local" };
}

export async function listStudyAttempts(setId, limit = 5) {
  const user = await getUser();
  if (studySavesToCloud(user)) {
    try {
      const sb = await getSb();
      const { data, error } = await sb
        .from("study_attempts")
        .select("set_id,mode,score,total,created_at")
        .eq("user_id", user.id)
        .eq("set_id", setId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return data;
    } catch {
      // Fall back to local browser storage if study tables haven't been created yet
    }
  }
  return readLocalStudy(user)
    .attempts.filter((a) => a.set_id === setId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

/* ---------- Exam Builder: saved papers, custom blueprint pool & AI ---------- */
const LS_SAVED_PAPERS = "dt_generated_exams";
const LS_CUSTOM_POOL = "dt_blueprint_pool";

export async function listGeneratedExams() {
  const local = read(LS_SAVED_PAPERS, []);
  if (!useSupabase) return local;
  try {
    const sb = await getSb();
    const { data, error } = await sb
      .from("generated_exams")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) return local;
    return data;
  } catch {
    return local;
  }
}

export async function saveGeneratedExam(paper) {
  const user = await getUser();
  const row = {
    title: paper.title,
    subject: paper.subject,
    mode: paper.mode,
    payload: paper,
    creator_id: user ? user.id : null,
    creator_name: user ? user.name : "Guest",
    created_at: new Date().toISOString(),
  };
  if (useSupabase && user) {
    try {
      const sb = await getSb();
      const { data, error } = await sb.from("generated_exams").insert(row).select("*").single();
      if (!error && data) return { row: data, savedTo: "cloud" };
    } catch {
      // Fallback to localStorage if table hasn't been created yet
    }
  }
  const local = read(LS_SAVED_PAPERS, []);
  const saved = { id: crypto.randomUUID(), ...row };
  local.unshift(saved);
  write(LS_SAVED_PAPERS, local.slice(0, 30));
  return { row: saved, savedTo: "local" };
}

export async function listCustomPool() {
  const local = read(LS_CUSTOM_POOL, []);
  if (!useSupabase) return local;
  try {
    const sb = await getSb();
    const { data, error } = await sb.from("blueprint_questions").select("*");
    if (error) return local;
    return data;
  } catch {
    return local;
  }
}

export async function addCustomPoolQuestion(entry) {
  const user = await getUser();
  if (useSupabase && user && user.isAdmin) {
    try {
      const sb = await getSb();
      const { error } = await sb.from("blueprint_questions").insert(entry);
      if (!error) return;
    } catch {
      // Fallback to localStorage
    }
  }
  const local = read(LS_CUSTOM_POOL, []);
  local.push({ id: crypto.randomUUID(), ...entry });
  write(LS_CUSTOM_POOL, local);
}

/** Calls Supabase Edge Function `generate-exam` first; falls back to browser Gemini key if 404/not deployed. */
export async function generateExamWithAI({ blueprint, focus }) {
  if (useSupabase) {
    try {
      const sb = await getSb();
      const { data, error } = await sb.functions.invoke("generate-exam", {
        body: { blueprint, focus },
      });
      if (!error && data && Array.isArray(data.questions)) return data;
    } catch {
      // Fall through to client key if Edge Function not deployed yet
    }
  }

  const key = (localStorage.getItem("dt_gemini_key") || "").trim();
  if (!key) {
    const err = new Error("NEED_GEMINI_KEY");
    err.code = "NEED_GEMINI_KEY";
    throw err;
  }

  const slotGuide = blueprint.slots.map((s) => ({
    slot: s.slot,
    topic: s.topic,
    points: s.points,
    sample_patterns: s.pool.map((p) => ({ pattern: p.pattern, years: p.years, example_q: p.q })),
  }));

  const prompt = [
    `Bạn là giảng viên ra đề thi đại học tại ${blueprint.faculty} (HUS-VNU).`,
    `Hãy biên soạn 1 đề thi MỚI cho học phần "${blueprint.subject}" (${blueprint.code}), thời gian ${blueprint.duration} phút, tổng 10 điểm.`,
    `Yêu cầu:`,
    `1. Bám sát đúng cấu trúc từng câu (slot, topic, points) trong ma trận nhiều năm dưới đây, nhưng BIẾN TẤU số liệu / chất hóa học / hàm số / góc hỏi mới và DỰ ĐOÁN trọng tâm có xác suất ra thi cao nhất.`,
    `2. Mọi công thức Toán và Hóa học viết bằng chuẩn LaTeX kẹp trong dấu $...$ (inline) hoặc $$...$$ (display).`,
    `3. Đưa ra lời giải & thang điểm gợi ý rõ ràng, chính xác trong trường "answer", và ghi lý do dự đoán ngắn gọn (1 câu) trong "forecast_reason".`,
    focus ? `4. Yêu cầu ưu tiên thêm từ người tạo: ${focus}` : "",
    `Ma trận tham chiếu:\n${JSON.stringify(slotGuide)}`,
    `Trả về JSON thuần theo đúng schema: {"title": string, "questions": [{"slot": string, "topic": string, "points": number, "pattern": string, "forecast_reason": string, "q": string, "answer": string}]}`,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
      }),
    }
  );
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gemini API (${res.status}): ${errBody.slice(0, 180)}`);
  }
  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.questions)) throw new Error("Invalid AI JSON format.");
  return parsed;
}
