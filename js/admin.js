import {
  listUploadedExams,
  approveExam,
  deleteExam,
  getFileUrl,
  listUsers,
  setUserBanned,
} from "./api.js";
import { CONFIG } from "./config.js";
import { el, initLayout, showMessage } from "./ui.js";
import { t, label, dateLocale } from "./i18n.js";

const user = await initLayout("admin");

if (!user || !user.isAdmin) {
  document.getElementById("deniedText").textContent = t("admin.deniedText", {
    email: CONFIG.ADMIN_EMAIL || "admin",
  });
  document.getElementById("adminDenied").hidden = false;
} else {
  document.getElementById("adminApp").hidden = false;
  await runAdmin(user);
}

async function runAdmin(currentUser) {
  const tabExams = document.getElementById("tabExams");
  const tabUsers = document.getElementById("tabUsers");
  const examsSection = document.getElementById("examsSection");
  const usersSection = document.getElementById("usersSection");
  const pendingHeading = document.getElementById("pendingHeading");
  const approvedHeading = document.getElementById("approvedHeading");
  const pendingList = document.getElementById("pendingList");
  const approvedList = document.getElementById("approvedList");
  const usersBody = document.getElementById("usersBody");
  const adminStatus = document.getElementById("adminStatus");

  let exams = [];
  let users = [];

  [tabExams, tabUsers].forEach((tab) => {
    tab.addEventListener("click", () => {
      const showExams = tab.dataset.tab === "exams";
      tabExams.classList.toggle("active", showExams);
      tabUsers.classList.toggle("active", !showExams);
      examsSection.hidden = !showExams;
      usersSection.hidden = showExams;
    });
  });

  function examCard(exam) {
    const isPending = exam.status === "pending";
    const actions = el("div", { class: "actions" });

    actions.append(
      el("button", {
        class: "btn primary small",
        onclick: async (e) => {
          e.target.disabled = true;
          try {
            const url = await getFileUrl(exam);
            const a = el("a", { href: url, download: exam.file_name, target: "_blank", rel: "noopener" });
            document.body.append(a);
            a.click();
            a.remove();
          } catch (err) {
            alert(err.message);
          } finally {
            e.target.disabled = false;
          }
        },
      }, t("card.download"))
    );

    if (isPending) {
      actions.append(
        el("button", {
          class: "btn small ok-btn",
          onclick: async (e) => {
            e.target.disabled = true;
            try {
              await approveExam(exam);
              exam.status = "approved";
              renderExams();
            } catch (err) {
              alert(err.message);
              e.target.disabled = false;
            }
          },
        }, t("card.approve"))
      );
    }

    actions.append(
      el("button", {
        class: "btn small danger",
        onclick: async () => {
          if (!confirm(t("card.confirmDelete"))) return;
          try {
            await deleteExam(exam);
            exams = exams.filter((x) => x.id !== exam.id);
            renderExams();
          } catch (err) {
            alert(err.message);
          }
        },
      }, t("card.delete"))
    );

    const meta = el(
      "div",
      { class: "meta" },
      [exam.subject_code, label("type", exam.exam_type), `${exam.semester ? label("sem", exam.semester) : ""} ${exam.year}`.trim()]
        .filter(Boolean)
        .join(" · "),
      " ",
      el("span", { class: `badge ${isPending ? "pending" : "ok"}` }, t(isPending ? "badge.pending" : "badge.approved"))
    );

    const by = t("card.by", {
      name: exam.uploader_name || "—",
      date: new Date(exam.created_at).toLocaleDateString(dateLocale()),
    });

    return el(
      "article",
      { class: `card ${isPending ? "card-pending" : ""}` },
      meta,
      el("h3", {}, exam.title),
      el("p", { class: "desc" }, exam.description || ""),
      el("div", { class: "by" }, `${by} · ${exam.file_name}`),
      actions
    );
  }

  function renderExams() {
    const pending = exams.filter((e) => e.status === "pending");
    const approved = exams.filter((e) => e.status !== "pending");

    tabExams.textContent = t("admin.tabExams", { count: exams.length });
    pendingHeading.textContent = t("admin.pendingHeading", { count: pending.length });
    approvedHeading.textContent = t("admin.approvedHeading", { count: approved.length });

    pendingList.textContent = "";
    if (!pending.length) {
      pendingList.append(el("p", { class: "msg" }, t("admin.noPending")));
    } else {
      pending.forEach((e) => pendingList.append(examCard(e)));
    }

    approvedList.textContent = "";
    if (!approved.length) {
      approvedList.append(el("p", { class: "msg" }, t("admin.noApproved")));
    } else {
      approved.forEach((e) => approvedList.append(examCard(e)));
    }
  }

  function renderUsers() {
    tabUsers.textContent = t("admin.tabUsers", { count: users.length });
    usersBody.textContent = "";
    if (!users.length) {
      usersBody.append(
        el("tr", {}, el("td", { colspan: "5", class: "muted-cell" }, t("admin.noUsers")))
      );
      return;
    }

    for (const u of users) {
      const isSelfOrAdmin = u.id === currentUser.id || u.role === "admin";
      const actionCell = el("td", {});
      if (!isSelfOrAdmin) {
        actionCell.append(
          el(
            "button",
            {
              class: `btn small ${u.banned ? "ok-btn" : "danger"}`,
              onclick: async (e) => {
                e.target.disabled = true;
                try {
                  await setUserBanned(u.id, !u.banned);
                  u.banned = !u.banned;
                  renderUsers();
                } catch (err) {
                  alert(err.message);
                  e.target.disabled = false;
                }
              },
            },
            t(u.banned ? "admin.unbanBtn" : "admin.banBtn")
          )
        );
      } else {
        actionCell.textContent = "—";
      }

      usersBody.append(
        el(
          "tr",
          {},
          el(
            "td",
            {},
            el("div", { class: "user-name" }, u.name || "—"),
            el("div", { class: "user-email" }, u.email)
          ),
          el(
            "td",
            {},
            el(
              "span",
              { class: `badge ${u.role === "admin" ? "admin" : ""}` },
              t(u.role === "admin" ? "badge.admin" : "badge.user")
            )
          ),
          el(
            "td",
            {},
            el(
              "span",
              { class: `badge ${u.banned ? "danger-badge" : "ok"}` },
              t(u.banned ? "badge.banned" : "badge.active")
            )
          ),
          el("td", {}, new Date(u.created_at).toLocaleDateString(dateLocale())),
          actionCell
        )
      );
    }
  }

  try {
    [exams, users] = await Promise.all([listUploadedExams(), listUsers()]);
    renderExams();
    renderUsers();
  } catch (err) {
    showMessage(adminStatus, err.message);
  }
}
