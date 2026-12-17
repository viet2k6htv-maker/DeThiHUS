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

function mapSbUser(u) {
  if (!u) return null;
  return { id: u.id, email: u.email, name: (u.user_metadata && u.user_metadata.name) || u.email };
}

const sbBackend = {
  async getUser() {
    const sb = await getSb();
    const { data } = await sb.auth.getSession();
    return mapSbUser(data.session && data.session.user);
  },
  async signUp({ name, email, password }) {
    const sb = await getSb();
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
    if (error) throw new Error(error.message);
    if (!data.session) {
      return { user: null, message: t("msg.confirmEmail") };
    }
    return { user: mapSbUser(data.user) };
  },
  async signIn({ email, password }) {
    const sb = await getSb();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return { user: mapSbUser(data.user) };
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
    const path = `${user.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const up = await sb.storage.from(CONFIG.STORAGE_BUCKET).upload(path, file);
    if (up.error) throw new Error(up.error.message);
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
    };
    const { error } = await sb.from("exams").insert(row);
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

const localBackend = {
  async getUser() {
    const id = localStorage.getItem(LS_SESSION);
    const u = read(LS_USERS, []).find((x) => x.id === id);
    return u ? { id: u.id, email: u.email, name: u.name } : null;
  },
  async signUp({ name, email, password }) {
    const users = read(LS_USERS, []);
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error(t("err.emailTaken"));
    }
    const user = { id: crypto.randomUUID(), name, email, hash: await sha256(password) };
    users.push(user);
    write(LS_USERS, users);
    localStorage.setItem(LS_SESSION, user.id);
    return { user: { id: user.id, email, name } };
  },
  async signIn({ email, password }) {
    const hash = await sha256(password);
    const u = read(LS_USERS, []).find((x) => x.email.toLowerCase() === email.toLowerCase() && x.hash === hash);
    if (!u) throw new Error(t("err.wrongCreds"));
    localStorage.setItem(LS_SESSION, u.id);
    return { user: { id: u.id, email: u.email, name: u.name } };
  },
  async signOut() {
    localStorage.removeItem(LS_SESSION);
  },
  async listExams() {
    return read(LS_EXAMS, []).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async addExam(meta, file) {
    const user = await this.getUser();
    if (!user) throw new Error(t("err.loginRequired"));
    const id = crypto.randomUUID();
    await idbOp("readwrite", (s) => s.put(file, id));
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
      created_at: new Date().toISOString(),
    });
    write(LS_EXAMS, exams);
  },
  async getFileUrl(exam) {
    const blob = await idbOp("readonly", (s) => s.get(exam.file_path));
    if (!blob) throw new Error(t("err.fileMissing"));
    return URL.createObjectURL(blob);
  },
  async deleteExam(exam) {
    await idbOp("readwrite", (s) => s.delete(exam.file_path));
    write(LS_EXAMS, read(LS_EXAMS, []).filter((e) => e.id !== exam.id));
  },
};

/* ---------- Static catalog (files shipped with the site: catalog.json + files/) ---------- */
async function loadCatalog() {
  try {
    const res = await fetch("catalog.json", { cache: "no-cache" });
    if (!res.ok) return [];
    const items = await res.json();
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
export const getFileUrl = async (e) => (e.file_url ? e.file_url : backend.getFileUrl(e));
export const deleteExam = (e) => (e.file_url ? Promise.resolve() : backend.deleteExam(e));
export async function listExams() {
  const [catalog, uploaded] = await Promise.all([loadCatalog(), backend.listExams()]);
  return [...uploaded, ...catalog];
}
