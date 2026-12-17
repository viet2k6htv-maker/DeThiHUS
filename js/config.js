// Leave both empty to run in LOCAL DEMO mode (data stays in your browser only).
// Fill both in to use a real shared backend (Supabase) - see README.md.
export const CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  STORAGE_BUCKET: "exams",
  MAX_FILE_MB: 20,
  ALLOWED_EXT: ["pdf", "doc", "docx", "png", "jpg", "jpeg", "zip"],
};
