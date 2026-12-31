/**
 * Saadhaka Sports AI — National Admin Dashboard
 * High-performance vanilla JavaScript controller matching Coach Dashboard UI design.
 * Connects directly to backend API (/api/admin/...) with real-time operational database data.
 */

(function () {
  "use strict";

  // Configuration & State
  const API_BASE = "/api/admin";
  const state = {
    currentPage: "overview",
    currentUser: {
      id: "admin_supervisor",
      name: "National Director",
      email: "admin@sportsai.org",
      role: "admin",
    },
    overview: null,
    athletes: { page: 1, limit: 15, total: 0, items: [], search: "", sport: "all", status: "all" },
    coaches: { page: 1, limit: 15, total: 0, items: [], search: "", status: "all" },
    assessments: { page: 1, limit: 15, total: 0, items: [], search: "", testId: "all", status: "all" },
    recommendations: { page: 1, limit: 15, total: 0, items: [] },
    categories: [],
    notifications: [],
    admins: [],
    users: { page: 1, limit: 15, total: 0, items: [], search: "", role: "all", status: "all" },
    activeCoachesList: [],
    selectedUserDetail: null,
    settings: null,
    charts: {},
    selectedSessionForVerify: null,
    selectedAthlete: null,
    selectedCoachForAssign: null,
  };

  // Secure JWT-based Admin API Fetcher (no spoofed X-Dev-User-Id / X-Dev-Role headers)
  function getAuthToken() {
    return sessionStorage.getItem("sadhaka_auth_token") || localStorage.getItem("sadhaka_auth_token");
  }

  function showAdminLoginOverlay(errorMsg = "") {
    let overlay = document.getElementById("sadhaka-admin-login-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "sadhaka-admin-login-overlay";
      overlay.style.cssText =
        "position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.88);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;";
      overlay.innerHTML = `
        <div style="background:#ffffff;border-radius:16px;padding:28px;max-width:400px;width:100%;box-shadow:0 24px 48px rgba(0,0,0,0.35);">
          <h2 style="margin:0 0 6px;font-size:20px;font-weight:700;color:#0f172a;">SADHAKA Admin Sign In</h2>
          <p style="margin:0 0 18px;font-size:13px;color:#64748b;">Sign in with your administrator credentials to access platform controls.</p>
          <div id="admin-login-err" style="display:none;background:#fee2e2;color:#b91c1c;padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:12px;"></div>
          <form id="admin-login-form" style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;">Email or Admin ID</label>
              <input id="admin-login-email" type="text" required autocomplete="username" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;" placeholder="admin@organization.org" />
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;">Password</label>
              <input id="admin-login-password" type="password" required autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;" />
            </div>
            <button type="submit" style="margin-top:4px;padding:11px;background:#0f172a;color:#fff;border:none;border-radius:8px;font-weight:600;font-size:14px;cursor:pointer;">Sign In</button>
          </form>
        </div>`;
      document.body.appendChild(overlay);
      overlay.querySelector("#admin-login-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = overlay.querySelector("#admin-login-err");
        errEl.style.display = "none";
        const email = overlay.querySelector("#admin-login-email").value.trim();
        const password = overlay.querySelector("#admin-login-password").value;
        try {
          const res = await fetch("/api/v1/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data.detail || "Invalid credentials");
          }
          if (data.role !== "admin") {
            throw new Error("Administrator privileges are required for this portal.");
          }
          sessionStorage.setItem("sadhaka_auth_token", data.token);
          state.currentUser = {
            id: data.user_id,
            name: data.full_name || "Administrator",
            email: data.email || email,
            role: data.role,
          };
          overlay.remove();
          showToast(`Signed in as ${state.currentUser.name}`, "success");
          navigateTo(state.currentPage || "overview");
        } catch (err) {
          errEl.textContent = err.message || "Sign-in failed.";
          errEl.style.display = "block";
        }
      });
    }
    if (errorMsg) {
      const errEl = overlay.querySelector("#admin-login-err");
      if (errEl) {
        errEl.textContent = errorMsg;
        errEl.style.display = "block";
      }
    }
  }

  async function downloadAuthenticatedCsv(reportType) {
    const token = getAuthToken();
    if (!token) {
      showAdminLoginOverlay("Please sign in to export reports.");
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/reports/export.pdf?report_type=${encodeURIComponent(reportType)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        sessionStorage.removeItem("sadhaka_auth_token");
        localStorage.removeItem("sadhaka_auth_token");
        showAdminLoginOverlay("Session expired. Please sign in again.");
        return;
      }
      if (!res.ok) {
        throw new Error(`PDF export failed (HTTP ${res.status})`);
      }
      const disp = res.headers.get("Content-Disposition") || "";
      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
      const filename = fnMatch ? fnMatch[1] : `sadhaka_${reportType}_report.pdf`;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.style.display = "none";
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      // Defer cleanup so browsers finish initiating the Blob download
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 1500);
      showToast(`Downloaded ${reportType} PDF report.`, "success");
    } catch (err) {
      showToast(err.message || "Failed to export PDF.", "error");
    }
  }

  async function apiFetch(endpoint, options = {}) {
    const token = getAuthToken();
    if (!token) {
      showAdminLoginOverlay();
      return null;
    }

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    };

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      if (response.status === 401) {
        sessionStorage.removeItem("sadhaka_auth_token");
        localStorage.removeItem("sadhaka_auth_token");
        showAdminLoginOverlay("Session expired. Please sign in again.");
        return null;
      }
      if (response.status === 403) {
        showToast("Access forbidden: Administrator privileges required.", "error");
        return null;
      }

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `HTTP Error ${response.status}`);
      }

      return await response.json();
    } catch (err) {
      console.error(`[Admin API Error] ${endpoint}:`, err);
      showToast(err.message || "Network error. Please try again.", "error");
      return null;
    }
  }

  // Toast Notification System
  function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast";

    let icon = "info";
    let iconClass = "text-secondary-fixed";
    if (type === "error") {
      icon = "error";
      iconClass = "text-red-400";
    } else if (type === "success") {
      icon = "check_circle";
      iconClass = "text-emerald-400";
    } else if (type === "warning") {
      icon = "warning";
      iconClass = "text-amber-400";
    }

    toast.innerHTML = `
      <span class="material-symbols-outlined text-[20px] ${iconClass}">${icon}</span>
      <span>${escapeHtml(message)}</span>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.3s ease-out";
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  function escapeHtml(text) {
    if (!text) return "";
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatDate(isoStr) {
    if (!isoStr) return "--";
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return isoStr;
    }
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return "--";
    try {
      const d = new Date(isoStr);
      return (
        d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) +
        " " +
        d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
      );
    } catch {
      return isoStr;
    }
  }

  // =========================================================================
  // Navigation & Page Switching
  // =========================================================================

  function initNavigation() {
    const navItems = document.querySelectorAll("#admin-nav .nav-item");
    navItems.forEach((btn) => {
      btn.addEventListener("click", () => {
        const page = btn.getAttribute("data-page");
        if (page) navigateTo(page);
      });
    });

    // Mobile Sidebar Toggle
    const mobileBtn = document.getElementById("menu-mobile-btn");
    const sidebarCloseBtn = document.getElementById("sidebar-toggle-btn");
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("mobile-backdrop");

    function openMobileMenu() {
      sidebar.classList.remove("-translate-x-full");
      backdrop.classList.remove("hidden");
    }

    function closeMobileMenu() {
      sidebar.classList.add("-translate-x-full");
      backdrop.classList.add("hidden");
    }

    if (mobileBtn) mobileBtn.addEventListener("click", openMobileMenu);
    if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeMobileMenu);
    if (backdrop) backdrop.addEventListener("click", closeMobileMenu);

    // Responsive setup
    if (window.innerWidth < 768) {
      sidebar.classList.add("-translate-x-full");
    }

    // User Dropdown
    const userBtn = document.getElementById("btn-user-dropdown");
    const userDropdown = document.getElementById("user-dropdown-menu");
    if (userBtn && userDropdown) {
      userBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        userDropdown.classList.toggle("hidden");
      });
      document.addEventListener("click", () => {
        userDropdown.classList.add("hidden");
      });
    }

    // Quick notification button
    const quickNotifBtn = document.getElementById("btn-quick-notif");
    if (quickNotifBtn) {
      quickNotifBtn.addEventListener("click", () => navigateTo("notifications"));
    }

    // Quick export button
    const quickExportBtn = document.getElementById("btn-quick-export");
    if (quickExportBtn) {
      quickExportBtn.addEventListener("click", () => navigateTo("reports"));
    }

    // Direct page buttons in header/dropdown
    document.querySelectorAll("[data-page]").forEach((el) => {
      if (!el.closest("#admin-nav")) {
        el.addEventListener("click", () => {
          const p = el.getAttribute("data-page");
          if (p) navigateTo(p);
        });
      }
    });

    // Global delegated click handler (replaces inline onclick handlers — eliminates JS-string XSS)
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const id = btn.getAttribute("data-id");
      const st = btn.getAttribute("data-status");
      if (action === "athlete-detail") openAthleteDetail(id);
      else if (action === "athlete-toggle") toggleAthleteStatus(id, st);
      else if (action === "coach-assign") openCoachAssignModal(id);
      else if (action === "coach-toggle") toggleCoachStatus(id, st);
      else if (action === "verify-session") openVerificationModal(id);
      else if (action === "user-detail") openUserDetail(id);
      else if (action === "user-edit") openEditUserModal(id);
      else if (action === "user-role") changeUserRole(id, st);
      else if (action === "user-toggle") toggleUserStatus(id, st);
      else if (action === "catalog-create") openCatalogModal(null);
      else if (action === "catalog-edit") openCatalogModal((state.catalogTests || []).find((x) => x.id === id) || null);
      else if (action === "catalog-toggle") toggleCatalogStatus(id, st === "active");
      else if (action === "sport-create") openSportModal(null);
      else if (action === "sport-edit") openSportModal((state.sportsCatalog || []).find((x) => x.id === id) || null);
      else if (action === "sport-toggle") toggleSportStatus(id, st === "active");
    });

    // Global Search input wiring
    const globalSearch = document.getElementById("global-search");
    if (globalSearch) {
      let gTimer = null;
      globalSearch.addEventListener("input", () => {
        clearTimeout(gTimer);
        gTimer = setTimeout(() => {
          const q = globalSearch.value.trim();
          if (state.currentPage === "athletes") {
            state.athletes.search = q; state.athletes.page = 1; loadAthletes();
          } else if (state.currentPage === "coaches") {
            state.coaches.search = q; state.coaches.page = 1; loadCoaches();
          } else if (state.currentPage === "assessments") {
            state.assessments.search = q; state.assessments.page = 1; loadAssessments();
          } else {
            state.users.search = q; state.users.page = 1;
            if (state.currentPage !== "users") navigateTo("users");
            else loadUsers();
          }
        }, 250);
      });
    }

    // Logout Modal Triggers (Sidebar Item 12 and Dropdown)
    const logoutBtn = document.getElementById("btn-logout");
    const dropdownLogout = document.getElementById("dropdown-logout");
    const logoutModal = document.getElementById("modal-logout-confirm");
    const confirmSignout = document.getElementById("btn-confirm-signout");

    function openLogoutModal() {
      if (logoutModal) logoutModal.classList.add("open");
    }

    if (logoutBtn) logoutBtn.addEventListener("click", openLogoutModal);
    if (dropdownLogout) dropdownLogout.addEventListener("click", openLogoutModal);

    if (confirmSignout) {
      confirmSignout.addEventListener("click", async () => {
        const token = getAuthToken();
        if (token) {
          try {
            await fetch("/api/v1/auth/logout", {
              method: "POST",
              headers: { Authorization: `Bearer ${token}` },
            });
          } catch (_) {
            // Proceed with local token removal even if backend is temporarily unreachable
          }
        }
        sessionStorage.removeItem("sadhaka_auth_token");
        localStorage.removeItem("sadhaka_auth_token");
        showToast("Signed out and session revoked.", "info");
        setTimeout(() => {
          window.location.href = "/coach/";
        }, 600);
      });
    }

    // Modal Close Buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modalId = btn.getAttribute("data-close-modal");
        const modal = document.getElementById(modalId);
        if (modal) modal.classList.remove("open");
      });
    });
  }

  function navigateTo(pageId) {
    if (pageId === "logout") {
      const modal = document.getElementById("modal-logout-confirm");
      if (modal) modal.classList.add("open");
      return;
    }

    state.currentPage = pageId;

    // Update active navigation item styling
    document.querySelectorAll("#admin-nav .nav-item").forEach((btn) => {
      const p = btn.getAttribute("data-page");
      if (p === pageId) {
        btn.className =
          "nav-item active w-full text-left bg-secondary/20 text-secondary-fixed border-l-2 border-secondary-fixed font-semibold px-3 py-2 rounded-lg flex items-center justify-between transition-colors duration-150";
      } else {
        btn.className =
          "nav-item w-full text-left text-on-primary-container hover:text-on-primary hover:bg-on-primary-fixed-variant/40 px-3 py-2 rounded-lg flex items-center justify-between font-normal transition-colors duration-150";
      }
    });

    // Update page views
    document.querySelectorAll(".page-view").forEach((view) => {
      view.classList.remove("active");
    });

    const targetView = document.getElementById(`view-${pageId}`);
    if (targetView) {
      targetView.classList.add("active");
    }

    // Update header title & subtitle
    const titleEl = document.getElementById("header-page-title");
    const subEl = document.getElementById("header-page-subtitle");

    const titles = {
      overview: ["National Admin Overview", "Platform-wide talent pipeline monitoring and system controls."],
      athletes: ["Athlete Management", "Monitor registered athletes, performance metrics, and account statuses."],
      coaches: ["Coach Management", "Supervise certified coaches, assigned rosters, and platform activity."],
      assessments: ["Sports Assessment Monitoring", "Central trials verification hub, biomechanical rep telemetry, and official audits."],
      results: ["Assessment Results & Biomechanical Audit", "Examine genuine sensor measurements, correct physical units, and telemetry validity."],
      recommendations: ["AI Sports Recommendations", "Inspect athlete sports aptitude evaluations, readiness scores, and matching domains."],
      categories: ["Sports Categories & SAI Test Batteries", "Official sports taxonomy recognized under National Sports Authority assessment protocols."],
      reports: ["Platform Reports & Exports", "Generate official compliance reports, athlete registrations, assessment logs, and talent metrics."],
      notifications: ["Notifications & Audit Logs", "Live audit trail of referee verifications, sync alerts, and system health records."],
      users: ["User Management", "Manage platform athletes, coaches, and administrators. Create accounts, assign supervisory scopes, and monitor statuses."],
      settings: ["System Configuration Settings", "Adjust benchmark evaluation versions, sync policies, and verification thresholds."],
    };

    if (titles[pageId]) {
      if (titleEl) titleEl.textContent = titles[pageId][0];
      if (subEl) subEl.textContent = titles[pageId][1];
    }

    // Mobile sidebar auto-close
    if (window.innerWidth < 768) {
      const sidebar = document.getElementById("sidebar");
      const backdrop = document.getElementById("mobile-backdrop");
      if (sidebar) sidebar.classList.add("-translate-x-full");
      if (backdrop) backdrop.classList.add("hidden");
    }

    // Trigger page-specific data loads
    loadPageData(pageId);
  }

  function loadPageData(pageId) {
    switch (pageId) {
      case "overview":
        loadOverview();
        break;
      case "athletes":
        loadAthletes();
        break;
      case "coaches":
        loadCoaches();
        break;
      case "assessments":
        loadAssessments();
        break;
      case "results":
        loadResults();
        break;
      case "recommendations":
        loadRecommendations();
        break;
      case "categories":
        loadCategories();
        break;
      case "reports":
        // Reports page is static with export triggers
        break;
      case "notifications":
        loadNotifications();
        break;
      case "users":
        loadUsers();
        break;
      case "settings":
        loadSettings();
        break;
    }
  }

  // =========================================================================
  // VIEW 1: Overview Controller & Charts
  // =========================================================================

  async function loadOverview() {
    const data = await apiFetch("/overview");
    if (!data) return;

    state.overview = data;

    // Update KPI summary cards
    const totalAthletesEl = document.getElementById("stat-total-athletes");
    const totalCoachesEl = document.getElementById("stat-total-coaches");
    const totalAssessmentsEl = document.getElementById("stat-total-assessments");
    const assessmentsTodayEl = document.getElementById("stat-assessments-today");
    const supportedSportsEl = document.getElementById("stat-supported-sports");
    const pendingIssuesEl = document.getElementById("stat-pending-issues");

    if (totalAthletesEl) totalAthletesEl.textContent = data.total_athletes.toLocaleString();
    if (totalCoachesEl) totalCoachesEl.textContent = data.total_coaches.toLocaleString();
    if (totalAssessmentsEl) totalAssessmentsEl.textContent = data.total_assessments.toLocaleString();
    if (assessmentsTodayEl) assessmentsTodayEl.textContent = data.assessments_today.toLocaleString();
    if (supportedSportsEl) supportedSportsEl.textContent = data.supported_sports_count.toLocaleString();
    if (pendingIssuesEl) pendingIssuesEl.textContent = data.pending_issues_count.toLocaleString();

    // Update sidebar badges
    const athBadge = document.getElementById("nav-athletes-badge");
    const coachBadge = document.getElementById("nav-coaches-badge");
    const pendingBadge = document.getElementById("nav-pending-badge");
    if (athBadge) athBadge.textContent = data.total_athletes;
    if (coachBadge) coachBadge.textContent = data.total_coaches;
    if (pendingBadge) pendingBadge.textContent = data.pending_issues_count;

    // Render Charts
    renderRegistrationTrendsChart(data.registration_trends || []);
    renderAssessmentActivityChart(data.assessment_activity || []);
    renderSportParticipationChart(data.sport_participation || {});
    renderCompletionStatusChart(data.completion_status_breakdown || {});

    // Render Recent Trials Table
    renderOverviewRecentTable(data.recent_activity || []);
  }

  function renderRegistrationTrendsChart(trends) {
    const ctx = document.getElementById("chart-registration-trends");
    if (!ctx) return;

    if (state.charts.regTrends) state.charts.regTrends.destroy();

    const labels = trends.map((t) => {
      const parts = t.date.split("-");
      return `${parts[1]}/${parts[2]}`;
    });
    const athletesData = trends.map((t) => t.athletes);
    const coachesData = trends.map((t) => t.coaches);

    state.charts.regTrends = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Athletes",
            data: athletesData,
            borderColor: "#006a61",
            backgroundColor: "rgba(0, 106, 97, 0.12)",
            tension: 0.35,
            fill: true,
            borderWidth: 2.5,
            pointRadius: 3,
            pointHoverRadius: 5,
          },
          {
            label: "Coaches",
            data: coachesData,
            borderColor: "#131b2e",
            backgroundColor: "rgba(19, 27, 46, 0.05)",
            tension: 0.35,
            fill: true,
            borderWidth: 2,
            borderDash: [4, 4],
            pointRadius: 2.5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", labels: { boxWidth: 12, font: { family: "Inter", size: 12 } } },
          tooltip: { padding: 10, cornerRadius: 8 },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { family: "Inter", size: 11 } } },
          y: { beginAtZero: true, grid: { color: "rgba(198, 198, 205, 0.2)" }, ticks: { precision: 0, font: { family: "Inter", size: 11 } } },
        },
      },
    });
  }

  function renderAssessmentActivityChart(activity) {
    const ctx = document.getElementById("chart-assessment-activity");
    if (!ctx) return;

    if (state.charts.activity) state.charts.activity.destroy();

    const labels = activity.map((a) => {
      const parts = a.date.split("-");
      return `${parts[1]}/${parts[2]}`;
    });
    const counts = activity.map((a) => a.count);

    state.charts.activity = new Chart(ctx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Assessments Completed",
            data: counts,
            backgroundColor: "#006a61",
            borderRadius: 6,
            hoverBackgroundColor: "#86f2e4",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { padding: 10, cornerRadius: 8 },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { family: "Inter", size: 11 } } },
          y: { beginAtZero: true, grid: { color: "rgba(198, 198, 205, 0.2)" }, ticks: { precision: 0, font: { family: "Inter", size: 11 } } },
        },
      },
    });
  }

  function renderSportParticipationChart(sportMap) {
    const ctx = document.getElementById("chart-sport-participation");
    if (!ctx) return;

    if (state.charts.sport) state.charts.sport.destroy();

    const labels = Object.keys(sportMap);
    const data = Object.values(sportMap);
    const palette = ["#006a61", "#131b2e", "#86f2e4", "#565e74", "#bec6e0", "#d3e4fe", "#00201d", "#7c839b"];

    state.charts.sport = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: palette.slice(0, labels.length),
            borderWidth: 2,
            borderColor: "#ffffff",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "right", labels: { boxWidth: 12, font: { family: "Inter", size: 11 } } },
          tooltip: { padding: 10, cornerRadius: 8 },
        },
        cutout: "68%",
      },
    });
  }

  function renderCompletionStatusChart(statusMap) {
    const ctx = document.getElementById("chart-completion-status");
    if (!ctx) return;

    if (state.charts.completion) state.charts.completion.destroy();

    const labels = Object.keys(statusMap).map((s) => s.replace("_", " ").toUpperCase());
    const data = Object.values(statusMap);

    const colorMap = {
      VERIFIED: "#006a61",
      "CLIENT REPORTED": "#565e74",
      "UNDER REVIEW": "#f59e0b",
      REJECTED: "#ba1a1a",
    };
    const bgColors = labels.map((l) => colorMap[l] || "#bec6e0");

    state.charts.completion = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: bgColors,
            borderWidth: 2,
            borderColor: "#ffffff",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "right", labels: { boxWidth: 12, font: { family: "Inter", size: 11 } } },
          tooltip: { padding: 10, cornerRadius: 8 },
        },
        cutout: "68%",
      },
    });
  }

  function renderOverviewRecentTable(sessions) {
    const tbody = document.getElementById("table-overview-recent");
    if (!tbody) return;

    if (!sessions || sessions.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-8 text-center text-on-surface-variant">No assessment trials recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = sessions
      .map((s) => {
        let badgeClass = "bg-surface-container-high text-on-surface";
        if (s.verification_status === "verified") badgeClass = "bg-secondary/15 text-secondary border border-secondary/30";
        else if (s.verification_status === "under_review") badgeClass = "bg-amber-100 text-amber-800 border border-amber-300";
        else if (s.verification_status === "rejected") badgeClass = "bg-error-container text-on-error-container border border-error/30";

        const unit = s.unit ? ` ${s.unit}` : "";

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3 px-6 font-semibold text-on-surface">${escapeHtml(s.athlete_name)}</td>
            <td class="py-3 px-4">${escapeHtml(s.test_name)}</td>
            <td class="py-3 px-4 text-on-surface-variant">${escapeHtml(s.sport)}</td>
            <td class="py-3 px-4 font-bold text-secondary">${s.raw_score}${unit}</td>
            <td class="py-3 px-4">
              <span class="inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${badgeClass}">
                ${escapeHtml(s.verification_status.replace("_", " "))}
              </span>
            </td>
            <td class="py-3 px-4 text-xs font-medium ${s.video_upload_status === "uploaded" ? "text-emerald-600" : "text-on-surface-variant"}">
              ${escapeHtml(s.video_upload_status)}
            </td>
            <td class="py-3 px-6 text-right text-xs text-on-surface-variant">${formatDateTime(s.timestamp)}</td>
          </tr>
        `;
      })
      .join("");
  }

  // =========================================================================
  // VIEW 2: Athletes Management Controller
  // =========================================================================

  async function loadAthletes() {
    const { page, limit, search, sport, status } = state.athletes;
    let url = `/athletes?page=${page}&limit=${limit}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (sport && sport !== "all") url += `&sport=${encodeURIComponent(sport)}`;
    if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;

    const data = await apiFetch(url);
    if (!data) return;

    state.athletes.total = data.total;
    state.athletes.items = data.items;

    renderAthletesTable();
    updateAthletesPagination();
  }

  function renderAthletesTable() {
    const tbody = document.getElementById("table-athletes-body");
    if (!tbody) return;

    if (state.athletes.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="py-12 text-center text-on-surface-variant">No athletes match the current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.athletes.items
      .map((a) => {
        let statusBadge = "bg-emerald-100 text-emerald-800 border border-emerald-300";
        if (a.account_status === "Suspended") statusBadge = "bg-error-container text-on-error-container border border-error/30";
        else if (a.account_status === "Under Review") statusBadge = "bg-amber-100 text-amber-800 border border-amber-300";

        const initials = a.full_name
          .split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("")
          .toUpperCase();

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3.5 px-6">
              <div class="flex items-center gap-3">
                <div class="w-8 h-8 rounded-full bg-secondary/20 text-secondary font-bold flex items-center justify-center text-xs">
                  ${initials}
                </div>
                <div class="flex flex-col">
                  <span class="font-semibold text-on-surface">${escapeHtml(a.full_name)}</span>
                  <span class="text-xs text-on-surface-variant">${escapeHtml(a.email || "No email")}</span>
                </div>
              </div>
            </td>
            <td class="py-3.5 px-4 font-mono text-xs text-on-surface-variant" title="Internal UID: ${escapeHtml(a.id)}">${escapeHtml(a.display_id || (a.id.slice(0, 8) + '...'))}</td>
            <td class="py-3.5 px-4">
              <span class="px-2 py-0.5 text-xs font-semibold rounded bg-surface-container-low text-on-surface border border-outline-variant/40">
                ${escapeHtml(a.primary_sport || "Athletics")}
              </span>
            </td>
            <td class="py-3.5 px-4 text-on-surface-variant">${a.age || "--"} yrs / ${escapeHtml(a.gender || "--")}</td>
            <td class="py-3.5 px-4 font-bold text-on-surface">${a.assessments_count}</td>
            <td class="py-3.5 px-4 text-xs text-on-surface-variant">${formatDate(a.latest_assessment_date)}</td>
            <td class="py-3.5 px-4">
              <span class="inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${statusBadge}">
                ${escapeHtml(a.account_status)}
              </span>
            </td>
            <td class="py-3.5 px-6 text-right">
              <div class="flex items-center justify-end gap-2">
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-secondary transition-colors" title="View Athlete Profile" data-action="athlete-detail" data-id="${escapeHtml(a.id)}">
                  <span class="material-symbols-outlined text-[18px]">visibility</span>
                </button>
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-amber-600 transition-colors" title="Toggle Status" data-action="athlete-toggle" data-id="${escapeHtml(a.id)}" data-status="${escapeHtml(a.account_status)}">
                  <span class="material-symbols-outlined text-[18px]">${a.account_status === "Active" ? "block" : "check_circle"}</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function updateAthletesPagination() {
    const { page, limit, total } = state.athletes;
    const totalPages = Math.ceil(total / limit) || 1;

    const infoEl = document.getElementById("athletes-page-info");
    const prevBtn = document.getElementById("athletes-prev-btn");
    const nextBtn = document.getElementById("athletes-next-btn");

    const start = total === 0 ? 0 : (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    if (infoEl) infoEl.textContent = `Showing ${start}-${end} of ${total} athletes (Page ${page} of ${totalPages})`;
    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= totalPages;
  }

  function initAthletesControls() {
    const searchInput = document.getElementById("athletes-search");
    const sportFilter = document.getElementById("athletes-filter-sport");
    const statusFilter = document.getElementById("athletes-filter-status");
    const prevBtn = document.getElementById("athletes-prev-btn");
    const nextBtn = document.getElementById("athletes-next-btn");
    const exportBtn = document.getElementById("btn-export-athletes");

    let debounceTimer;
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.athletes.search = e.target.value.trim();
          state.athletes.page = 1;
          loadAthletes();
        }, 300);
      });
    }

    if (sportFilter) {
      sportFilter.addEventListener("change", (e) => {
        state.athletes.sport = e.target.value;
        state.athletes.page = 1;
        loadAthletes();
      });
    }

    if (statusFilter) {
      statusFilter.addEventListener("change", (e) => {
        state.athletes.status = e.target.value;
        state.athletes.page = 1;
        loadAthletes();
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.athletes.page > 1) {
          state.athletes.page--;
          loadAthletes();
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        const totalPages = Math.ceil(state.athletes.total / state.athletes.limit);
        if (state.athletes.page < totalPages) {
          state.athletes.page++;
          loadAthletes();
        }
      });
    }

    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        downloadAuthenticatedCsv("registrations");
      });
    }

    const addAthTop = document.getElementById("btn-add-athlete-top");
    if (addAthTop) {
      addAthTop.addEventListener("click", () => openAddAthleteModal());
    }

    // Modal status update button
    const saveStatusBtn = document.getElementById("btn-save-athlete-status");
    if (saveStatusBtn) {
      saveStatusBtn.addEventListener("click", async () => {
        if (!state.selectedAthlete) return;
        const newStatus = document.getElementById("modal-a-status-select").value;
        const res = await apiFetch(`/athletes/${state.selectedAthlete.id}/status`, {
          method: "POST",
          body: JSON.stringify({ status: newStatus }),
        });
        if (res && res.success) {
          showToast(res.message, "success");
          document.getElementById("modal-athlete-detail").classList.remove("open");
          loadAthletes();
        }
      });
    }
  }

  function openAthleteDetail(athleteId) {
    const athlete = state.athletes.items.find((a) => a.id === athleteId);
    if (!athlete) return;

    state.selectedAthlete = athlete;
    const modal = document.getElementById("modal-athlete-detail");

    document.getElementById("modal-a-name").textContent = athlete.full_name;
    document.getElementById("modal-a-id").textContent = `ID: ${athlete.display_id || athlete.id}`;
    document.getElementById("modal-a-sport").textContent = athlete.primary_sport || "Athletics";
    document.getElementById("modal-a-demographics").textContent = `${athlete.age || "--"} yrs / ${athlete.gender || "male"}`;
    document.getElementById("modal-a-trials").textContent = athlete.assessments_count;
    document.getElementById("modal-a-coach").textContent = athlete.assigned_coach_name || "Unassigned";

    const select = document.getElementById("modal-a-status-select");
    if (select) select.value = athlete.account_status;

    const initials = athlete.full_name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
    document.getElementById("modal-a-avatar").textContent = initials;

    modal.classList.add("open");
  }

  async function toggleAthleteStatus(athleteId, currentStatus) {
    const newStatus = currentStatus === "Active" ? "Suspended" : "Active";
    if (newStatus === "Suspended" && !confirm(`Suspend athlete account '${athleteId}'? Historical assessments will be preserved.`)) {
      return;
    }
    const res = await apiFetch(`/athletes/${athleteId}/status`, {
      method: "POST",
      body: JSON.stringify({ status: newStatus }),
    });
    if (res && res.success) {
      showToast(res.message, "success");
      loadAthletes();
    }
  }

  // =========================================================================
  // VIEW 3: Coach Management Controller
  // =========================================================================

  async function loadCoaches() {
    const { page, limit, search, status } = state.coaches;
    let url = `/coaches?page=${page}&limit=${limit}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;

    const data = await apiFetch(url);
    if (!data) return;

    state.coaches.total = data.total;
    state.coaches.items = data.items;

    renderCoachesTable();
    updateCoachesPagination();
  }

  function renderCoachesTable() {
    const tbody = document.getElementById("table-coaches-body");
    if (!tbody) return;

    if (state.coaches.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-12 text-center text-on-surface-variant">No coaches match current criteria.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.coaches.items
      .map((c) => {
        let statusBadge = "bg-emerald-100 text-emerald-800 border border-emerald-300";
        if (c.account_status === "Suspended") statusBadge = "bg-error-container text-on-error-container border border-error/30";

        const initials = c.full_name
          .split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("")
          .toUpperCase();

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3.5 px-6">
              <div class="flex items-center gap-3">
                <div class="w-8 h-8 rounded-full bg-primary-container text-on-primary font-bold flex items-center justify-center text-xs">
                  ${initials}
                </div>
                <div class="flex flex-col">
                  <span class="font-semibold text-on-surface">${escapeHtml(c.full_name)}</span>
                  <span class="text-xs text-on-surface-variant font-mono">${escapeHtml(c.id.slice(0, 8))}...</span>
                </div>
              </div>
            </td>
            <td class="py-3.5 px-4 text-on-surface-variant">${escapeHtml(c.email || "No email")}</td>
            <td class="py-3.5 px-4">
              <span class="px-2 py-0.5 text-xs font-semibold rounded bg-surface-container-low text-on-surface border border-outline-variant/40">
                ${escapeHtml(c.primary_sport || "All Sports")}
              </span>
            </td>
            <td class="py-3.5 px-4">
              <span class="px-2.5 py-1 text-xs font-bold rounded-full bg-secondary-container text-on-secondary-container">
                ${c.assigned_athletes_count} Athletes
              </span>
            </td>
            <td class="py-3.5 px-4 text-xs text-on-surface-variant">${formatDate(c.created_at)}</td>
            <td class="py-3.5 px-4">
              <span class="inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${statusBadge}">
                ${escapeHtml(c.account_status)}
              </span>
            </td>
            <td class="py-3.5 px-6 text-right">
              <div class="flex items-center justify-end gap-2">
                <button class="bg-secondary/10 hover:bg-secondary/20 text-secondary px-3 py-1 rounded text-xs font-semibold transition-colors flex items-center gap-1" data-action="coach-assign" data-id="${escapeHtml(c.id)}">
                  <span class="material-symbols-outlined text-[14px]">person_add</span>
                  <span>Assign</span>
                </button>
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-amber-600 transition-colors" title="Toggle Status" data-action="coach-toggle" data-id="${escapeHtml(c.id)}" data-status="${escapeHtml(c.account_status)}">
                  <span class="material-symbols-outlined text-[18px]">${c.account_status === "Active" ? "block" : "check_circle"}</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function updateCoachesPagination() {
    const { page, limit, total } = state.coaches;
    const totalPages = Math.ceil(total / limit) || 1;

    const infoEl = document.getElementById("coaches-page-info");
    const prevBtn = document.getElementById("coaches-prev-btn");
    const nextBtn = document.getElementById("coaches-next-btn");

    const start = total === 0 ? 0 : (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    if (infoEl) infoEl.textContent = `Showing ${start}-${end} of ${total} coaches (Page ${page} of ${totalPages})`;
    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= totalPages;
  }

  function initCoachesControls() {
    const searchInput = document.getElementById("coaches-search");
    const statusFilter = document.getElementById("coaches-filter-status");
    const prevBtn = document.getElementById("coaches-prev-btn");
    const nextBtn = document.getElementById("coaches-next-btn");
    const exportBtn = document.getElementById("btn-export-coaches");

    let debounceTimer;
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.coaches.search = e.target.value.trim();
          state.coaches.page = 1;
          loadCoaches();
        }, 300);
      });
    }

    if (statusFilter) {
      statusFilter.addEventListener("change", (e) => {
        state.coaches.status = e.target.value;
        state.coaches.page = 1;
        loadCoaches();
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.coaches.page > 1) {
          state.coaches.page--;
          loadCoaches();
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        const totalPages = Math.ceil(state.coaches.total / state.coaches.limit);
        if (state.coaches.page < totalPages) {
          state.coaches.page++;
          loadCoaches();
        }
      });
    }

    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        downloadAuthenticatedCsv("registrations");
      });
    }

    const addCoachTop = document.getElementById("btn-add-coach-top");
    if (addCoachTop) {
      addCoachTop.addEventListener("click", () => openAddCoachModal());
    }

    // Save Coach Assignment
    const saveAssignBtn = document.getElementById("btn-save-coach-assign");
    if (saveAssignBtn) {
      saveAssignBtn.addEventListener("click", async () => {
        if (!state.selectedCoachForAssign) return;
        const selectedCheckboxes = document.querySelectorAll("#modal-c-athlete-list input[type='checkbox']:checked");
        const athleteIds = Array.from(selectedCheckboxes).map((cb) => cb.value);

        const res = await apiFetch(`/coaches/${state.selectedCoachForAssign.id}/assign`, {
          method: "POST",
          body: JSON.stringify({ athlete_ids: athleteIds }),
        });

        if (res && res.success) {
          showToast(res.message, "success");
          document.getElementById("modal-coach-assign").classList.remove("open");
          loadCoaches();
        }
      });
    }
  }

  async function openCoachAssignModal(coachId) {
    const coach = state.coaches.items.find((c) => c.id === coachId);
    if (!coach) return;

    state.selectedCoachForAssign = coach;
    const modal = document.getElementById("modal-coach-assign");
    document.getElementById("modal-c-title").textContent = `Assign Athletes to ${coach.full_name}`;

    const listContainer = document.getElementById("modal-c-athlete-list");
    listContainer.innerHTML = `<div class="py-4 text-center text-on-surface-variant">Loading platform athlete roster...</div>`;
    modal.classList.add("open");

    // Fetch full athletes pool via pagination (never truncate at 50)
    const allAthletes = [];
    let pg = 1;
    while (pg <= 10) {
      const batch = await apiFetch(`/athletes?page=${pg}&limit=100`);
      if (!batch || !Array.isArray(batch.items) || batch.items.length === 0) break;
      allAthletes.push(...batch.items);
      if (allAthletes.length >= (batch.total || 0) || batch.items.length < 100) break;
      pg++;
    }
    if (allAthletes.length === 0) {
      listContainer.innerHTML = `<div class="py-4 text-center text-on-surface-variant">No athletes available in roster.</div>`;
      return;
    }

    listContainer.innerHTML = allAthletes
      .map((a) => {
        const isAssigned = a.assigned_coach_id === coach.id;
        return `
          <label class="flex items-center justify-between p-2 rounded-lg hover:bg-surface-container-low cursor-pointer border border-outline-variant/30 text-body-sm">
            <div class="flex items-center gap-2">
              <input type="checkbox" value="${escapeHtml(a.id)}" ${isAssigned ? "checked" : ""} class="rounded text-secondary focus:ring-secondary w-4 h-4">
              <span class="font-semibold text-on-surface">${escapeHtml(a.full_name)}</span>
            </div>
            <span class="text-xs text-on-surface-variant">${escapeHtml(a.primary_sport || "Athletics")}</span>
          </label>
        `;
      })
      .join("");
  }

  async function toggleCoachStatus(coachId, currentStatus) {
    const newStatus = currentStatus === "Active" ? "Suspended" : "Active";
    if (newStatus === "Suspended" && !confirm(`Suspend coach account '${coachId}'? Assignments and historical reviews will be preserved.`)) {
      return;
    }
    const res = await apiFetch(`/coaches/${coachId}/status`, {
      method: "POST",
      body: JSON.stringify({ status: newStatus }),
    });
    if (res && res.success) {
      showToast(res.message, "success");
      loadCoaches();
    }
  }

  // =========================================================================
  // VIEW 4: Sports Assessments Monitoring Controller
  // =========================================================================

  async function loadAssessments() {
    const { page, limit, search, testId, status } = state.assessments;
    let url = `/assessments?page=${page}&limit=${limit}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (testId && testId !== "all") url += `&test_id=${encodeURIComponent(testId)}`;
    if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;

    const data = await apiFetch(url);
    if (!data) return;

    state.assessments.total = data.total;
    state.assessments.items = data.items;

    renderAssessmentsTable();
    updateAssessmentsPagination();
  }

  function renderAssessmentsTable() {
    const tbody = document.getElementById("table-assessments-body");
    if (!tbody) return;

    if (state.assessments.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="py-12 text-center text-on-surface-variant">No assessments found matching the criteria.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.assessments.items
      .map((s) => {
        let badgeClass = "bg-surface-container-high text-on-surface";
        if (s.verification_status === "verified") badgeClass = "bg-secondary/15 text-secondary border border-secondary/30";
        else if (s.verification_status === "under_review") badgeClass = "bg-amber-100 text-amber-800 border border-amber-300";
        else if (s.verification_status === "rejected") badgeClass = "bg-error-container text-on-error-container border border-error/30";

        const unit = s.unit ? ` ${s.unit}` : "";

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3 px-6 font-mono text-xs text-on-surface-variant" title="${escapeHtml(s.id)}">${escapeHtml(s.id.slice(0, 8))}...</td>
            <td class="py-3 px-4 font-semibold text-on-surface">${escapeHtml(s.athlete_name)}</td>
            <td class="py-3 px-4">
              <div class="flex flex-col">
                <span class="font-medium text-on-surface">${escapeHtml(s.test_name)}</span>
                <span class="text-xs text-on-surface-variant">${escapeHtml(s.sport_category)}</span>
              </div>
            </td>
            <td class="py-3 px-4 font-bold text-secondary">${s.raw_score}${unit}</td>
            <td class="py-3 px-4 text-xs">
              <span class="text-emerald-700 font-semibold">${s.valid_reps} valid</span> / 
              <span class="text-red-600 font-semibold">${s.invalid_reps} inv</span>
            </td>
            <td class="py-3 px-4 text-xs text-on-surface-variant">${escapeHtml(s.detection_method || "AI Vision")}</td>
            <td class="py-3 px-4">
              <span class="inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${badgeClass}">
                ${escapeHtml(s.verification_status.replace("_", " "))}
              </span>
            </td>
            <td class="py-3 px-4 text-xs font-medium ${s.video_upload_status === "uploaded" ? "text-emerald-600" : "text-on-surface-variant"}">
              ${escapeHtml(s.video_upload_status)}
            </td>
            <td class="py-3 px-6 text-right">
              <button class="bg-surface-container-low hover:bg-surface-container text-on-surface px-3 py-1 rounded text-xs font-semibold border border-outline-variant/60 transition-colors flex items-center gap-1 ml-auto" data-action="verify-session" data-id="${escapeHtml(s.id)}">
                <span class="material-symbols-outlined text-[14px]">fact_check</span>
                <span>Audit</span>
              </button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function updateAssessmentsPagination() {
    const { page, limit, total } = state.assessments;
    const totalPages = Math.ceil(total / limit) || 1;

    const infoEl = document.getElementById("assessments-page-info");
    const prevBtn = document.getElementById("assessments-prev-btn");
    const nextBtn = document.getElementById("assessments-next-btn");

    const start = total === 0 ? 0 : (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    if (infoEl) infoEl.textContent = `Showing ${start}-${end} of ${total} trials (Page ${page} of ${totalPages})`;
    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= totalPages;
  }

  function initAssessmentsControls() {
    const searchInput = document.getElementById("assessments-search");
    const testFilter = document.getElementById("assessments-filter-test");
    const statusFilter = document.getElementById("assessments-filter-status");
    const prevBtn = document.getElementById("assessments-prev-btn");
    const nextBtn = document.getElementById("assessments-next-btn");
    const exportBtn = document.getElementById("btn-export-assessments");

    let debounceTimer;
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.assessments.search = e.target.value.trim();
          state.assessments.page = 1;
          loadAssessments();
        }, 300);
      });
    }

    if (testFilter) {
      testFilter.addEventListener("change", (e) => {
        state.assessments.testId = e.target.value;
        state.assessments.page = 1;
        loadAssessments();
      });
    }

    if (statusFilter) {
      statusFilter.addEventListener("change", (e) => {
        state.assessments.status = e.target.value;
        state.assessments.page = 1;
        loadAssessments();
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.assessments.page > 1) {
          state.assessments.page--;
          loadAssessments();
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        const totalPages = Math.ceil(state.assessments.total / state.assessments.limit);
        if (state.assessments.page < totalPages) {
          state.assessments.page++;
          loadAssessments();
        }
      });
    }

    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        downloadAuthenticatedCsv("assessments");
      });
    }

    // Verification Commit Button
    const verifySubmitBtn = document.getElementById("modal-v-submit");
    if (verifySubmitBtn) {
      verifySubmitBtn.addEventListener("click", async () => {
        if (!state.selectedSessionForVerify) return;

        const newStatus = document.getElementById("modal-v-status").value;
        const reason = document.getElementById("modal-v-reason").value.trim();
        const scoreOverride = document.getElementById("modal-v-score").value;

        if (!reason || reason.length < 3) {
          showToast("Please provide an official verification decision reason.", "warning");
          return;
        }

        const payload = {
          verification_status: newStatus,
          decision_reason: reason,
          verified_score: scoreOverride ? parseFloat(scoreOverride) : null,
          notes: "Referee verification committed via SADHAKA Admin Portal.",
        };

        const res = await apiFetch(`/assessments/${state.selectedSessionForVerify.id}/verify`, {
          method: "POST",
          body: JSON.stringify(payload),
        });

        if (res && res.success) {
          showToast(res.message, "success");
          document.getElementById("modal-verification").classList.remove("open");
          loadAssessments();
          loadOverview();
        }
      });
    }
  }

  function openVerificationModal(sessionId) {
    const session = state.assessments.items.find((s) => s.id === sessionId);
    if (!session) return;

    state.selectedSessionForVerify = session;
    const modal = document.getElementById("modal-verification");

    document.getElementById("modal-v-session-id").textContent = session.id;
    document.getElementById("modal-v-athlete-name").textContent = session.athlete_name;
    document.getElementById("modal-v-test-name").textContent = session.test_name;
    document.getElementById("modal-v-raw-score").textContent = `${session.raw_score}${session.unit ? " " + session.unit : ""}`;

    const allowed = ["verified", "under_review", "rejected"];
    const curr = (session.verification_status || "").toLowerCase();
    document.getElementById("modal-v-status").value = allowed.includes(curr) ? curr : "verified";
    document.getElementById("modal-v-reason").value = "";
    document.getElementById("modal-v-score").value = "";

    modal.classList.add("open");
  }

  // =========================================================================
  // VIEW 5: Assessment Results Controller
  // =========================================================================

  async function loadResults() {
    const data = await apiFetch("/assessments?limit=25");
    if (!data) return;

    const tbody = document.getElementById("table-results-body");
    if (!tbody) return;

    if (data.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="py-8 text-center text-on-surface-variant">No assessment results recorded.</td></tr>`;
      return;
    }

    tbody.innerHTML = data.items
      .map((s) => {
        const unit = s.unit ? ` ${s.unit}` : "";
        let badgeClass = "bg-surface-container-high text-on-surface";
        if (s.verification_status === "verified") badgeClass = "bg-secondary/15 text-secondary border border-secondary/30";
        else if (s.verification_status === "under_review") badgeClass = "bg-amber-100 text-amber-800 border border-amber-300";

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3 px-6 font-mono text-xs text-on-surface-variant" title="${escapeHtml(s.id)}">${escapeHtml(s.id.slice(0, 8))}...</td>
            <td class="py-3 px-4 font-semibold text-on-surface">${escapeHtml(s.athlete_name)}</td>
            <td class="py-3 px-4">${escapeHtml(s.test_name)}</td>
            <td class="py-3 px-4 font-bold text-secondary">${s.raw_score}${unit}</td>
            <td class="py-3 px-4 text-emerald-600 font-semibold">${s.valid_reps}</td>
            <td class="py-3 px-4 text-red-600 font-semibold">${s.invalid_reps}</td>
            <td class="py-3 px-4 text-xs text-on-surface-variant">${s.duration_seconds.toFixed(1)}s</td>
            <td class="py-3 px-4">
              <span class="inline-flex px-2 py-0.5 text-xs font-semibold rounded-full ${badgeClass}">
                ${escapeHtml(s.verification_status)}
              </span>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // =========================================================================
  // VIEW 6: Sports Recommendations Controller
  // =========================================================================

  async function loadRecommendations() {
    const data = await apiFetch("/recommendations?limit=30");
    if (!data) return;

    state.recommendations.items = data.items;
    const tbody = document.getElementById("table-recommendations-body");
    if (!tbody) return;

    if (data.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="py-12 text-center text-on-surface-variant">No athlete sports recommendations evaluated yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = data.items
      .map((r) => {
        const r1Obj = r.ranked_sports && r.ranked_sports[0] ? r.ranked_sports[0] : {};
        const r2Obj = r.ranked_sports && r.ranked_sports[1] ? r.ranked_sports[1] : {};
        const r1 = r1Obj.sportName || r1Obj.sport || "Insufficient Data";
        const r2 = r2Obj.sportName || r2Obj.sport || "--";

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3.5 px-6 font-semibold text-on-surface">${escapeHtml(r.athlete_name)}</td>
            <td class="py-3.5 px-4 text-on-surface-variant">${r.age || "--"} yrs / ${escapeHtml(r.gender || "male")}</td>
            <td class="py-3.5 px-4">
              <span class="px-2.5 py-1 text-xs font-bold rounded-full bg-secondary-container text-on-secondary-container">
                ${r.readiness_score || "--"} / 100
              </span>
            </td>
            <td class="py-3.5 px-4 font-semibold text-secondary">${escapeHtml(r1)}</td>
            <td class="py-3.5 px-4 text-on-surface-variant">${escapeHtml(r2)}</td>
            <td class="py-3.5 px-4 font-mono text-xs text-on-surface-variant">${escapeHtml(r.rules_version)}</td>
            <td class="py-3.5 px-4 text-xs text-on-surface-variant">${escapeHtml(r.methodology)}</td>
            <td class="py-3.5 px-6 text-right">
              <span class="text-xs text-on-surface-variant">${formatDate(r.created_at)}</span>
            </td>
          </tr>
        `;
      })
      .join("");

    const exportBtn = document.getElementById("btn-export-recommendations");
    if (exportBtn) {
      exportBtn.onclick = () => {
        downloadAuthenticatedCsv("recommendations");
      };
    }
  }

  // =========================================================================
  // VIEW 7: Sports Categories Controller
  // =========================================================================

  function openCatalogModal(existing = null) {
    let modal = document.getElementById("sadhaka-catalog-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "sadhaka-catalog-modal";
      modal.style.cssText =
        "position:fixed;inset:0;z-index:9990;background:rgba(15,23,42,0.7);display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(modal);
    }
    const isEdit = Boolean(existing);
    const rulesStr = existing && existing.benchmark_rules ? JSON.stringify(existing.benchmark_rules, null, 2) : "";
    modal.innerHTML = `
      <div style="background:#fff;border-radius:16px;padding:24px;max-width:520px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 24px 48px rgba(0,0,0,0.3);">
        <h3 style="margin:0 0 12px;font-size:18px;font-weight:700;color:#0f172a;">${isEdit ? "Edit Assessment & Benchmarks" : "Create Assessment Definition"}</h3>
        <div id="cat-modal-err" style="display:none;background:#fee2e2;color:#b91c1c;padding:8px 10px;border-radius:8px;font-size:12px;margin-bottom:10px;"></div>
        <form id="cat-modal-form" style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
          <label>Test ID (letters, numbers, underscore)
            <input id="cat-id" ${isEdit ? "readonly" : "required"} value="${escapeHtml(existing ? existing.id : "")}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;${isEdit ? "background:#f1f5f9;" : ""}" />
          </label>
          <label>Display Name
            <input id="cat-name" required value="${escapeHtml(existing ? existing.name : "")}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;" />
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label>Category
              <input id="cat-category" required value="${escapeHtml(existing ? existing.category : "")}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;" />
            </label>
            <label>Unit (e.g., reps, cm, seconds)
              <input id="cat-unit" value="${escapeHtml(existing && existing.benchmark_unit ? existing.benchmark_unit : "")}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;" />
            </label>
          </div>
          <label>Direction
            <select id="cat-dir" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;">
              <option value="higher_is_better" ${!existing || existing.benchmark_direction !== "lower_is_better" ? "selected" : ""}>Higher is better</option>
              <option value="lower_is_better" ${existing && existing.benchmark_direction === "lower_is_better" ? "selected" : ""}>Lower is better</option>
            </select>
          </label>
          <label>Description
            <textarea id="cat-desc" rows="2" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;">${escapeHtml(existing && existing.short_description ? existing.short_description : "")}</textarea>
          </label>
          <label>Benchmark Rules JSON (optional; leave blank to avoid inventing benchmarks)
            <textarea id="cat-rules" rows="4" placeholder='{"male":{"excellent":40,"good":30,"average":20}}' style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;margin-top:3px;font-family:monospace;font-size:12px;">${escapeHtml(rulesStr)}</textarea>
          </label>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
            <button type="button" id="cat-cancel" style="padding:8px 14px;border:1px solid #cbd5e1;background:#fff;border-radius:8px;cursor:pointer;">Cancel</button>
            <button type="submit" style="padding:8px 14px;border:none;background:#0f172a;color:#fff;border-radius:8px;font-weight:600;cursor:pointer;">${isEdit ? "Save Changes" : "Create Assessment"}</button>
          </div>
        </form>
      </div>`;
    modal.style.display = "flex";
    modal.querySelector("#cat-cancel").onclick = () => { modal.style.display = "none"; };
    modal.querySelector("#cat-modal-form").onsubmit = async (e) => {
      e.preventDefault();
      const errEl = modal.querySelector("#cat-modal-err");
      errEl.style.display = "none";
      let rulesVal = null;
      const rawRules = modal.querySelector("#cat-rules").value.trim();
      if (rawRules) {
        try {
          rulesVal = JSON.parse(rawRules);
        } catch {
          errEl.textContent = "Benchmark rules must be valid JSON.";
          errEl.style.display = "block";
          return;
        }
      }
      const body = {
        name: modal.querySelector("#cat-name").value.trim(),
        category: modal.querySelector("#cat-category").value.trim(),
        benchmark_unit: modal.querySelector("#cat-unit").value.trim() || null,
        benchmark_direction: modal.querySelector("#cat-dir").value,
        short_description: modal.querySelector("#cat-desc").value.trim() || null,
        benchmark_rules: rulesVal,
      };
      if (!isEdit) body.id = modal.querySelector("#cat-id").value.trim();
      const res = await apiFetch(
        isEdit ? `/assessments/catalog/${encodeURIComponent(existing.id)}` : "/assessments/catalog",
        { method: isEdit ? "PUT" : "POST", body: JSON.stringify(body) }
      );
      if (res && res.id) {
        showToast(`${isEdit ? "Updated" : "Created"} assessment '${res.name}'`, "success");
        modal.style.display = "none";
        loadCategories();
      } else {
        errEl.textContent = "Failed to save assessment. Check tier ordering and field validation.";
        errEl.style.display = "block";
      }
    };
  }

  async function toggleCatalogStatus(testId, isCurrentlyActive) {
    const nextActive = !isCurrentlyActive;
    const label = nextActive ? "activate" : "deactivate";
    if (!confirm(`Confirm ${label} assessment '${testId}'? Historical session records are preserved.`)) return;
    const res = await apiFetch(`/assessments/catalog/${encodeURIComponent(testId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: nextActive }),
    });
    if (res && res.success) {
      showToast(`Assessment '${testId}' is now ${res.is_active ? "active" : "inactive"}.`, "success");
      loadCategories();
    }
  }

  async function changeUserRole(userId, currentRole) {
    const target = (prompt(`Enter new role for '${userId}' (athlete, coach, admin):`, currentRole || "athlete") || "").trim().toLowerCase();
    if (!target || target === currentRole) return;
    if (!["athlete", "coach", "admin"].includes(target)) {
      showToast("Invalid role. Allowed values: athlete, coach, admin.", "error");
      return;
    }
    if (!confirm(`Change role of '${userId}' from '${currentRole}' to '${target}'?`)) return;
    const res = await apiFetch(`/users/${encodeURIComponent(userId)}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role: target }),
    });
    if (res && res.success) {
      showToast(`Updated role for ${userId}: ${res.previous_role} -> ${res.role}`, "success");
      loadUsers();
      loadAthletes();
      loadCoaches();
    }
  }

  function openSportModal(existing = null) {
    const isEdit = Boolean(existing);
    let overlay = document.getElementById("modal-sport-crud");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "modal-sport-crud";
      overlay.className = "fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4";
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = `
      <div class="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 flex flex-col gap-4">
        <div class="flex items-center justify-between border-b pb-3">
          <h3 class="text-lg font-bold text-gray-900">${isEdit ? "Edit Sport Discipline" : "Add New Sport"}</h3>
          <button type="button" id="sport-modal-close" class="text-gray-500 hover:text-gray-800 text-xl">&times;</button>
        </div>
        <form id="sport-crud-form" class="flex flex-col gap-3 text-sm">
          <div>
            <label class="font-semibold text-gray-700">Sport ID (slug)</label>
            <input id="sp-id" required ${isEdit ? "readonly" : ""} value="${escapeHtml(existing?.id || "")}" pattern="[a-z0-9_]+" placeholder="e.g. hockey" class="w-full mt-1 border rounded-lg px-3 py-2 font-mono ${isEdit ? "bg-gray-100" : ""}">
          </div>
          <div>
            <label class="font-semibold text-gray-700">Sport Name</label>
            <input id="sp-name" required value="${escapeHtml(existing?.name || "")}" placeholder="e.g. Field Hockey" class="w-full mt-1 border rounded-lg px-3 py-2">
          </div>
          <div>
            <label class="font-semibold text-gray-700">Category</label>
            <input id="sp-category" required value="${escapeHtml(existing?.category || "Team Sport")}" class="w-full mt-1 border rounded-lg px-3 py-2">
          </div>
          <div>
            <label class="font-semibold text-gray-700">Description (Optional)</label>
            <textarea id="sp-desc" rows="2" class="w-full mt-1 border rounded-lg px-3 py-2">${escapeHtml(existing?.description || "")}</textarea>
          </div>
          <div id="sp-error" class="hidden text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2"></div>
          <div class="flex justify-end gap-2 pt-2 border-t">
            <button type="button" id="sport-modal-cancel" class="px-4 py-2 rounded-lg border text-sm">Cancel</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-secondary text-white font-semibold text-sm">${isEdit ? "Save Sport" : "Create Sport"}</button>
          </div>
        </form>
      </div>`;
    overlay.classList.remove("hidden");
    const close = () => overlay.classList.add("hidden");
    overlay.querySelector("#sport-modal-close").onclick = close;
    overlay.querySelector("#sport-modal-cancel").onclick = close;
    overlay.querySelector("#sport-crud-form").onsubmit = async (e) => {
      e.preventDefault();
      const errBox = overlay.querySelector("#sp-error");
      errBox.classList.add("hidden");
      const payload = {
        name: overlay.querySelector("#sp-name").value.trim(),
        category: overlay.querySelector("#sp-category").value.trim(),
        description: overlay.querySelector("#sp-desc").value.trim() || null,
      };
      if (!isEdit) payload.id = overlay.querySelector("#sp-id").value.trim();
      const res = await apiFetch(isEdit ? `/sports/${encodeURIComponent(existing.id)}` : "/sports", {
        method: isEdit ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      if (!res) {
        errBox.textContent = "Failed to save sport (check slug format or duplicate name).";
        errBox.classList.remove("hidden");
        return;
      }
      showToast(`Sport "${payload.name}" ${isEdit ? "updated" : "created"}.`);
      close();
      loadCategories();
    };
  }

  async function toggleSportStatus(sportId, currentlyActive) {
    const nextActive = !currentlyActive;
    if (!confirm(`${nextActive ? "Activate" : "Deactivate"} sport "${sportId}"? Historical records remain intact.`)) return;
    const res = await apiFetch(`/sports/${encodeURIComponent(sportId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: nextActive }),
    });
    if (res) {
      showToast(`Sport "${sportId}" ${nextActive ? "activated" : "deactivated"}.`);
      loadCategories();
    }
  }

  async function loadCategories() {
    const [tests, sports] = await Promise.all([
      apiFetch("/assessments/catalog?include_inactive=true"),
      apiFetch("/sports?include_inactive=true"),
    ]);
    if (!tests) return;

    state.catalogTests = tests;
    state.sportsCatalog = sports || [];
    const grid = document.getElementById("categories-grid");
    if (!grid) return;

    const sportsCardsHtml = (state.sportsCatalog || [])
      .map((s) => `
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-outline-variant/40 bg-surface-container-low">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="font-semibold text-xs text-on-surface truncate">${escapeHtml(s.name)}</span>
              <span class="px-1.5 py-0.5 text-[9px] font-bold rounded ${s.is_active ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-700"}">${s.is_active ? "Active" : "Inactive"}</span>
            </div>
            <span class="text-[10px] text-on-surface-variant">${escapeHtml(s.category || "Sport")}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button class="px-2 py-0.5 text-[10px] font-semibold rounded border border-outline-variant hover:bg-white" data-action="sport-edit" data-id="${escapeHtml(s.id)}">Edit</button>
            <button class="px-2 py-0.5 text-[10px] font-semibold rounded border border-outline-variant hover:bg-white" data-action="sport-toggle" data-id="${escapeHtml(s.id)}" data-status="${s.is_active ? "active" : "inactive"}">${s.is_active ? "Disable" : "Enable"}</button>
          </div>
        </div>`)
      .join("");

    const sportsPanel = `
      <div class="col-span-full bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/40 shadow-sm flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-headline-sm font-semibold text-on-surface">Sports Registry (${state.sportsCatalog.length})</h3>
            <p class="text-xs text-on-surface-variant">Create, edit, and soft-toggle supported sport disciplines (persisted in database).</p>
          </div>
          <button data-action="sport-create" class="px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary text-xs font-semibold hover:opacity-90 flex items-center gap-1">
            <span class="material-symbols-outlined text-[15px]">add</span>
            <span>New Sport</span>
          </button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">${sportsCardsHtml || '<div class="text-xs text-on-surface-variant">No sports registered.</div>'}</div>
      </div>`;

    const grouped = {};
    for (const t of tests) {
      if (!grouped[t.category]) grouped[t.category] = [];
      grouped[t.category].push(t);
    }

    const toolbar = `
      ${sportsPanel}
      <div class="col-span-full flex items-center justify-between mt-2 mb-1">
        <div class="text-body-sm text-on-surface-variant">${tests.length} assessment definitions (active &amp; historical/inactive)</div>
        <button data-action="catalog-create" class="px-4 py-2 rounded-lg bg-secondary text-white text-xs font-semibold hover:opacity-90 transition-opacity flex items-center gap-1.5">
          <span class="material-symbols-outlined text-[16px]">add</span>
          <span>New Assessment</span>
        </button>
      </div>`;

    if (tests.length === 0) {
      grid.innerHTML = `${toolbar}<div class="p-8 text-center text-on-surface-variant col-span-full">No sports categories defined.</div>`;
      return;
    }

    grid.innerHTML = toolbar + Object.entries(grouped)
      .map(([catName, catTests]) => {
        const testsHtml = catTests
          .map((t) => {
            const activeBadge = t.is_active
              ? `<span class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-800">Active</span>`
              : `<span class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-gray-200 text-gray-700">Inactive</span>`;
            return `
          <li class="flex items-center justify-between gap-2 py-2 border-b border-outline-variant/20 text-body-sm last:border-0">
            <div class="flex flex-col min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="font-medium text-on-surface truncate">${escapeHtml(t.name)}</span>
                ${activeBadge}
              </div>
              <span class="text-[11px] font-mono text-on-surface-variant">${escapeHtml(t.id)} · ${escapeHtml(t.benchmark_unit || "score")} · ${t.sessions_count || 0} trials</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button class="px-2 py-1 text-[11px] font-semibold rounded border border-outline-variant hover:bg-surface-container" data-action="catalog-edit" data-id="${escapeHtml(t.id)}">Edit</button>
              <button class="px-2 py-1 text-[11px] font-semibold rounded border border-outline-variant hover:bg-surface-container" data-action="catalog-toggle" data-id="${escapeHtml(t.id)}" data-status="${t.is_active ? "active" : "inactive"}">${t.is_active ? "Disable" : "Enable"}</button>
            </div>
          </li>`;
          })
          .join("");

        return `
          <div class="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/40 shadow-sm flex flex-col gap-4">
            <div class="flex items-center justify-between pb-3 border-b border-outline-variant/30">
              <h3 class="text-headline-sm font-semibold text-on-surface">${escapeHtml(catName)}</h3>
              <span class="px-2.5 py-0.5 text-xs font-bold rounded-full bg-surface-container-low text-on-surface">
                ${catTests.length} Tests
              </span>
            </div>
            <ul class="flex flex-col">
              ${testsHtml}
            </ul>
          </div>
        `;
      })
      .join("");
  }

  // =========================================================================
  // VIEW 8: Reports Controller
  // =========================================================================

  function initReportsControls() {
    const btnReg = document.getElementById("btn-dl-report-reg");
    const btnAssess = document.getElementById("btn-dl-report-assess");
    const btnRecs = document.getElementById("btn-dl-report-recs");

    if (btnReg) {
      btnReg.addEventListener("click", () => {
        showToast("Generating User Registrations PDF...", "info");
        downloadAuthenticatedCsv("registrations");
      });
    }

    if (btnAssess) {
      btnAssess.addEventListener("click", () => {
        showToast("Generating Assessments Log PDF...", "info");
        downloadAuthenticatedCsv("assessments");
      });
    }

    if (btnRecs) {
      btnRecs.addEventListener("click", () => {
        showToast("Generating Recommendations PDF...", "info");
        downloadAuthenticatedCsv("recommendations");
      });
    }
  }

  // =========================================================================
  // VIEW 9: Notifications & Live Audit Feed
  // =========================================================================

  async function loadNotifications() {
    const data = await apiFetch("/notifications");
    if (!data) return;

    state.notifications = data;
    const list = document.getElementById("notifications-list");
    if (!list) return;

    if (data.length === 0) {
      list.innerHTML = `<div class="p-8 text-center text-on-surface-variant">No alerts or audit entries found.</div>`;
      return;
    }

    list.innerHTML = data
      .map((item) => {
        let icon = "info";
        let iconColor = "text-secondary";
        let cardBg = "bg-surface-container-lowest";

        if (item.severity === "warning") {
          icon = "warning";
          iconColor = "text-amber-500";
        } else if (item.severity === "error") {
          icon = "error";
          iconColor = "text-red-500";
        } else if (item.severity === "success") {
          icon = "check_circle";
          iconColor = "text-emerald-500";
        }

        return `
          <div class="${cardBg} p-4 rounded-xl border border-outline-variant/40 shadow-sm flex items-start gap-4 hover:shadow-md transition-shadow">
            <div class="mt-0.5">
              <span class="material-symbols-outlined text-[24px] ${iconColor}">${icon}</span>
            </div>
            <div class="flex-1 flex flex-col gap-0.5">
              <div class="flex items-center justify-between">
                <span class="font-semibold text-on-surface text-body-sm">${escapeHtml(item.title)}</span>
                <span class="text-xs text-on-surface-variant">${formatDateTime(item.timestamp)}</span>
              </div>
              <p class="text-xs text-on-surface-variant">${escapeHtml(item.message)}</p>
            </div>
          </div>
        `;
      })
      .join("");

    const refreshBtn = document.getElementById("btn-refresh-notifs");
    if (refreshBtn) {
      refreshBtn.onclick = () => {
        showToast("Refreshing notification logs...", "info");
        loadNotifications();
      };
    }
  }

  // =========================================================================
  // VIEW 10: Comprehensive User Management (Athletes, Coaches, Admins)
  // =========================================================================

  async function loadUsers() {
    const { page, limit, search, role, status } = state.users;
    let url = `/users?page=${page}&limit=${limit}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (role && role !== "all") url += `&role=${encodeURIComponent(role)}`;
    if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;

    const data = await apiFetch(url);
    if (!data) return;

    state.users.total = data.total;
    state.users.items = data.items;

    renderUsersTable();
    updateUsersPagination();
    populateCoachDropdowns();
  }

  function renderUsersTable() {
    const tbody = document.getElementById("table-users-body");
    if (!tbody) return;

    if (!state.users.items || state.users.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="py-12 text-center text-on-surface-variant">No users match the selected filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.users.items
      .map((u) => {
        let roleBadge = "bg-secondary/15 text-secondary border border-secondary/30";
        if (u.role === "coach") roleBadge = "bg-blue-100 text-blue-800 border border-blue-300";
        else if (u.role === "admin") roleBadge = "bg-purple-100 text-purple-800 border border-purple-300";

        let statusBadge = "bg-emerald-100 text-emerald-800 border border-emerald-300";
        if (u.status === "suspended") statusBadge = "bg-error-container text-on-error-container border border-error/30";
        else if (u.status === "inactive") statusBadge = "bg-gray-200 text-gray-700 border border-gray-300";

        const initials = (u.full_name || "User")
          .split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("")
          .toUpperCase();

        const demoTag = u.is_demo
          ? `<span class="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-amber-100 text-amber-800 border border-amber-300 ml-1.5" title="Sample Demo Record">Demo</span>`
          : "";

        let linkedInfo = "--";
        if (u.role === "athlete") {
          const coachName = u.linked_coach_name ? escapeHtml(u.linked_coach_name) : `<span class="italic text-on-surface-variant">Unassigned</span>`;
          linkedInfo = `<div class="text-xs">Coach: <span class="font-medium text-on-surface">${coachName}</span></div>
                        <div class="text-[11px] text-on-surface-variant">${u.assessments_count} trials recorded</div>`;
        } else if (u.role === "coach") {
          linkedInfo = `<span class="px-2 py-0.5 text-xs font-semibold rounded-full bg-secondary-container text-on-secondary-container">${u.assigned_athletes_count} Athletes Assigned</span>`;
        } else if (u.role === "admin") {
          linkedInfo = `<span class="text-xs font-medium text-on-surface-variant">National Administration</span>`;
        }

        const specialty = u.primary_sport || u.specialization || "General";
        const loc = u.location ? escapeHtml(u.location) : "India";

        return `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3 px-6">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-full ${u.role === 'coach' ? 'bg-primary-container text-on-primary' : 'bg-secondary text-on-secondary'} font-bold flex items-center justify-center text-xs shadow-sm">
                  ${initials}
                </div>
                <div class="flex flex-col">
                  <div class="flex items-center">
                    <span class="font-semibold text-on-surface">${escapeHtml(u.full_name)}</span>
                    ${demoTag}
                  </div>
                  <span class="text-xs text-on-surface-variant font-mono">${escapeHtml(u.id)}</span>
                </div>
              </div>
            </td>
            <td class="py-3 px-4">
              <span class="inline-flex px-2.5 py-0.5 text-xs font-bold uppercase rounded-full ${roleBadge}">
                ${escapeHtml(u.role)}
              </span>
            </td>
            <td class="py-3 px-4">
              <div class="text-xs text-on-surface font-medium truncate max-w-[180px]">${escapeHtml(u.email || "--")}</div>
              <div class="text-[11px] text-on-surface-variant">${escapeHtml(u.phone || "--")}</div>
            </td>
            <td class="py-3 px-4">
              <div class="text-xs font-semibold text-on-surface">${escapeHtml(specialty)}</div>
              <div class="text-[11px] text-on-surface-variant truncate max-w-[150px]">${loc}</div>
            </td>
            <td class="py-3 px-4">${linkedInfo}</td>
            <td class="py-3 px-4">
              <button data-action="user-toggle" data-id="${escapeHtml(u.id)}" data-status="${escapeHtml(u.status)}" class="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full ${statusBadge} hover:opacity-80 transition-opacity cursor-pointer" title="Click to toggle active/inactive status">
                <span class="w-1.5 h-1.5 rounded-full ${u.status === 'active' ? 'bg-emerald-600' : 'bg-gray-500'}"></span>
                <span class="capitalize">${escapeHtml(u.status)}</span>
              </button>
            </td>
            <td class="py-3 px-4 text-xs text-on-surface-variant">${formatDate(u.created_at)}</td>
            <td class="py-3 px-6 text-right">
              <div class="flex items-center justify-end gap-1.5">
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-secondary transition-colors" title="View Full Details" data-action="user-detail" data-id="${escapeHtml(u.id)}">
                  <span class="material-symbols-outlined text-[18px]">visibility</span>
                </button>
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-secondary transition-colors" title="Edit Profile" data-action="user-edit" data-id="${escapeHtml(u.id)}">
                  <span class="material-symbols-outlined text-[18px]">edit</span>
                </button>
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-indigo-600 transition-colors" title="Change Role (RBAC)" data-action="user-role" data-id="${escapeHtml(u.id)}" data-status="${escapeHtml(u.role)}">
                  <span class="material-symbols-outlined text-[18px]">admin_panel_settings</span>
                </button>
                <button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-amber-600 transition-colors" title="Deactivate / Reactivate Account" data-action="user-toggle" data-id="${escapeHtml(u.id)}" data-status="${escapeHtml(u.status)}">
                  <span class="material-symbols-outlined text-[18px]">${u.status === 'active' ? 'block' : 'check_circle'}</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function updateUsersPagination() {
    const { page, limit, total } = state.users;
    const totalPages = Math.ceil(total / limit) || 1;

    const infoEl = document.getElementById("users-page-info");
    const prevBtn = document.getElementById("users-prev-btn");
    const nextBtn = document.getElementById("users-next-btn");

    const start = total === 0 ? 0 : (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    if (infoEl) infoEl.textContent = `Showing ${start}-${end} of ${total} users (Page ${page} of ${totalPages})`;
    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= totalPages;
  }

  async function populateCoachDropdowns() {
    try {
      const data = await apiFetch("/users?role=coach&limit=50");
      if (data && Array.isArray(data.items)) {
        state.activeCoachesList = data.items;
        const coachOptions = data.items.map((c) => `<option value="${c.id}">${escapeHtml(c.full_name)} (${escapeHtml(c.specialization || c.primary_sport || 'Coach')})</option>`).join("");

        const athCoachSelect = document.getElementById("ath-input-coach");
        if (athCoachSelect) {
          athCoachSelect.innerHTML = `<option value="">-- Unassigned (Self-Directed) --</option>${coachOptions}`;
        }

        const editCoachSelect = document.getElementById("edit-input-assigned-coach");
        if (editCoachSelect) {
          editCoachSelect.innerHTML = `<option value="">-- No Coach Assigned --</option>${coachOptions}`;
        }
      }
    } catch (e) {
      console.warn("Failed to load coach select options:", e);
    }
  }

  function initUsersControls() {
    const searchInput = document.getElementById("users-search");
    const roleFilter = document.getElementById("users-filter-role");
    const statusFilter = document.getElementById("users-filter-status");
    const resetBtn = document.getElementById("users-reset-filters");
    const prevBtn = document.getElementById("users-prev-btn");
    const nextBtn = document.getElementById("users-next-btn");

    let debounceTimer;
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.users.search = e.target.value.trim();
          state.users.page = 1;
          loadUsers();
        }, 300);
      });
    }

    if (roleFilter) {
      roleFilter.addEventListener("change", (e) => {
        state.users.role = e.target.value;
        state.users.page = 1;
        loadUsers();
      });
    }

    if (statusFilter) {
      statusFilter.addEventListener("change", (e) => {
        state.users.status = e.target.value;
        state.users.page = 1;
        loadUsers();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (searchInput) searchInput.value = "";
        if (roleFilter) roleFilter.value = "all";
        if (statusFilter) statusFilter.value = "all";
        state.users.search = "";
        state.users.role = "all";
        state.users.status = "all";
        state.users.page = 1;
        loadUsers();
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.users.page > 1) {
          state.users.page--;
          loadUsers();
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        const totalPages = Math.ceil(state.users.total / state.users.limit);
        if (state.users.page < totalPages) {
          state.users.page++;
          loadUsers();
        }
      });
    }

    // Add Coach Form Handlers
    const btnAddCoachUser = document.getElementById("btn-add-coach-user");
    if (btnAddCoachUser) btnAddCoachUser.addEventListener("click", openAddCoachModal);

    const formAddCoach = document.getElementById("form-add-coach");
    if (formAddCoach) {
      formAddCoach.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errBox = document.getElementById("add-coach-error");
        if (errBox) errBox.classList.add("hidden");

        const coachPw = document.getElementById("coach-input-pw").value.trim();
        if (coachPw.length < 8) {
          if (errBox) {
            errBox.textContent = "Password must be at least 8 characters long.";
            errBox.classList.remove("hidden");
          }
          return;
        }
        const payload = {
          full_name: document.getElementById("coach-input-name").value.trim(),
          email: document.getElementById("coach-input-email").value.trim(),
          phone: document.getElementById("coach-input-phone").value.trim() || null,
          specialization: document.getElementById("coach-input-specialization").value,
          experience_years: parseInt(document.getElementById("coach-input-exp").value, 10) || 0,
          location: document.getElementById("coach-input-location").value.trim() || null,
          status: document.getElementById("coach-input-status").value,
          password: coachPw,
        };

        const res = await apiFetch("/coaches", {
          method: "POST",
          body: JSON.stringify(payload),
        });

        if (res && res.id) {
          showToast(`Coach account created: ${res.full_name} (${res.id})`, "success");
          document.getElementById("modal-add-coach").classList.remove("open");
          formAddCoach.reset();
          loadUsers();
          loadCoaches();
          loadOverview();
        } else if (errBox) {
          errBox.textContent = "Failed to create coach account. Please verify input data.";
          errBox.classList.remove("hidden");
        }
      });
    }

    // Add Athlete Form Handlers
    const btnAddAthleteUser = document.getElementById("btn-add-athlete-user");
    if (btnAddAthleteUser) btnAddAthleteUser.addEventListener("click", openAddAthleteModal);

    const formAddAthlete = document.getElementById("form-add-athlete");
    if (formAddAthlete) {
      formAddAthlete.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errBox = document.getElementById("add-athlete-error");
        if (errBox) errBox.classList.add("hidden");

        const athPw = document.getElementById("ath-input-pw").value.trim();
        if (athPw.length < 8) {
          if (errBox) {
            errBox.textContent = "Password must be at least 8 characters long.";
            errBox.classList.remove("hidden");
          }
          return;
        }
        const coachVal = document.getElementById("ath-input-coach").value;
        const payload = {
          full_name: document.getElementById("ath-input-name").value.trim(),
          email: document.getElementById("ath-input-email").value.trim(),
          phone: document.getElementById("ath-input-phone").value.trim() || null,
          gender: document.getElementById("ath-input-gender").value,
          age: parseInt(document.getElementById("ath-input-age").value, 10) || 18,
          dob: document.getElementById("ath-input-dob").value || null,
          location: document.getElementById("ath-input-location").value.trim() || null,
          primary_sport: document.getElementById("ath-input-sport").value,
          sports_interests: document.getElementById("ath-input-interests").value.trim() || null,
          assigned_coach_id: coachVal || null,
          status: document.getElementById("ath-input-status").value,
          password: athPw,
        };

        const res = await apiFetch("/athletes", {
          method: "POST",
          body: JSON.stringify(payload),
        });

        if (res && res.id) {
          showToast(`Athlete account registered: ${res.full_name} (${res.id})`, "success");
          document.getElementById("modal-add-athlete").classList.remove("open");
          formAddAthlete.reset();
          loadUsers();
          loadAthletes();
          loadOverview();
        } else if (errBox) {
          errBox.textContent = "Failed to register athlete. Please check details.";
          errBox.classList.remove("hidden");
        }
      });
    }

    // Edit User Form Handlers
    const formEditUser = document.getElementById("form-edit-user");
    if (formEditUser) {
      formEditUser.addEventListener("submit", async (e) => {
        e.preventDefault();
        const userId = document.getElementById("edit-user-id").value;
        if (!userId) return;

        const errBox = document.getElementById("edit-user-error");
        if (errBox) errBox.classList.add("hidden");

        const coachSelect = document.getElementById("edit-input-assigned-coach");
        const payload = {
          full_name: document.getElementById("edit-input-name").value.trim(),
          email: document.getElementById("edit-input-email").value.trim(),
          phone: document.getElementById("edit-input-phone").value.trim() || null,
          location: document.getElementById("edit-input-location").value.trim() || null,
          status: document.getElementById("edit-input-status").value,
          assigned_coach_id: coachSelect ? coachSelect.value : null,
        };

        const res = await apiFetch(`/users/${userId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });

        if (res && res.id) {
          showToast(`User profile updated for ${res.full_name}`, "success");
          document.getElementById("modal-edit-user").classList.remove("open");
          loadUsers();
          loadAthletes();
          loadCoaches();
          if (state.selectedUserDetail && state.selectedUserDetail.user.id === userId) {
            openUserDetail(userId);
          }
        } else if (errBox) {
          errBox.textContent = "Failed to update user profile. Ensure email is unique.";
          errBox.classList.remove("hidden");
        }
      });
    }
  }

  function openAddCoachModal() {
    populateCoachDropdowns();
    const errBox = document.getElementById("add-coach-error");
    if (errBox) errBox.classList.add("hidden");
    const modal = document.getElementById("modal-add-coach");
    if (modal) modal.classList.add("open");
  }

  function openAddAthleteModal() {
    populateCoachDropdowns();
    const errBox = document.getElementById("add-athlete-error");
    if (errBox) errBox.classList.add("hidden");
    const modal = document.getElementById("modal-add-athlete");
    if (modal) modal.classList.add("open");
  }

  async function openUserDetail(userId) {
    const data = await apiFetch(`/users/${userId}`);
    if (!data) return;

    state.selectedUserDetail = data;
    const u = data.user;
    const modal = document.getElementById("modal-user-detail");
    if (!modal) return;

    // Header & Badge
    document.getElementById("mud-name").textContent = u.full_name;
    document.getElementById("mud-uid").textContent = `${u.id} • ${u.is_demo ? "Demo Account" : "Platform Account"}`;
    document.getElementById("mud-avatar").textContent = (u.full_name || "U")
      .split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();

    const roleBadge = document.getElementById("mud-role-badge");
    roleBadge.textContent = u.role.toUpperCase();

    const statusBadge = document.getElementById("mud-status-badge");
    statusBadge.textContent = u.status.toUpperCase();
    statusBadge.className = `px-2 py-0.5 text-xs font-semibold rounded-full ${
      u.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-700"
    }`;

    // Profile Grid
    document.getElementById("mud-email").textContent = u.email || "--";
    document.getElementById("mud-phone").textContent = u.phone || "--";
    document.getElementById("mud-location").textContent = u.location || "--";
    document.getElementById("mud-specialty").textContent = u.primary_sport || u.specialization || "--";

    // Toggle status button text
    const toggleBtnText = document.getElementById("mud-toggle-status-text");
    if (toggleBtnText) {
      toggleBtnText.textContent = u.status === "active" ? "Deactivate Account" : "Activate Account";
    }

    const toggleBtn = document.getElementById("btn-mud-toggle-status");
    if (toggleBtn) {
      toggleBtn.onclick = () => toggleUserStatus(u.id, u.status);
    }

    const editBtn = document.getElementById("btn-mud-edit");
    if (editBtn) {
      editBtn.onclick = () => {
        modal.classList.remove("open");
        openEditUserModal(u.id);
      };
    }

    // Role-specific sections
    const athSection = document.getElementById("mud-athlete-section");
    const coachSection = document.getElementById("mud-coach-section");

    if (u.role === "athlete") {
      athSection.classList.remove("hidden");
      coachSection.classList.add("hidden");

      document.getElementById("mud-assigned-coach").textContent = u.linked_coach_name || "Unassigned";
      document.getElementById("mud-total-trials").textContent = u.assessments_count || 0;
      document.getElementById("mud-latest-score").textContent = u.latest_score || "--";

      // Recommendation Card
      const recCard = document.getElementById("mud-rec-card");
      if (data.latest_recommendation) {
        recCard.classList.remove("hidden");
        document.getElementById("mud-rec-score").textContent = `${data.latest_recommendation.readiness_score || "--"} / 100`;
        const topSport = (data.latest_recommendation.ranked_sports && data.latest_recommendation.ranked_sports[0])
          ? data.latest_recommendation.ranked_sports[0].sport
          : "General";
        document.getElementById("mud-rec-sport").textContent = topSport;
        document.getElementById("mud-rec-meta").textContent = `${data.latest_recommendation.methodology || "MAUT"} • ${data.latest_recommendation.rules_version || "sai_v2.4"}`;
      } else {
        recCard.classList.add("hidden");
      }

      // Assessment trials table
      const trialsTbody = document.getElementById("mud-trials-tbody");
      if (data.assessments && data.assessments.length > 0) {
        trialsTbody.innerHTML = data.assessments
          .map((t) => `
            <tr>
              <td class="py-2 px-3 font-medium text-on-surface">${escapeHtml(t.test_name)}</td>
              <td class="py-2 px-3 font-bold text-secondary">${t.raw_score} ${escapeHtml(t.unit || "")}</td>
              <td class="py-2 px-3 text-emerald-600 font-semibold">${t.valid_reps}</td>
              <td class="py-2 px-3"><span class="px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${t.verification_status === 'verified' ? 'bg-secondary/15 text-secondary' : 'bg-amber-100 text-amber-800'}">${escapeHtml(t.verification_status)}</span></td>
              <td class="py-2 px-3 text-on-surface-variant">${formatDate(t.created_at)}</td>
            </tr>
          `)
          .join("");
      } else {
        trialsTbody.innerHTML = `<tr><td colspan="5" class="py-4 text-center text-on-surface-variant">No assessment trials recorded.</td></tr>`;
      }
    } else if (u.role === "coach") {
      athSection.classList.add("hidden");
      coachSection.classList.remove("hidden");

      document.getElementById("mud-assigned-count").textContent = data.assigned_athletes.length;
      const athTbody = document.getElementById("mud-athletes-tbody");
      if (data.assigned_athletes && data.assigned_athletes.length > 0) {
        athTbody.innerHTML = data.assigned_athletes
          .map((a) => `
            <tr>
              <td class="py-2 px-3 font-medium text-on-surface">${escapeHtml(a.full_name)} <span class="font-mono text-[10px] text-on-surface-variant">(${a.id})</span></td>
              <td class="py-2 px-3 text-secondary font-medium">${escapeHtml(a.primary_sport || "--")}</td>
              <td class="py-2 px-3 text-on-surface-variant">${escapeHtml(a.location || "--")}</td>
              <td class="py-2 px-3"><span class="px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${a.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}">${escapeHtml(a.status)}</span></td>
            </tr>
          `)
          .join("");
      } else {
        athTbody.innerHTML = `<tr><td colspan="4" class="py-4 text-center text-on-surface-variant">No athletes currently assigned.</td></tr>`;
      }
    } else {
      athSection.classList.add("hidden");
      coachSection.classList.add("hidden");
    }

    modal.classList.add("open");
  }

  async function openEditUserModal(userId) {
    const data = await apiFetch(`/users/${userId}`);
    if (!data) return;

    await populateCoachDropdowns();
    const u = data.user;
    const modal = document.getElementById("modal-edit-user");
    if (!modal) return;

    document.getElementById("edit-user-id").value = u.id;
    document.getElementById("edit-input-name").value = u.full_name || "";
    document.getElementById("edit-input-email").value = u.email || "";
    document.getElementById("edit-input-phone").value = u.phone || "";
    document.getElementById("edit-input-location").value = u.location || "";
    document.getElementById("edit-input-status").value = u.status || "active";

    const coachGroup = document.getElementById("edit-group-coach-select");
    const coachSelect = document.getElementById("edit-input-assigned-coach");
    if (u.role === "athlete") {
      if (coachGroup) coachGroup.classList.remove("hidden");
      if (coachSelect) coachSelect.value = u.linked_coach_id || "";
    } else {
      if (coachGroup) coachGroup.classList.add("hidden");
    }

    const errBox = document.getElementById("edit-user-error");
    if (errBox) errBox.classList.add("hidden");

    modal.classList.add("open");
  }

  async function toggleUserStatus(userId, currentStatus) {
    const newStatus = (currentStatus || "").toLowerCase() === "active" ? "inactive" : "active";
    if (newStatus === "inactive" && !confirm(`Deactivate account '${userId}'? Historical assessment records are preserved (soft deactivation).`)) {
      return;
    }
    const res = await apiFetch(`/users/${userId}/status`, {
      method: "POST",
      body: JSON.stringify({ status: newStatus }),
    });

    if (res && res.success) {
      showToast(`User ${userId} status updated to '${res.status}'`, "success");
      loadUsers();
      loadAthletes();
      loadCoaches();
      if (state.selectedUserDetail && state.selectedUserDetail.user.id === userId) {
        state.selectedUserDetail.user.status = res.status;
        const statusBadge = document.getElementById("mud-status-badge");
        if (statusBadge) {
          statusBadge.textContent = res.status.toUpperCase();
          statusBadge.className = `px-2 py-0.5 text-xs font-semibold rounded-full ${
            res.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-700"
          }`;
        }
        const toggleBtnText = document.getElementById("mud-toggle-status-text");
        if (toggleBtnText) {
          toggleBtnText.textContent = res.status === "active" ? "Deactivate Account" : "Activate Account";
        }
      }
    }
  }

  // =========================================================================
  // VIEW 11: System Settings Controller
  // =========================================================================

  async function loadSettings() {
    const data = await apiFetch("/settings");
    if (!data) return;

    state.settings = data;

    document.getElementById("setting-benchmark-version").value = data.benchmark_version || "sai_v2.4_2026";
    document.getElementById("setting-sync-interval").value = data.sync_interval_seconds || 60;
    document.getElementById("setting-cache-retention").value = data.offline_cache_retention_days || 30;
    document.getElementById("setting-video-size").value = data.max_video_upload_mb || 250;

    document.getElementById("setting-auto-verify").checked = Boolean(data.auto_verify_high_confidence);
    document.getElementById("setting-require-video").checked = Boolean(data.require_video_for_national_trials);
    document.getElementById("setting-allow-coach-reg").checked = Boolean(data.allow_coach_self_registration);
  }

  function initSettingsControls() {
    const form = document.getElementById("form-settings");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const payload = {
        benchmark_version: document.getElementById("setting-benchmark-version").value.trim(),
        sync_interval_seconds: parseInt(document.getElementById("setting-sync-interval").value, 10) || 60,
        offline_cache_retention_days: parseInt(document.getElementById("setting-cache-retention").value, 10) || 30,
        max_video_upload_mb: parseInt(document.getElementById("setting-video-size").value, 10) || 250,
        auto_verify_high_confidence: document.getElementById("setting-auto-verify").checked,
        require_video_for_national_trials: document.getElementById("setting-require-video").checked,
        allow_coach_self_registration: document.getElementById("setting-allow-coach-reg").checked,
      };

      const res = await apiFetch("/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });

      if (res) {
        showToast("System settings successfully persisted.", "success");
      }
    });
  }

  // =========================================================================
  // Global Initialization
  // =========================================================================

  function init() {
    initNavigation();
    initAthletesControls();
    initCoachesControls();
    initAssessmentsControls();
    initReportsControls();
    initSettingsControls();
    initUsersControls();

    // Initial Overview load
    loadOverview();

    // Expose public hooks for HTML inline event callbacks
    window.adminApp = {
      openAthleteDetail,
      toggleAthleteStatus,
      openCoachAssignModal,
      toggleCoachStatus,
      openVerificationModal,
      openUserDetail,
      openEditUserModal,
      toggleUserStatus,
      openAddCoachModal,
      openAddAthleteModal,
      navigateTo,
    };
  }

  // Run on DOM ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
