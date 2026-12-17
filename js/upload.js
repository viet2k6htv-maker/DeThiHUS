import { addExam, validateFile } from "./api.js";
import { CONFIG } from "./config.js";
import { initLayout, showMessage } from "./ui.js";
import { t } from "./i18n.js";

const user = await initLayout("upload");
const form = document.getElementById("uploadForm");
const msg = document.getElementById("uploadMsg");

document.getElementById("fileHint").textContent = t("upload.fileHint", {
  types: CONFIG.ALLOWED_EXT.join(", "),
  mb: CONFIG.MAX_FILE_MB,
});

if (!user) {
  form.hidden = true;
  document.getElementById("needLogin").hidden = false;
} else if (user.banned) {
  form.hidden = true;
  document.getElementById("bannedPanel").hidden = false;
} else {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const file = f.get("file");

    const fileError = validateFile(file && file.size ? file : null);
    if (fileError) return showMessage(msg, fileError);
    if (!/^\d{4}-\d{4}$/.test(f.get("year").trim())) {
      return showMessage(msg, t("upload.badYear"));
    }

    const meta = {
      title: f.get("title").trim(),
      subjectCode: f.get("subjectCode").trim().toUpperCase(),
      semester: f.get("semester"),
      year: f.get("year").trim(),
      examType: f.get("examType"),
      description: f.get("description").trim(),
    };
    if (!meta.title || !meta.subjectCode) return showMessage(msg, t("upload.required"));

    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    showMessage(msg, t("upload.uploading"), "ok");
    try {
      const res = await addExam(meta, file);
      form.reset();
      showMessage(msg, res && res.status === "pending" ? t("upload.successPending") : t("upload.success"), "ok");
    } catch (err) {
      showMessage(msg, err.message);
    } finally {
      btn.disabled = false;
    }
  });
}
