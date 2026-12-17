const DICT = {
  en: {
    brand: "Exam Library",
    "title.home": "Exam Library",
    "title.auth": "Sign up / Log in — Exam Library",
    "title.upload": "Upload exam — Exam Library",
    "nav.exams": "Exams",
    "nav.upload": "Upload",
    "nav.login": "Log in / Sign up",
    "nav.logout": "Log out",
    "nav.hi": "Hi, {name}",
    "banner.demo": "Local demo mode: accounts and uploaded files are stored only in this browser. See README.md to connect a real backend.",

    "home.title": "Exam Library",
    "home.sub": "Browse and download past exams. Sign up to upload your own.",
    "home.search": "Search title or subject…",
    "home.allSem": "All semesters",
    "home.allTypes": "All types",
    "home.empty": "No exams uploaded yet.",
    "home.noMatch": "No exams match your filters.",
    "home.loadError": "Could not load exams: {msg}",
    "card.download": "Download",
    "card.delete": "Delete",
    "card.confirmDelete": "Delete this exam?",
    "card.by": "By {name} · {date}",
    "card.library": "Library",

    "type.Final": "Final",
    "type.Midterm": "Midterm",
    "type.Quiz": "Quiz",
    "type.Practice": "Practice",
    "type.Outline": "Outline",
    "sem.HK1": "Semester 1",
    "sem.HK2": "Semester 2",
    "sem.HK Hè": "Summer",

    "auth.signupTab": "Sign up",
    "auth.loginTab": "Log in",
    "auth.signupTitle": "Create an account",
    "auth.loginTitle": "Welcome back",
    "f.name": "Full name",
    "f.email": "Email",
    "f.password": "Password",
    "f.min6": "(min 6 characters)",
    "f.confirm": "Confirm password",
    "auth.signupBtn": "Sign up",
    "auth.loginBtn": "Log in",
    "auth.needName": "Please enter your name.",
    "auth.badEmail": "Please enter a valid email.",
    "auth.shortPw": "Password must be at least 6 characters.",
    "auth.mismatch": "Passwords do not match.",

    "upload.title": "Upload an exam",
    "upload.fieldTitle": "Title",
    "upload.titlePh": "e.g. Final exam – Analytical Chemistry",
    "upload.subject": "Subject code / name",
    "upload.subjectPh": "e.g. CHE1091",
    "upload.type": "Exam type",
    "upload.semester": "Semester",
    "upload.year": "Academic year",
    "upload.desc": "Description",
    "upload.optional": "(optional)",
    "upload.file": "File",
    "upload.fileHint": "({types} · max {mb} MB)",
    "upload.btn": "Upload",
    "upload.uploading": "Uploading…",
    "upload.success": "Uploaded successfully! It now appears on the Exams page.",
    "upload.badYear": "Academic year must look like 2025-2026.",
    "upload.required": "Title and subject are required.",
    "upload.needLoginTitle": "Please log in",
    "upload.needLoginText": "You need an account to upload exams.",

    "err.noFile": "Please choose a file.",
    "err.badType": "File type not allowed. Allowed: {types}.",
    "err.tooLarge": "File is too large (max {mb} MB).",
    "err.loginRequired": "You must be logged in to upload.",
    "err.emailTaken": "This email is already registered.",
    "err.wrongCreds": "Wrong email or password.",
    "err.fileMissing": "File not found in this browser.",
    "msg.confirmEmail": "Account created. Check your email to confirm, then log in.",
  },
  vi: {
    brand: "Thư viện đề thi",
    "title.home": "Thư viện đề thi",
    "title.auth": "Đăng ký / Đăng nhập — Thư viện đề thi",
    "title.upload": "Tải đề lên — Thư viện đề thi",
    "nav.exams": "Đề thi",
    "nav.upload": "Tải lên",
    "nav.login": "Đăng nhập / Đăng ký",
    "nav.logout": "Đăng xuất",
    "nav.hi": "Xin chào, {name}",
    "banner.demo": "Chế độ chạy thử: tài khoản và file tải lên chỉ lưu trong trình duyệt này. Xem README.md để kết nối máy chủ thật.",

    "home.title": "Thư viện đề thi",
    "home.sub": "Xem và tải các đề thi cũ. Đăng ký để tải đề của bạn lên.",
    "home.search": "Tìm theo tên đề hoặc môn…",
    "home.allSem": "Tất cả học kỳ",
    "home.allTypes": "Tất cả loại đề",
    "home.empty": "Chưa có đề nào được tải lên.",
    "home.noMatch": "Không có đề nào phù hợp với bộ lọc.",
    "home.loadError": "Không tải được danh sách đề: {msg}",
    "card.download": "Tải về",
    "card.delete": "Xóa",
    "card.confirmDelete": "Xóa đề này?",
    "card.by": "Đăng bởi {name} · {date}",
    "card.library": "Thư viện",

    "type.Final": "Cuối kỳ",
    "type.Midterm": "Giữa kỳ",
    "type.Quiz": "Kiểm tra",
    "type.Practice": "Đề ôn",
    "type.Outline": "Đề cương",
    "sem.HK1": "HK1",
    "sem.HK2": "HK2",
    "sem.HK Hè": "HK Hè",

    "auth.signupTab": "Đăng ký",
    "auth.loginTab": "Đăng nhập",
    "auth.signupTitle": "Tạo tài khoản",
    "auth.loginTitle": "Chào mừng trở lại",
    "f.name": "Họ và tên",
    "f.email": "Email",
    "f.password": "Mật khẩu",
    "f.min6": "(tối thiểu 6 ký tự)",
    "f.confirm": "Nhập lại mật khẩu",
    "auth.signupBtn": "Đăng ký",
    "auth.loginBtn": "Đăng nhập",
    "auth.needName": "Vui lòng nhập tên của bạn.",
    "auth.badEmail": "Vui lòng nhập email hợp lệ.",
    "auth.shortPw": "Mật khẩu phải có ít nhất 6 ký tự.",
    "auth.mismatch": "Mật khẩu nhập lại không khớp.",

    "upload.title": "Tải đề thi lên",
    "upload.fieldTitle": "Tên đề",
    "upload.titlePh": "vd: Đề cuối kỳ – Hóa phân tích",
    "upload.subject": "Mã môn / tên môn",
    "upload.subjectPh": "vd: CHE1091",
    "upload.type": "Loại đề",
    "upload.semester": "Học kỳ",
    "upload.year": "Năm học",
    "upload.desc": "Mô tả",
    "upload.optional": "(không bắt buộc)",
    "upload.file": "File",
    "upload.fileHint": "({types} · tối đa {mb} MB)",
    "upload.btn": "Tải lên",
    "upload.uploading": "Đang tải lên…",
    "upload.success": "Tải lên thành công! Đề đã xuất hiện ở trang Đề thi.",
    "upload.badYear": "Năm học phải có dạng 2025-2026.",
    "upload.required": "Cần nhập tên đề và môn học.",
    "upload.needLoginTitle": "Vui lòng đăng nhập",
    "upload.needLoginText": "Bạn cần có tài khoản để tải đề lên.",

    "err.noFile": "Vui lòng chọn một file.",
    "err.badType": "Loại file không được phép. Cho phép: {types}.",
    "err.tooLarge": "File quá lớn (tối đa {mb} MB).",
    "err.loginRequired": "Bạn cần đăng nhập để tải lên.",
    "err.emailTaken": "Email này đã được đăng ký.",
    "err.wrongCreds": "Sai email hoặc mật khẩu.",
    "err.fileMissing": "Không tìm thấy file trong trình duyệt này.",
    "msg.confirmEmail": "Đã tạo tài khoản. Hãy kiểm tra email để xác nhận rồi đăng nhập.",
  },
};

const stored = localStorage.getItem("dt_lang");
let lang = stored === "en" || stored === "vi" ? stored : navigator.language.toLowerCase().startsWith("vi") ? "vi" : "en";

export const getLang = () => lang;
export const dateLocale = () => (lang === "vi" ? "vi-VN" : "en-GB");

export function t(key, vars = {}) {
  let s = DICT[lang][key] ?? DICT.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

/** Label for a stored value like "Final" / "HK1"; falls back to the raw value. */
export function label(prefix, value) {
  const key = `${prefix}.${value}`;
  return DICT[lang][key] ?? DICT.en[key] ?? value;
}

export function setLang(next) {
  localStorage.setItem("dt_lang", next);
  location.reload();
}

export function applyI18n() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((n) => (n.textContent = t(n.dataset.i18n)));
  document.querySelectorAll("[data-i18n-placeholder]").forEach((n) => n.setAttribute("placeholder", t(n.dataset.i18nPlaceholder)));
}
