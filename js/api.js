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

/* ---------- Static catalog (files shipped with the site: catalog.json + files/) ---------- */
export async function loadCatalog() {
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
