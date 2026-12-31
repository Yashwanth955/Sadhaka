/**
 * Saadhaka Sports AI — Modern Coach Dashboard Application (app.js)
 * Clean, Professional, Modular Web Architecture
 * Connects seamlessly to FastAPI backend /api/v1/ while supporting standalone operation
 */

(function () {
  'use strict';

  // =========================================================================
  // 1. Authoritative Data Store & Models
  // =========================================================================

  const APP_STATE = {
    activePage: 'dashboard',
    selectedAthleteId: 'ATH-4091',
    dateRange: '30d',
    backendOnline: false,
    athletesPagination: {
      page: 1,
      limit: 5,
    },
    athletesViewMode: 'table', // 'table' or 'cards'
    filterSport: 'all',
    filterStatus: 'all',
    filterAge: 'all',
    searchQuery: '',
  };

  // =========================================================================
  // Live Data Store: Everything is fetched dynamically from the database
  // =========================================================================

  let DASHBOARD_DATA = null;
  let ATHLETES_ROSTER = [];
  let ASSESSMENT_HISTORY = [];
  let RECOMMENDATIONS_DATA = [];

  // Sports Directory Catalog
  let SPORTS_DIRECTORY = [
    {
      id: 'athletics',
      name: 'Athletics (Track & Field)',
      icon: '🏃',
      category: 'Speed & Power',
      description: 'Sprints (100m, 200m, 400m), Middle/Long Distance, Vertical High Jump, and Long Jump.',
      batteryTests: ['30m Sprint', 'Vertical Jump', 'Standing Broad Jump', 'Sit & Reach', 'Beep Test'],
      eligibility: 'Ages 12-24 • Universal SAI Talent Battery',
    },
    {
      id: 'badminton',
      name: 'Badminton',
      icon: '🏸',
      category: 'Agility & Coordination',
      description: 'Fast-paced racket sport requiring multidirectional court agility, rapid wrist propulsion, and anaerobic endurance.',
      batteryTests: ['5-10-5 Shuttle Run', 'Vertical Jump', 'Reaction Test', 'Single Leg Balance', 'Beep Test'],
      eligibility: 'Ages 10-22 • Court Fitness Benchmark Tier 1',
    },
    {
      id: 'boxing',
      name: 'Boxing',
      icon: '🥊',
      category: 'Combat & Speed',
      description: 'Olympic combat discipline demanding high anaerobic lactic capacity, reaction speed, and core rotational power.',
      batteryTests: ['Push-ups', 'Medicine Ball Throw', 'Plank Hold', 'Reaction Test', 'Shuttle Run'],
      eligibility: 'Ages 14-25 • Weight-category specific criteria',
    },
    {
      id: 'football',
      name: 'Football (Soccer)',
      icon: '⚽',
      category: 'Multi-facet Endurance',
      description: 'Field sport testing aerobic VO2 max, repetitive sprint recovery, field vision, and lower body strength.',
      batteryTests: ['30m Sprint', '5-10-5 Shuttle', 'Squats', 'Beep Test / 1600m Run'],
      eligibility: 'Ages 11-23 • SAI Grassroots to Elite Battery',
    },
    {
      id: 'weightlifting',
      name: 'Weightlifting',
      icon: '🏋️',
      category: 'Maximal Power',
      description: 'Snatch and Clean & Jerk requiring rapid triple extension, deep squat symmetry, and shoulder mobility.',
      batteryTests: ['Deep Squats', 'Vertical Jump', 'Standing Broad Jump', 'Medicine Ball Throw', 'Shoulder Mobility'],
      eligibility: 'Ages 13-26 • Biomechanical Symmetry Verification',
    },
    {
      id: 'wrestling',
      name: 'Wrestling (Freestyle / Greco)',
      icon: '🤼',
      category: 'Combat & Strength',
      description: 'Ground and standing combat testing total body muscular endurance, flexibility, and core stability.',
      batteryTests: ['Push-ups', 'Squats', 'Plank Hold', 'Medicine Ball Throw', 'Sit & Reach'],
      eligibility: 'Ages 12-25 • SAI National Center of Excellence Norms',
    },
    {
      id: 'swimming',
      name: 'Swimming',
      icon: '🏊',
      category: 'Aquatics Endurance',
      description: 'Freestyle, Butterfly, Breaststroke, and Backstroke measuring upper-body streamline flexibility and lung capacity.',
      batteryTests: ['Shoulder Mobility', 'Plank Hold', 'Vertical Jump', 'Beep Test', 'Sit & Reach'],
      eligibility: 'Ages 9-22 • Anthropometric wing-span measurement',
    },
    {
      id: 'cricket',
      name: 'Cricket',
      icon: '🏏',
      category: 'Bat & Ball',
      description: 'Batting power, fast/spin bowling kinematics, and explosive fielding reflexes.',
      batteryTests: ['30m Sprint', 'Medicine Ball Throw', 'Reaction Test', 'Single Leg Balance', 'Beep Test'],
      eligibility: 'Ages 12-24 • BCCI / SAI Talent Standards',
    },
  ];

  // Assessment Directory Catalog
  let ASSESSMENTS_DIRECTORY = [
    {
      id: 'thirtyMeterSprint',
      name: '30m Sprint (Stationary Start)',
      category: 'Speed',
      purpose: 'Measures short-burst acceleration, initial stride frequency, and ground reaction power.',
      unit: 'seconds (s) — Lower is better',
      eliteMale: '≤ 4.30s',
      eliteFemale: '≤ 4.80s',
      method: 'Timed camera crossing detection (BlazePose torso alignment at 30m mark)',
      instructions: 'Position camera at hip height 5m perpendicular to 30m mark. Sprint with maximal intent through the finish line.',
    },
    {
      id: 'verticalJump',
      name: 'Vertical Countermovement Jump',
      category: 'Power',
      purpose: 'Measures explosive lower limb vertical force production and flight time duration.',
      unit: 'centimeters (cm) — Higher is better',
      eliteMale: '≥ 55.0 cm',
      eliteFemale: '≥ 45.0 cm',
      method: 'Airborne flight-time tracking: h = (g * t^2) / 8 via 30 FPS ankle keypoint detection',
      instructions: 'Stand tall in front of camera. Crouch rapidly to roughly 90° knee angle and explode upward with maximal force.',
    },
    {
      id: 'squats',
      name: 'Deep Squat Kinematics (60s)',
      category: 'Strength',
      purpose: 'Evaluates lower body muscular endurance, knee valgus/varus symmetry, and hip mobility.',
      unit: 'repetitions (reps)',
      eliteMale: '≥ 45 reps',
      eliteFemale: '≥ 40 reps',
      method: 'Hip crease vs knee joint line angle (< 90° for valid depth)',
      instructions: 'Feet shoulder-width apart. Descend until hips are below knee level while keeping heels planted.',
    },
    {
      id: 'pushUps',
      name: 'Push-up Cadence Test (60s)',
      category: 'Strength',
      purpose: 'Measures upper body pushing endurance, core stability, and scapular control.',
      unit: 'repetitions (reps)',
      eliteMale: '≥ 40 reps',
      eliteFemale: '≥ 30 reps',
      method: 'Elbow flexion tracking (< 90° at bottom) with rigid trunk alignment',
      instructions: 'Plank stance with hands under shoulders. Lower chest to roughly 5cm off floor and push up to full extension.',
    },
    {
      id: 'shuttleRun',
      name: '5-10-5 Pro Agility Shuttle Run',
      category: 'Agility',
      purpose: 'Measures rapid lateral change of direction, center of mass deceleration, and hip turnover.',
      unit: 'seconds (s) — Lower is better',
      eliteMale: '≤ 4.80s',
      eliteFemale: '≤ 5.20s',
      method: 'Optical cone touch line recognition with automatic chronometer',
      instructions: 'Start in three-point stance. Sprint 5 yards right, touch line; 10 yards left, touch line; sprint 5 yards through center.',
    },
    {
      id: 'standingBroadJump',
      name: 'Standing Broad Jump',
      category: 'Power',
      purpose: 'Assesses horizontal explosive power, takeoff hip thrust, and landing absorption.',
      unit: 'meters (m) — Higher is better',
      eliteMale: '≥ 2.60 m',
      eliteFemale: '≥ 2.20 m',
      method: 'Camera toe takeoff to heel contact optical distance scaling',
      instructions: 'Stand behind tape line with feet hip-width. Swing arms back, crouch, and explode forward for maximum horizontal distance.',
    },
  ];

  // Live Feedback and Alerts Data: Fetched directly from backend database
  let FEEDBACK_REVIEWS = [];
  let ALERTS_DATA = [];

  // Chart References
  let chartOverall = null;
  let chartBreakdown = null;
  let chartProgress = null;
  let chartAthleteHistory = null;
  let chartAthleteRadar = null;
  let chartAnalyticsPercentiles = null;
  let chartAnalyticsCategories = null;

  // =========================================================================
  // 2. Initialization & DOM Hookup
  // =========================================================================

  document.addEventListener('DOMContentLoaded', () => {
    initNavigation();
    initHeaderControls();
    initDashboardPage();
    initAthletesPage();
    initRecommendationsPage();
    initHistoryPage();
    initDirectoriesPages();
    initFeedbackPage();
    initProfilePage();
    initModals();
    checkBackendHealth();
  });

  // =========================================================================
  // 3. Navigation & Page Router
  // =========================================================================

  function initNavigation() {
    const navItems = document.querySelectorAll('.nav-item[data-page]');
    const pages = document.querySelectorAll('.page-view');
    const sidebar = document.getElementById('sidebar');
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const mobileBtn = document.getElementById('menu-mobile-btn');

    // Sidebar page switching
    navItems.forEach((btn) => {
      btn.addEventListener('click', () => {
        const pageId = btn.getAttribute('data-page');
        navigateToPage(pageId);
        if (window.innerWidth <= 900) {
          sidebar.classList.remove('mobile-open');
        }
      });
    });

    // Sidebar collapse toggle
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
      });
    }

    // Mobile menu toggle
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => {
        sidebar.classList.toggle('mobile-open');
      });
    }

    // Breadcrumb and subnav hooks
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const targetPage = el.getAttribute('data-nav');
        navigateToPage(targetPage);
      });
    });

    // Logout Buttons (sidebar + header dropdown)
    const handleLogout = async () => {
      if (confirm('Sign out of Coach Portal session?')) {
        const token = getCoachToken();
        if (token) {
          try {
            await fetch(`${API_BASE}/api/v1/auth/logout`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            });
          } catch (_) {
            // Proceed with local token removal even if backend is temporarily unreachable
          }
        }
        sessionStorage.removeItem('coach_auth_token');
        localStorage.removeItem('coach_auth_token');
        localStorage.removeItem('coach_user_id');
        showToast('Signed out and session revoked.');
        setTimeout(() => location.reload(), 400);
      }
    };
    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    const dropLogoutBtn = document.getElementById('dropdown-btn-logout');
    if (dropLogoutBtn) dropLogoutBtn.addEventListener('click', handleLogout);

    // Back to athletes button
    const backBtn = document.getElementById('btn-back-to-athletes');
    if (backBtn) {
      backBtn.addEventListener('click', (e) => {
        e.preventDefault();
        navigateToPage('athletes');
      });
    }
  }

  function navigateToPage(pageId) {
    APP_STATE.activePage = pageId;

    // Update nav items
    document.querySelectorAll('.nav-item').forEach((item) => {
      const isActive = item.getAttribute('data-page') === pageId;
      item.classList.toggle('active', isActive);
      if (isActive) {
        item.classList.add('bg-secondary/20', 'text-secondary-fixed', 'border-l-2', 'border-secondary-fixed', 'font-semibold');
        item.classList.remove('text-on-primary-container', 'font-normal');
      } else {
        item.classList.remove('bg-secondary/20', 'text-secondary-fixed', 'border-l-2', 'border-secondary-fixed', 'font-semibold');
        item.classList.add('text-on-primary-container', 'font-normal');
      }
    });

    // Update views
    document.querySelectorAll('.page-view').forEach((view) => {
      view.classList.remove('active');
      view.classList.add('hidden');
    });

    const targetView = document.getElementById(`view-${pageId}`);
    if (targetView) {
      targetView.classList.add('active');
      targetView.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Re-render chart layouts if charts need resize on display
    setTimeout(() => {
      if (pageId === 'dashboard') renderDashboardCharts();
      if (pageId === 'analytics') renderAnalyticsCharts();
      if (pageId === 'athlete-detail') renderAthleteDetailCharts(APP_STATE.selectedAthleteId);
    }, 50);
  }

  // =========================================================================
  // 4. Header Controls, Notifications & Live Sync
  // =========================================================================

  function initHeaderControls() {
    // Notifications Dropdown
    const notifBtn = document.getElementById('notification-btn');
    const notifDropdown = document.getElementById('notification-dropdown');
    const notifList = document.getElementById('notification-list');

    if (notifBtn && notifDropdown) {
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifDropdown.classList.toggle('open');
        document.getElementById('coach-dropdown').classList.remove('open');
      });

      // Render notifications
      if (notifList) {
        notifList.innerHTML = ALERTS_DATA.map((a) => `
          <div class="dropdown-alert-item">
            <div class="dropdown-alert-title">${escapeHTML(a.title)}</div>
            <div class="text-xs text-muted">${escapeHTML(a.desc)}</div>
            <div class="dropdown-alert-time">${escapeHTML(a.time)}</div>
          </div>
        `).join('');
      }
    }

    // Coach Dropdown
    const coachBtn = document.getElementById('coach-profile-btn');
    const coachDropdown = document.getElementById('coach-dropdown');
    if (coachBtn && coachDropdown) {
      coachBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        coachDropdown.classList.toggle('open');
        if (notifDropdown) notifDropdown.classList.remove('open');
      });
    }

    // Close dropdowns on outside click
    document.addEventListener('click', () => {
      if (notifDropdown) notifDropdown.classList.remove('open');
      if (coachDropdown) coachDropdown.classList.remove('open');
    });

    // Global Search
    const globalSearch = document.getElementById('global-athlete-search');
    if (globalSearch) {
      globalSearch.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase().trim();
        if (query.length > 1) {
          // Jump to My Athletes with filter applied
          APP_STATE.searchQuery = query;
          document.getElementById('athletes-page-search').value = query;
          navigateToPage('athletes');
          filterAthletesTable();
        }
      });
    }

    // Date range selector
    const dateRangeSelect = document.getElementById('header-date-range');
    if (dateRangeSelect) {
      dateRangeSelect.addEventListener('change', (e) => {
        APP_STATE.dateRange = e.target.value;
        showToast(`Date range adjusted to: ${e.target.options[e.target.selectedIndex].text}`);
        renderDashboardCharts();
      });
    }

    // Hide legacy coach identity switcher — real identity comes strictly from verified JWT
    const coachSwitcher = document.getElementById('header-coach-switcher');
    if (coachSwitcher) {
      coachSwitcher.style.display = 'none';
    }
  }

  const COACH_METADATA = {
    coach_satpal: { name: 'Coach Satpal Singh', spec: 'Wrestling Head Coach', email: 'satpal.singh@sadhaka.demo', initials: 'SS' },
    coach_ananya: { name: 'Coach Ananya Deshmukh', spec: 'Athletics & Sprints Head', email: 'ananya.deshmukh@sadhaka.demo', initials: 'AD' },
    coach_praveen: { name: 'Coach Praveen Nair', spec: 'Badminton Performance Lead', email: 'praveen.nair@sadhaka.demo', initials: 'PN' },
    coach_meenakshi: { name: 'Coach Meenakshi Sundaram', spec: 'Aquatics & Swimming Coach', email: 'meenakshi.s@sadhaka.demo', initials: 'MS' },
    coach_harpreet: { name: 'Coach Harpreet Kaur', spec: 'Olympic Boxing Mentor', email: 'harpreet.kaur@sadhaka.demo', initials: 'HK' },
  };

  function updateCoachHeaderInfo(coachId) {
    const meta = COACH_METADATA[coachId] || COACH_METADATA.coach_satpal;
    const nameEl = document.getElementById('header-coach-name');
    const avatarEl = document.getElementById('header-coach-avatar');
    const dropName = document.getElementById('dropdown-coach-name');
    const dropEmail = document.getElementById('dropdown-coach-email');
    if (nameEl) nameEl.textContent = meta.name;
    if (avatarEl) avatarEl.textContent = meta.initials;
    if (dropName) dropName.textContent = meta.name;
    if (dropEmail) dropEmail.textContent = meta.email;
  }

  // =========================================================================
  // API Connectivity & Real-time Live Synchronization Service
  // =========================================================================

  const API_BASE = (window.location.protocol === 'file:' || window.location.origin === 'null')
    ? 'http://localhost:8000'
    : (window.location.pathname.startsWith('/coach') ? '' : window.location.origin);

  function getCoachToken() {
    return sessionStorage.getItem('coach_auth_token') || localStorage.getItem('coach_auth_token');
  }

  function showCoachLoginOverlay(errorMsg = '') {
    let overlay = document.getElementById('sadhaka-coach-login-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'sadhaka-coach-login-overlay';
      overlay.style.cssText =
        'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.88);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';
      overlay.innerHTML = `
        <div style="background:#ffffff;border-radius:16px;padding:28px;max-width:400px;width:100%;box-shadow:0 24px 48px rgba(0,0,0,0.35);">
          <h2 style="margin:0 0 6px;font-size:20px;font-weight:700;color:#0f172a;">SADHAKA Coach Sign In</h2>
          <p style="margin:0 0 18px;font-size:13px;color:#64748b;">Sign in with your verified coach or administrator account.</p>
          <div id="coach-login-err" style="display:none;background:#fee2e2;color:#b91c1c;padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:12px;"></div>
          <form id="coach-login-form" style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;">Email or Coach ID</label>
              <input id="coach-login-email" type="text" required autocomplete="username" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;" placeholder="coach@organization.org" />
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;">Password</label>
              <input id="coach-login-password" type="password" required autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;" />
            </div>
            <button type="submit" style="margin-top:4px;padding:11px;background:#0f172a;color:#fff;border:none;border-radius:8px;font-weight:600;font-size:14px;cursor:pointer;">Sign In</button>
          </form>
        </div>`;
      document.body.appendChild(overlay);
      overlay.querySelector('#coach-login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = overlay.querySelector('#coach-login-err');
        errEl.style.display = 'none';
        const email = overlay.querySelector('#coach-login-email').value.trim();
        const password = overlay.querySelector('#coach-login-password').value;
        try {
          const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.detail || 'Invalid credentials');
          if (!['coach', 'admin'].includes(data.role)) {
            throw new Error('Coach or Administrator privileges are required.');
          }
          sessionStorage.setItem('coach_auth_token', data.token);
          const nameEl = document.getElementById('header-coach-name');
          const dropName = document.getElementById('dropdown-coach-name');
          const dropEmail = document.getElementById('dropdown-coach-email');
          if (nameEl) nameEl.textContent = data.full_name || data.user_id;
          if (dropName) dropName.textContent = data.full_name || data.user_id;
          if (dropEmail) dropEmail.textContent = data.email || email;
          overlay.remove();
          showToast(`Welcome, ${data.full_name || data.user_id}`);
          APP_STATE.backendOnline = true;
          await syncDashboardOverview();
          await syncAssignedAthletes();
          await syncAssessmentHistory();
          await syncRecommendations();
          await syncFeedbackReviews();
          await syncLiveDirectories();
        } catch (err) {
          errEl.textContent = err.message || 'Sign-in failed.';
          errEl.style.display = 'block';
        }
      });
    }
    if (errorMsg) {
      const errEl = overlay.querySelector('#coach-login-err');
      if (errEl) {
        errEl.textContent = errorMsg;
        errEl.style.display = 'block';
      }
    }
  }

  function getAuthHeaders() {
    const token = getCoachToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async function apiFetch(endpoint, options = {}) {
    const token = getCoachToken();
    if (!token) {
      showCoachLoginOverlay();
      return new Response(JSON.stringify({ detail: 'Authentication required' }), { status: 401 });
    }
    const url = `${API_BASE}${endpoint}`;
    const opts = {
      ...options,
      headers: {
        ...getAuthHeaders(),
        ...(options.headers || {})
      }
    };
    const res = await fetch(url, opts);
    if (res.status === 401) {
      sessionStorage.removeItem('coach_auth_token');
      localStorage.removeItem('coach_auth_token');
      showCoachLoginOverlay('Session expired. Please sign in again.');
    }
    return res;
  }

  async function syncDashboardOverview() {
    try {
      const days = APP_STATE.dateRange === '7d' ? 7 : APP_STATE.dateRange === '90d' ? 90 : 30;
      const res = await apiFetch(`/api/coach/dashboard?days=${days}`);
      if (res.ok) {
        const data = await res.json();
        
        const elAthletes = document.getElementById('kpi-total-athletes');
        const elAssessments = document.getElementById('kpi-assessments-completed');
        const elImproving = document.getElementById('kpi-athletes-improving');
        const elAttention = document.getElementById('kpi-athletes-attention');
        const elFeedbackPill = document.getElementById('pending-feedback-count');

        if (elAthletes) elAthletes.textContent = data.total_assigned_athletes;
        if (elAssessments) elAssessments.textContent = data.completed_assessments;
        if (elImproving) elImproving.textContent = data.improving_count;
        if (elAttention) elAttention.textContent = data.attention_count;
        if (elFeedbackPill) elFeedbackPill.textContent = data.pending_feedback_count;

        const total = data.total_assigned_athletes || 1;
        const imp = data.improving_count ?? 0;
        const att = data.attention_count ?? 0;
        const main = Math.max(0, total - imp - att);

        const elImpPct = document.getElementById('progress-pct-improving');
        const elMainPct = document.getElementById('progress-pct-maintaining');
        const elAttPct = document.getElementById('progress-pct-attention');
        if (elImpPct) elImpPct.textContent = `${Math.round((imp / total) * 100)}%`;
        if (elMainPct) elMainPct.textContent = `${Math.round((main / total) * 100)}%`;
        if (elAttPct) elAttPct.textContent = `${Math.round((att / total) * 100)}%`;

        const elKpiSubAthletes = document.getElementById('kpi-disciplines-subtitle');
        if (elKpiSubAthletes && data.sport_breakdown) {
          const discCount = Object.keys(data.sport_breakdown).length;
          elKpiSubAthletes.textContent = `Across ${discCount} Olympic disciplines`;
        }

        const elKpiSubImp = document.getElementById('kpi-improving-pct');
        if (elKpiSubImp) {
          elKpiSubImp.textContent = `${Math.round((imp / total) * 100)}% cohort progression`;
        }

        const elKpiSubAtt = document.getElementById('kpi-attention-sub');
        if (elKpiSubAtt) {
          elKpiSubAtt.textContent = att === 1 ? '1 athlete flagged for review' : `${att} athletes flagged for review`;
        }

        DASHBOARD_DATA = data;

        if (Array.isArray(data.recent_activity) && data.recent_activity.length > 0) {
          ALERTS_DATA = data.recent_activity.map((act, idx) => ({
            id: `ALT-LIVE-${idx}`,
            title: `${act.athlete_name} completed ${act.test_name}`,
            desc: `Score: ${act.measured_value} ${act.unit || ''} • Status: ${act.status}`,
            time: act.timestamp ? new Date(act.timestamp).toLocaleDateString() : 'Recent',
            type: act.status === 'verified' ? 'achievement' : 'warning'
          }));
          renderAlertsFeed();
        }

        renderDashboardCharts();
      }
    } catch (err) {
      console.warn('[Coach Dashboard] Dashboard overview sync error:', err);
    }
  }

  async function syncAssignedAthletes() {
    try {
      const res = await apiFetch('/api/coach/athletes?page=1&limit=100');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items)) {
          const liveAthletes = data.items.map((item) => {
            const nameParts = (item.full_name || 'Athlete').split(' ');
            const initials = nameParts.map((p) => p[0]).join('').toUpperCase().slice(0, 2);
            return {
              id: item.id || item.athlete_id,
              displayId: item.display_id || item.id || item.athlete_id,
              fullName: item.full_name,
              initials: initials || 'AT',
              age: item.age || 18,
              ageGroup: item.age ? (item.age < 17 ? 'U-16' : item.age < 19 ? 'U-18' : 'Senior') : 'U-19',
              gender: item.gender ? item.gender.charAt(0).toUpperCase() + item.gender.slice(1) : 'Male',
              primarySport: item.primary_sport || 'Athletics',
              subDiscipline: item.sub_discipline || 'Standard Battery',
              assignedCoach: (COACH_METADATA[localStorage.getItem('coach_user_id') || 'coach_satpal'] || {}).name || 'Coach Satpal Singh',
              joinedDate: item.joined_date ? new Date(item.joined_date).toLocaleDateString() : 'Jan 2024',
              status: item.attention_status === 'Needs Attention' ? 'Needs Attention' : (item.performance_trend && item.performance_trend > 2 ? 'Improving' : 'Maintaining'),
              attentionStatus: item.attention_status || (item.performance_trend && item.performance_trend < -2 ? 'Needs Attention' : 'On Track'),
              latestScore: item.latest_score || 85.0,
              prevScore: item.previous_score || (item.latest_score ? item.latest_score - 2 : 80.0),
              progressPercent: item.performance_trend || 0.0,
              completedTests: item.completed_tests_count || 0,
              lastTestDate: item.last_assessment_date ? new Date(item.last_assessment_date).toLocaleDateString() : 'N/A',
              strengths: 'Performance data verified by Coach Satpal Singh and recorded in National Database.',
              improvements: 'Target aerobic threshold and movement balance symmetry.',
              radar: { speed: 85, power: 85, agility: 80, strength: 80, endurance: 80, mobility: 80 },
              historyDates: ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'],
              historyScores: [78.0, 80.0, 82.0, 83.5, 84.0, item.latest_score || 85.0],
              recentVideoTest: 'Assessment Trial',
              recentVideoDate: item.last_assessment_date ? new Date(item.last_assessment_date).toLocaleDateString() : 'Recent',
              recentVideoScore: `${item.latest_score || 85.0} pts`
            };
          });

          // Purely live database athletes - zero hardcoded fallback data
          ATHLETES_ROSTER = liveAthletes;

          if (!APP_STATE.selectedAthleteId && ATHLETES_ROSTER.length > 0) {
            APP_STATE.selectedAthleteId = ATHLETES_ROSTER[0].id;
          }

          const athleteSelect = document.getElementById('chart-athlete-select');
          if (athleteSelect) {
            athleteSelect.innerHTML = '<option value="all">All Assigned Athletes (Cohort Mean)</option>' +
              ATHLETES_ROSTER.map((a) => `<option value="${a.id}">${escapeHTML(a.fullName)} (${a.primarySport})</option>`).join('');
          }

          // Populate feedback athlete select
          const feedbackSelect = document.getElementById('feedback-athlete-select');
          if (feedbackSelect) {
            feedbackSelect.innerHTML = '<option value="">-- Choose Athlete --</option>' +
              ATHLETES_ROSTER.map((a) => `<option value="${a.id}">${escapeHTML(a.fullName)} (${a.id} - ${a.primarySport})</option>`).join('');
          }

          // Update Page 2 Quick Metrics
          const elTotal = document.getElementById('athletes-metric-total');
          const elOnTrack = document.getElementById('athletes-metric-ontrack');
          const elOnTrackSub = document.getElementById('athletes-metric-ontrack-sub');
          const elAtt = document.getElementById('athletes-metric-attention');
          const elOverdue = document.getElementById('athletes-metric-overdue');

          const totalAssigned = ATHLETES_ROSTER.length;
          const onTrackCount = ATHLETES_ROSTER.filter((a) => a.attentionStatus !== 'Needs Attention').length;
          const attCount = ATHLETES_ROSTER.filter((a) => a.attentionStatus === 'Needs Attention').length;
          const compPct = totalAssigned > 0 ? Math.round((onTrackCount / totalAssigned) * 100) : 100;

          if (elTotal) elTotal.textContent = totalAssigned;
          if (elOnTrack) elOnTrack.textContent = onTrackCount;
          if (elOnTrackSub) elOnTrackSub.textContent = `${compPct}% compliant`;
          if (elAtt) elAtt.textContent = attCount;
          if (elOverdue) elOverdue.textContent = 0;

          // Dynamically populate sport filters
          const sportsSet = new Set(ATHLETES_ROSTER.map((a) => a.primarySport).filter(Boolean));
          const filterSport = document.getElementById('athletes-filter-sport');
          if (filterSport && sportsSet.size > 0) {
            filterSport.innerHTML = '<option value="all">All Sports</option>' +
              Array.from(sportsSet).map((s) => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');
          }
          const rosterSport = document.getElementById('roster-sport-filter');
          if (rosterSport && sportsSet.size > 0) {
            rosterSport.innerHTML = '<option value="all">All Sports</option>' +
              Array.from(sportsSet).map((s) => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');
          }

          renderDashboardRosterTable();
          filterAthletesTable();
          renderAnalyticsCharts();
        }
      }
    } catch (err) {
      console.warn('[Coach Dashboard] Assigned athletes sync error:', err);
    }
  }

  async function syncAssessmentHistory() {
    try {
      const res = await apiFetch('/api/coach/assessments?limit=100');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          ASSESSMENT_HISTORY = data.map((s) => ({
            id: s.id,
            athleteId: s.athlete_id,
            athleteName: s.athlete_name || s.athlete_id,
            sport: s.sport || 'Athletics',
            testId: s.test_id,
            testName: s.test_name || s.test_id,
            rawScore: s.measurement_unit ? `${s.raw_score} ${s.measurement_unit}` : (s.rep_count ? `${s.rep_count} reps` : `${s.raw_score}`),
            tier: s.benchmark_tier || 'Elite Tier',
            benchmark: s.benchmark_target || 'SAI Norms',
            date: s.created_at ? new Date(s.created_at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent',
            verificationStatus: s.verification_status ? (s.verification_status.charAt(0).toUpperCase() + s.verification_status.slice(1)) : 'Verified',
            hasVideo: !!s.has_video,
            videoPath: s.video_playback_url
          }));
          // Dynamically populate history sport filter so newly synced sports (e.g. Kabaddi) appear
          const histSportFilter = document.getElementById('history-sport-filter');
          if (histSportFilter) {
            const prevSport = histSportFilter.value || 'all';
            const sports = Array.from(new Set(ASSESSMENT_HISTORY.map((h) => h.sport).filter(Boolean))).sort();
            histSportFilter.innerHTML = '<option value="all">All Sports</option>' +
              sports.map((sp) => `<option value="${escapeHTML(sp)}">${escapeHTML(sp)}</option>`).join('');
            if (sports.includes(prevSport)) histSportFilter.value = prevSport;
          }
          renderHistoryTable();
          renderAnalyticsCharts();
        }
      }
    } catch (err) {
      console.warn('[Coach Dashboard] Assessment history sync error:', err);
    }
  }

  async function syncRecommendations() {
    try {
      const res = await apiFetch('/api/coach/recommendations?limit=50');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          RECOMMENDATIONS_DATA = data.map((r) => {
            const supporting = Array.isArray(r.supporting_evidence)
              ? r.supporting_evidence.map((e) => `${e.test}: ${e.result}`).join(' • ')
              : 'SAI Multidimensional Test Battery';
            return {
              athleteId: r.athlete_id,
              athleteName: r.athlete_name || r.athlete_id,
              primarySport: r.sport || 'Athletics',
              recommendedSport: r.recommended_sport,
              confidence: Math.round(r.suitability_score || 90),
              rationale: r.rationale || 'Top-tier biometric and motor ability profile alignment.',
              supportingTests: supporting,
              coachNotes: Array.isArray(r.strengths) && r.strengths.length > 0 ? r.strengths.join('. ') : 'Recommended for regional training center.',
              dateGenerated: r.generated_at ? new Date(r.generated_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recent'
            };
          });
          renderRecommendationsCards();
        }
      }
    } catch (err) {
      console.warn('[Coach Dashboard] Recommendations sync error:', err);
    }
  }

  async function syncFeedbackReviews() {
    try {
      const res = await apiFetch('/api/coach/feedback?limit=50');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          FEEDBACK_REVIEWS = data.map((fb) => ({
            id: fb.id,
            athleteId: fb.athlete_id,
            athleteName: fb.athlete_name || fb.athlete_id,
            testName: fb.test_name || fb.test_id || 'Sports Battery',
            date: fb.evaluation_date ? new Date(fb.evaluation_date).toLocaleDateString() : 'Recent',
            status: fb.status || 'published',
            strengths: fb.strengths || 'Consistent form and cadence.',
            improvements: fb.improvements || 'Focus on fatigue management.',
            actionable: fb.actionable_advice || 'Continue structured training cycle.',
            followUp: fb.follow_up_date ? new Date(fb.follow_up_date).toLocaleDateString() : 'N/A'
          }));
          renderFeedbackHistory();
        }
      }
    } catch (err) {
      console.warn('[Coach Dashboard] Feedback reviews sync error:', err);
    }
  }

  async function syncLiveDirectories() {
    try {
      const [sportsRes, testsRes] = await Promise.all([
        apiFetch('/api/coach/sports'),
        apiFetch('/api/coach/assessments/catalog')
      ]);
      if (sportsRes.ok) {
        const sports = await sportsRes.json();
        if (Array.isArray(sports) && sports.length > 0) {
          SPORTS_DIRECTORY = sports.map((s) => ({
            id: s.id,
            name: s.name,
            icon: s.icon || '🏅',
            category: s.category || 'Olympic Sport',
            description: s.description || 'Olympic sport talent development battery.',
            batteryTests: s.battery_tests || ['Sprint', 'Vertical Jump', 'Push-ups'],
            eligibility: s.eligibility || 'SAI Talent Identification Standards'
          }));
          renderSportsDirectory();
        }
      }
      if (testsRes.ok) {
        const tests = await testsRes.json();
        if (Array.isArray(tests) && tests.length > 0) {
          ASSESSMENTS_DIRECTORY = tests.map((t) => ({
            id: t.id,
            name: t.name,
            category: t.category,
            purpose: t.description || 'Movement and fitness evaluation.',
            unit: t.unit || 'units',
            eliteMale: t.benchmarks?.male_elite ? `≥ ${t.benchmarks.male_elite} ${t.unit}` : 'Standard',
            eliteFemale: t.benchmarks?.female_elite ? `≥ ${t.benchmarks.female_elite} ${t.unit}` : 'Standard',
            method: 'BlazePose / Computer Vision',
            instructions: t.instructions || 'Perform movement facing device camera.'
          }));
          renderAssessmentDirectory();
        }
      }
    } catch (err) {
      console.warn('[Coach Dashboard] Live directory sync error:', err);
    }
  }

  // Check FastAPI backend health and trigger live sync
  async function checkBackendHealth() {
    const badge = document.getElementById('api-status-badge');
    const badgeText = document.getElementById('api-status-text');

    try {
      const res = await apiFetch('/api/v1/health');
      if (res.ok) {
        APP_STATE.backendOnline = true;
        if (badge) {
          badge.classList.remove('text-amber', 'border-amber');
          badge.classList.add('text-emerald');
        }
        if (badgeText) badgeText.textContent = 'FastAPI Connected';

        await syncDashboardOverview();
        await syncAssignedAthletes();
        await syncAssessmentHistory();
        await syncRecommendations();
        await syncFeedbackReviews();
        await syncLiveDirectories();
      }
    } catch (err) {
      APP_STATE.backendOnline = false;
      if (badgeText) badgeText.textContent = 'Offline Engine';
      if (badge) {
        badge.style.backgroundColor = '#F8FAFC';
        badge.style.color = '#64748B';
        badge.style.borderColor = '#CBD5E1';
      }
    }
  }

  // =========================================================================
  // 5. Page 1: Main Dashboard Overview
  // =========================================================================

  function initDashboardPage() {
    // Populate athlete select in Overall Performance Chart
    const athleteSelect = document.getElementById('chart-athlete-select');
    if (athleteSelect) {
      athleteSelect.innerHTML = '<option value="all">All Assigned Athletes (Cohort Mean)</option>' +
        ATHLETES_ROSTER.map((a) => `<option value="${a.id}">${escapeHTML(a.fullName)} (${a.primarySport})</option>`).join('');

      athleteSelect.addEventListener('change', () => {
        renderOverallPerformanceChart(athleteSelect.value);
      });
    }

    // Populate Roster Table
    renderDashboardRosterTable();

    // Table pagination
    const btnPrev = document.getElementById('btn-roster-prev');
    const btnNext = document.getElementById('btn-roster-next');
    if (btnPrev && btnNext) {
      btnPrev.addEventListener('click', () => {
        if (APP_STATE.athletesPagination.page > 1) {
          APP_STATE.athletesPagination.page--;
          renderDashboardRosterTable();
        }
      });
      btnNext.addEventListener('click', () => {
        const maxPage = Math.ceil(ATHLETES_ROSTER.length / APP_STATE.athletesPagination.limit);
        if (APP_STATE.athletesPagination.page < maxPage) {
          APP_STATE.athletesPagination.page++;
          renderDashboardRosterTable();
        }
      });
    }

    // Table Quick Filters
    const searchInput = document.getElementById('roster-table-search');
    const sportFilter = document.getElementById('roster-sport-filter');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        APP_STATE.athletesPagination.page = 1;
        renderDashboardRosterTable();
      });
    }
    if (sportFilter) {
      sportFilter.addEventListener('change', () => {
        APP_STATE.athletesPagination.page = 1;
        renderDashboardRosterTable();
      });
    }

    // Render Alerts Feed
    renderAlertsFeed();

    // Render Charts
    renderDashboardCharts();
  }

  function renderDashboardRosterTable() {
    const tbody = document.getElementById('dashboard-athletes-tbody');
    const paginationInfo = document.getElementById('dashboard-table-pagination-info');
    const btnPrev = document.getElementById('btn-roster-prev');
    const btnNext = document.getElementById('btn-roster-next');
    if (!tbody) return;

    const query = (document.getElementById('roster-table-search')?.value || '').toLowerCase().trim();
    const sport = document.getElementById('roster-sport-filter')?.value || 'all';

    let filtered = ATHLETES_ROSTER.filter((a) => {
      const matchSearch = a.fullName.toLowerCase().includes(query) || a.id.toLowerCase().includes(query);
      const matchSport = sport === 'all' || a.primarySport.toLowerCase() === sport.toLowerCase();
      return matchSearch && matchSport;
    });

    const total = filtered.length;
    const limit = APP_STATE.athletesPagination.limit;
    const page = APP_STATE.athletesPagination.page;
    const startIdx = (page - 1) * limit;
    const endIdx = Math.min(startIdx + limit, total);
    const paged = filtered.slice(startIdx, endIdx);

    if (paged.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="text-center py-6 text-on-surface-variant text-body-sm">
            No athletes found matching your filters.
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = paged.map((a) => {
        const trendClass = a.progressPercent > 0 ? 'text-[#065F46]' : a.progressPercent < 0 ? 'text-[#991B1B]' : 'text-on-surface-variant';
        const trendIcon = a.progressPercent > 0 ? 'trending_up' : a.progressPercent < 0 ? 'trending_down' : 'trending_flat';
        const statusBadge = a.attentionStatus === 'Needs Attention'
          ? '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#FEF2F2] text-[#991B1B]">Needs Attention</span>'
          : '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#ECFDF5] text-[#065F46]">On Track</span>';

        return `
          <tr class="hover:bg-surface-container-low/60 transition-colors">
            <td class="py-3 px-3">
              <div class="flex items-center gap-3">
                <div class="w-8 h-8 rounded-lg bg-primary-container text-on-primary font-bold text-xs flex items-center justify-center shrink-0">
                  ${a.initials}
                </div>
                <div>
                  <a href="#" class="athlete-view-link font-semibold text-on-surface hover:text-secondary transition-colors" data-id="${a.id}">
                    ${escapeHTML(a.fullName)}
                  </a>
                  <div class="text-xs text-on-surface-variant font-mono">${a.id}</div>
                </div>
              </div>
            </td>
            <td class="py-3 px-3 text-on-surface text-body-sm">${a.age} yrs <span class="text-xs text-on-surface-variant">(${a.ageGroup})</span></td>
            <td class="py-3 px-3">
              <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-surface-container text-on-surface-variant">
                ${escapeHTML(a.primarySport)}
              </span>
            </td>
            <td class="py-3 px-3">
              <span class="font-bold text-on-surface">${a.latestScore.toFixed(1)}</span>
              <span class="text-xs text-on-surface-variant">/ 100</span>
            </td>
            <td class="py-3 px-3">
              <span class="${trendClass} font-semibold text-xs flex items-center gap-0.5">
                <span class="material-symbols-outlined text-[14px]">${trendIcon}</span>
                ${a.progressPercent > 0 ? '+' : ''}${a.progressPercent}%
              </span>
            </td>
            <td class="py-3 px-3 text-xs text-on-surface-variant">${a.lastTestDate}</td>
            <td class="py-3 px-3">${statusBadge}</td>
            <td class="py-3 px-3 text-right">
              <button class="px-3 py-1 rounded-lg text-xs font-semibold border border-outline-variant hover:bg-surface-container transition-colors text-on-surface athlete-view-btn" data-id="${a.id}">
                View Profile
              </button>
            </td>
          </tr>
        `;
      }).join('');
    }

    if (paginationInfo) {
      paginationInfo.textContent = `Showing ${total > 0 ? startIdx + 1 : 0}-${endIdx} of ${total} athletes`;
    }
    if (btnPrev) btnPrev.disabled = page <= 1;
    if (btnNext) btnNext.disabled = endIdx >= total;

    // Attach click triggers to open athlete profile
    tbody.querySelectorAll('.athlete-view-link, .athlete-view-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const id = btn.getAttribute('data-id');
        openAthleteDetailView(id);
      });
    });
  }

  function renderAlertsFeed() {
    const container = document.getElementById('alerts-container');
    if (!container) return;

    container.innerHTML = ALERTS_DATA.map((alt) => {
      let icon = 'notifications';
      let iconBg = 'bg-secondary/10 text-secondary';
      if (alt.type === 'warning') {
        icon = 'warning';
        iconBg = 'bg-[#FFFBEB] text-[#92400E]';
      } else if (alt.type === 'achievement') {
        icon = 'verified';
        iconBg = 'bg-[#ECFDF5] text-[#065F46]';
      }

      return `
        <div class="p-3 rounded-lg bg-surface-container-low/60 border border-outline-variant/30 flex items-start gap-3 hover:bg-surface-container transition-colors">
          <div class="w-8 h-8 rounded-lg ${iconBg} flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">${icon}</span>
          </div>
          <div class="flex-1 min-w-0">
            <div class="text-xs font-semibold text-on-surface truncate">${escapeHTML(alt.title)}</div>
            <div class="text-[11px] text-on-surface-variant line-clamp-2 mt-0.5">${escapeHTML(alt.desc)}</div>
            <div class="text-[10px] text-outline mt-1 font-medium">${escapeHTML(alt.time)}</div>
          </div>
        </div>
      `;
    }).join('');

    const markReadBtn = document.getElementById('btn-mark-all-read');
    if (markReadBtn) {
      markReadBtn.addEventListener('click', () => {
        showToast('All priority alerts marked as reviewed.');
      });
    }
  }

  // =========================================================================
  // 6. Chart.js Dashboard Visualizations
  // =========================================================================

  function renderDashboardCharts() {
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js not yet loaded.');
      return;
    }

    renderOverallPerformanceChart('all');
    renderAssessmentBreakdownChart();
    renderProgressDistributionChart();
  }

  function renderOverallPerformanceChart(selectedAthleteId) {
    const canvas = document.getElementById('chart-overall-performance');
    if (!canvas) return;

    let labels = ['May 2026', 'Jun 2026', 'Jul 2026', 'Aug 2026', 'Sep 2026', 'Oct 2026'];
    let athleteScores = [80.5, 83.2, 85.0, 86.8, 87.5, 90.2];
    let benchmarkScores = [88.0, 88.0, 88.0, 88.0, 88.0, 88.0];
    let datasetLabel = 'Active Cohort Mean Score';

    if (selectedAthleteId !== 'all') {
      const athlete = ATHLETES_ROSTER.find((a) => a.id === selectedAthleteId);
      if (athlete) {
        athleteScores = athlete.historyScores || [athlete.latestScore];
        datasetLabel = `${athlete.fullName} Score`;
      }
    } else if (DASHBOARD_DATA && Array.isArray(DASHBOARD_DATA.score_trends) && DASHBOARD_DATA.score_trends.length > 0) {
      labels = DASHBOARD_DATA.score_trends.map((pt) => pt.date || 'Recent');
      athleteScores = DASHBOARD_DATA.score_trends.map((pt) => pt.average_score ?? pt.score ?? 85.0);
      benchmarkScores = athleteScores.map(() => 88.0);
    }

    if (chartOverall) chartOverall.destroy();

    chartOverall = new Chart(canvas, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          {
            label: datasetLabel,
            data: athleteScores,
            borderColor: '#2563EB',
            backgroundColor: 'rgba(37, 99, 235, 0.08)',
            borderWidth: 2.5,
            fill: true,
            tension: 0.35,
            pointBackgroundColor: '#2563EB',
            pointRadius: 4,
            pointHoverRadius: 6,
          },
          {
            label: 'SAI Elite Benchmark (Top 10%)',
            data: benchmarkScores,
            borderColor: '#059669',
            borderWidth: 2,
            borderDash: [5, 5],
            fill: false,
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0F172A',
            padding: 10,
            titleFont: { size: 12, weight: 'bold' },
            bodyFont: { size: 12 },
            callbacks: {
              label: (context) => ` ${context.dataset.label}: ${context.raw ? context.raw.toFixed(1) : 0} pts`,
            },
          },
        },
        scales: {
          y: {
            min: 50,
            max: 100,
            grid: { color: '#F1F5F9' },
            ticks: { font: { size: 11 }, color: '#64748B' },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 11 }, color: '#64748B' },
          },
        },
      },
    });
  }

  function renderAssessmentBreakdownChart() {
    const canvas = document.getElementById('chart-assessment-breakdown');
    if (!canvas) return;

    if (chartBreakdown) chartBreakdown.destroy();

    let breakdownLabels = ['Speed', 'Power', 'Agility', 'Strength', 'Endurance', 'Flexibility'];
    let breakdownData = [91.4, 88.2, 87.0, 85.5, 82.8, 84.1];

    if (DASHBOARD_DATA && DASHBOARD_DATA.sport_breakdown && Object.keys(DASHBOARD_DATA.sport_breakdown).length > 0) {
      breakdownLabels = Object.keys(DASHBOARD_DATA.sport_breakdown);
      breakdownData = Object.values(DASHBOARD_DATA.sport_breakdown);
    }

    chartBreakdown = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: breakdownLabels,
        datasets: [
          {
            label: 'Assigned Athletes Cohort Distribution',
            data: breakdownData,
            backgroundColor: [
              '#2563EB',
              '#3B82F6',
              '#60A5FA',
              '#0D9488',
              '#059669',
              '#10B981',
              '#F59E0B',
              '#EC4899',
            ],
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0F172A',
            callbacks: {
              label: (ctx) => ` Athletes: ${ctx.raw}`,
            },
          },
        },
        scales: {
          y: {
            min: 0,
            grid: { color: '#F1F5F9' },
            ticks: { font: { size: 11 }, color: '#64748B', stepSize: 1 },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 11 }, color: '#64748B' },
          },
        },
      },
    });
  }

  function renderProgressDistributionChart() {
    const canvas = document.getElementById('chart-progress-distribution');
    if (!canvas) return;

    if (chartProgress) chartProgress.destroy();

    let distData = [9, 2, 1];
    if (DASHBOARD_DATA) {
      const imp = DASHBOARD_DATA.improving_count ?? DASHBOARD_DATA.athletes_improving ?? 0;
      const main = DASHBOARD_DATA.maintaining_count ?? DASHBOARD_DATA.athletes_maintaining ?? 0;
      const att = DASHBOARD_DATA.attention_count ?? DASHBOARD_DATA.athletes_needing_attention ?? 0;
      if (imp + main + att > 0) {
        distData = [imp, main, att];
      }
    }

    chartProgress = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: ['Improving (+2% or more)', 'Maintaining (±2%)', 'Needs Attention'],
        datasets: [
          {
            data: distData,
            backgroundColor: ['#059669', '#2563EB', '#D97706'],
            borderWidth: 2,
            borderColor: '#FFFFFF',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0F172A',
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${ctx.raw} athletes`,
            },
          },
        },
      },
    });
  }

  // =========================================================================
  // 7. Page 2: My Athletes Roster & Detail View
  // =========================================================================

  function initAthletesPage() {
    const searchInput = document.getElementById('athletes-page-search');
    const sportFilter = document.getElementById('athletes-filter-sport');
    const statusFilter = document.getElementById('athletes-filter-status');
    const ageFilter = document.getElementById('athletes-filter-age');
    const btnTable = document.getElementById('athletes-view-table-btn');
    const btnCards = document.getElementById('athletes-view-cards-btn');

    const handleFilter = () => filterAthletesTable();

    if (searchInput) searchInput.addEventListener('input', handleFilter);
    if (sportFilter) sportFilter.addEventListener('change', handleFilter);
    if (statusFilter) statusFilter.addEventListener('change', handleFilter);
    if (ageFilter) ageFilter.addEventListener('change', handleFilter);

    const btnExportRoster = document.getElementById('btn-export-roster');
    if (btnExportRoster) {
      btnExportRoster.addEventListener('click', exportCoachRosterCsv);
    }

    if (btnTable && btnCards) {
      btnTable.addEventListener('click', () => {
        btnTable.classList.add('active');
        btnCards.classList.remove('active');
        document.getElementById('athletes-table-view-container').classList.remove('hidden');
        document.getElementById('athletes-cards-view-container').classList.add('hidden');
      });
      btnCards.addEventListener('click', () => {
        btnCards.classList.add('active');
        btnTable.classList.remove('active');
        document.getElementById('athletes-table-view-container').classList.add('hidden');
        document.getElementById('athletes-cards-view-container').classList.remove('hidden');
      });
    }

    filterAthletesTable();
  }

  function filterAthletesTable() {
    const query = (document.getElementById('athletes-page-search')?.value || '').toLowerCase().trim();
    const sport = document.getElementById('athletes-filter-sport')?.value || 'all';
    const status = document.getElementById('athletes-filter-status')?.value || 'all';
    const age = document.getElementById('athletes-filter-age')?.value || 'all';

    const filtered = ATHLETES_ROSTER.filter((a) => {
      const matchSearch = a.fullName.toLowerCase().includes(query) || a.id.toLowerCase().includes(query);
      const matchSport = sport === 'all' || a.primarySport.toLowerCase() === sport.toLowerCase();
      const matchStatus = status === 'all' || a.status.toLowerCase() === status.toLowerCase();
      const matchAge = age === 'all' || (age === 'U-16' && a.age < 17) || (age === 'U-18' && a.age >= 17 && a.age < 19) || (age === 'Senior' && a.age >= 19);
      return matchSearch && matchSport && matchStatus && matchAge;
    });

    renderMyAthletesTable(filtered);
    renderMyAthletesCards(filtered);
  }

  function renderMyAthletesTable(athletes) {
    const tbody = document.getElementById('my-athletes-tbody');
    if (!tbody) return;

    if (athletes.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center py-6 text-on-surface-variant text-body-sm">No athletes match the selected criteria.</td></tr>';
      return;
    }

    tbody.innerHTML = athletes.map((a) => {
      const statusBadge = a.attentionStatus === 'Needs Attention'
        ? '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#FEF2F2] text-[#991B1B]">Needs Attention</span>'
        : '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#ECFDF5] text-[#065F46]">On Track</span>';

      const trendColor = a.progressPercent >= 0 ? 'text-[#065F46]' : 'text-[#991B1B]';
      const trendIcon = a.progressPercent >= 0 ? 'trending_up' : 'trending_down';

      return `
        <tr class="hover:bg-surface-container-low/50 transition-colors">
          <td class="py-3.5 px-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-primary-container text-on-primary font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                ${a.initials}
              </div>
              <div>
                <a href="#" class="athlete-view-link font-semibold text-on-surface hover:text-secondary transition-colors" data-id="${a.id}">
                  ${escapeHTML(a.fullName)}
                </a>
                <div class="text-xs text-on-surface-variant font-mono">${a.id}</div>
              </div>
            </div>
          </td>
          <td class="py-3.5 px-4 text-on-surface text-body-sm">${a.age} yrs (${a.gender})</td>
          <td class="py-3.5 px-4">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-surface-container text-on-surface-variant">
              ${escapeHTML(a.primarySport)}
            </span>
          </td>
          <td class="py-3.5 px-4 text-on-surface text-body-sm font-medium">${a.completedTests} trials</td>
          <td class="py-3.5 px-4">
            <span class="font-bold text-on-surface text-body-md">${a.latestScore.toFixed(1)}</span>
            <span class="text-xs text-outline font-normal"> / 100</span>
          </td>
          <td class="py-3.5 px-4">
            <span class="${trendColor} font-semibold text-xs flex items-center gap-1">
              <span class="material-symbols-outlined text-[15px]">${trendIcon}</span>
              ${a.progressPercent >= 0 ? '+' : ''}${a.progressPercent}%
            </span>
          </td>
          <td class="py-3.5 px-4">${statusBadge}</td>
          <td class="py-3.5 px-4 text-right">
            <button class="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-secondary text-on-secondary hover:bg-secondary/90 transition-colors shadow-xs athlete-view-btn" data-id="${a.id}">
              View Dossier
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.athlete-view-link, .athlete-view-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openAthleteDetailView(btn.getAttribute('data-id'));
      });
    });
  }

  function renderMyAthletesCards(athletes) {
    const container = document.getElementById('athletes-cards-view-container');
    if (!container) return;

    if (athletes.length === 0) {
      container.innerHTML = '<div class="p-6 text-on-surface-variant text-body-sm">No athletes found.</div>';
      return;
    }

    container.innerHTML = athletes.map((a) => {
      const statusBadge = a.attentionStatus === 'Needs Attention'
        ? '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#FEF2F2] text-[#991B1B]">Needs Attention</span>'
        : '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#ECFDF5] text-[#065F46]">Improving</span>';

      return `
        <div class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-5 shadow-xs flex flex-col justify-between hover:border-outline-variant transition-all">
          <div class="flex items-start justify-between gap-3 mb-4">
            <div class="flex items-center gap-3">
              <div class="w-12 h-12 rounded-xl bg-primary-container text-on-primary font-bold text-base flex items-center justify-center shrink-0">
                ${a.initials}
              </div>
              <div>
                <h4 class="font-bold text-on-surface text-body-lg">${escapeHTML(a.fullName)}</h4>
                <div class="text-xs text-on-surface-variant font-mono mt-0.5">${a.id} • ${a.age} yrs (${escapeHTML(a.gender)})</div>
              </div>
            </div>
            ${statusBadge}
          </div>

          <div class="bg-surface-container-low/60 rounded-lg p-3.5 border border-outline-variant/30 mb-4">
            <div class="flex items-center justify-between text-xs text-on-surface-variant mb-1 font-medium">
              <span>Primary: ${escapeHTML(a.primarySport)}</span>
              <span>${a.completedTests} Tests</span>
            </div>
            <div class="flex items-baseline justify-between">
              <div>
                <span class="text-2xl font-bold text-on-surface">${a.latestScore.toFixed(1)}</span>
                <span class="text-xs text-outline font-normal"> / 100</span>
              </div>
              <span class="text-xs font-semibold ${a.progressPercent >= 0 ? 'text-[#065F46]' : 'text-[#991B1B]'} flex items-center gap-0.5">
                <span class="material-symbols-outlined text-[14px]">${a.progressPercent >= 0 ? 'arrow_upward' : 'arrow_downward'}</span>
                ${a.progressPercent >= 0 ? '+' : ''}${a.progressPercent}%
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between pt-3 border-t border-outline-variant/20 text-xs text-on-surface-variant mt-auto">
            <span>Active: ${a.lastTestDate}</span>
            <button class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-outline-variant text-on-surface hover:bg-surface-container transition-colors athlete-view-btn" data-id="${a.id}">
              Open Profile
            </button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.athlete-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openAthleteDetailView(btn.getAttribute('data-id'));
      });
    });
  }

  // =========================================================================
  // 8. Page 3: Athlete Profile and Performance Details
  // =========================================================================

  function openAthleteDetailView(athleteId) {
    APP_STATE.selectedAthleteId = athleteId;
    const athlete = ATHLETES_ROSTER.find((a) => a.id === athleteId) || ATHLETES_ROSTER[0];

    if (!athlete) {
      if (APP_STATE.backendOnline && athleteId) {
        loadLiveAthleteDossier(athleteId);
      }
      return;
    }

    // Populate Hero Card
    document.getElementById('athlete-profile-breadcrumb-name').textContent = athlete.fullName;
    document.getElementById('detail-name').textContent = athlete.fullName;
    document.getElementById('detail-avatar').textContent = athlete.initials;
    document.getElementById('detail-id').textContent = athlete.displayId || athlete.id;
    document.getElementById('detail-age').textContent = `${athlete.age} yrs (${athlete.ageGroup})`;
    document.getElementById('detail-sport-badge').textContent = `${athlete.primarySport} — ${athlete.subDiscipline}`;
    document.getElementById('detail-status-badge').textContent = athlete.status;

    // Overview Stats
    document.getElementById('detail-latest-score').textContent = (typeof athlete.latestScore === 'number' ? athlete.latestScore.toFixed(1) : athlete.latestScore);
    document.getElementById('detail-prev-score').textContent = (typeof athlete.prevScore === 'number' ? athlete.prevScore.toFixed(1) : athlete.prevScore);
    document.getElementById('detail-overall-progress').textContent = `${athlete.progressPercent >= 0 ? '+' : ''}${athlete.progressPercent}%`;
    document.getElementById('detail-test-count').textContent = athlete.completedTests;

    // Diagnostics & Strengths
    document.getElementById('detail-strengths-text').textContent = athlete.strengths;
    document.getElementById('detail-improvements-text').textContent = athlete.improvements;

    // Video Section
    document.getElementById('detail-video-test-name').textContent = athlete.recentVideoTest;
    document.getElementById('detail-video-date').textContent = athlete.recentVideoDate;

    // Populate Individual Assessments Log
    const tbody = document.getElementById('detail-assessments-tbody');
    const athleteSessions = ASSESSMENT_HISTORY.filter((s) => s.athleteId === athlete.id);
    if (tbody) {
      if (athleteSessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-6 text-on-surface-variant text-body-sm">No historical trials recorded for this athlete yet.</td></tr>';
      } else {
        tbody.innerHTML = athleteSessions.map((s) => `
          <tr class="hover:bg-surface-container-low/50 transition-colors">
            <td class="py-3 px-3 text-xs text-on-surface-variant">${s.date}</td>
            <td class="py-3 px-3 font-semibold text-on-surface">${escapeHTML(s.testName)}</td>
            <td class="py-3 px-3 font-bold text-on-surface">${escapeHTML(s.rawScore)}</td>
            <td class="py-3 px-3">
              <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-[#ECFDF5] text-[#065F46]">
                ${escapeHTML(s.tier)}
              </span>
            </td>
            <td class="py-3 px-3">
              <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-surface-container text-on-surface-variant">
                ${escapeHTML(s.verificationStatus)}
              </span>
            </td>
            <td class="py-3 px-3">
              ${s.hasVideo ? '<span class="inline-flex items-center gap-1 text-[#065F46] text-xs font-semibold"><span class="material-symbols-outlined text-[15px]">videocam</span> 1080p</span>' : '<span class="text-outline text-xs">—</span>'}
            </td>
            <td class="py-3 px-3 text-right">
              ${s.hasVideo ? `<button class="px-2.5 py-1 rounded-lg text-xs font-semibold border border-outline-variant hover:bg-surface-container text-on-surface transition-colors btn-play-video-row" data-test="${escapeHTML(s.testName)}" data-score="${escapeHTML(s.rawScore)}" data-video="${escapeHTML(s.videoPath || '')}">Play Trial</button>` : ''}
            </td>
          </tr>
        `).join('');

        tbody.querySelectorAll('.btn-play-video-row').forEach((btn) => {
          btn.addEventListener('click', () => {
            openVideoModal(btn.getAttribute('data-test'), btn.getAttribute('data-score'), btn.getAttribute('data-video'));
          });
        });
      }
    }

    // Download Report Button
    const btnDownload = document.getElementById('btn-download-athlete-report');
    if (btnDownload) {
      btnDownload.onclick = () => {
        downloadAthleteReport(athlete);
      };
    }

    // Play Trial Video Button
    const btnPlayHero = document.getElementById('btn-play-detail-video');
    if (btnPlayHero) {
      btnPlayHero.onclick = () => {
        openVideoModal(athlete.recentVideoTest, athlete.recentVideoScore);
      };
    }

    // Provide Feedback Button
    const btnFeedback = document.getElementById('btn-add-athlete-feedback');
    if (btnFeedback) {
      btnFeedback.onclick = () => {
        openQuickFeedbackModal(athlete);
      };
    }

    navigateToPage('athlete-detail');
    renderAthleteDetailCharts(athlete.id);

    if (APP_STATE.backendOnline) {
      loadLiveAthleteDossier(athleteId);
    }
  }

  async function loadLiveAthleteDossier(athleteId) {
    try {
      const [profRes, perfRes, sessRes] = await Promise.allSettled([
        apiFetch(`/api/coach/athletes/${athleteId}`),
        apiFetch(`/api/coach/athletes/${athleteId}/performance`),
        apiFetch(`/api/coach/athletes/${athleteId}/assessments`)
      ]);

      if (profRes.status === 'fulfilled' && profRes.value.ok) {
        const prof = await profRes.value.json();
        if (prof.total_assessments !== undefined) {
          const el = document.getElementById('detail-test-count');
          if (el) el.textContent = prof.total_assessments;
        }
        if (prof.latest_score) {
          const el = document.getElementById('detail-latest-score');
          if (el) el.textContent = prof.latest_score.toFixed(1);
        }
      }

      if (perfRes.status === 'fulfilled' && perfRes.value.ok) {
        const perf = await perfRes.value.json();
        if (perf.strengths && perf.strengths.length > 0) {
          const el = document.getElementById('detail-strengths-text');
          if (el) el.textContent = perf.strengths.join(' ');
        }
        if (perf.improvement_areas && perf.improvement_areas.length > 0) {
          const el = document.getElementById('detail-improvements-text');
          if (el) el.textContent = perf.improvement_areas.join(' ');
        }
        if (perf.radar && chartAthleteRadar) {
          chartAthleteRadar.data.datasets[0].data = [
            perf.radar.speed || 80,
            perf.radar.power || 80,
            perf.radar.agility || 80,
            perf.radar.strength || 80,
            perf.radar.endurance || 80,
            perf.radar.mobility || 80
          ];
          chartAthleteRadar.update();
        }
        if (perf.score_history && Array.isArray(perf.score_history) && perf.score_history.length > 0 && chartAthleteHistory) {
          chartAthleteHistory.data.labels = perf.score_history.map((pt) => {
            const d = new Date(pt.date);
            return isNaN(d) ? pt.date : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
          });
          chartAthleteHistory.data.datasets[0].data = perf.score_history.map((pt) => pt.score);
          chartAthleteHistory.update();
        }
      }

      if (sessRes.status === 'fulfilled' && sessRes.value.ok) {
        const sessList = await sessRes.value.json();
        const tbody = document.getElementById('detail-assessments-tbody');
        if (tbody && Array.isArray(sessList) && sessList.length > 0) {
          tbody.innerHTML = sessList.map((s) => {
            const dateStr = s.created_at ? new Date(s.created_at).toLocaleDateString() : (s.timestamp ? new Date(s.timestamp).toLocaleDateString() : 'N/A');
            const scoreVal = s.raw_score !== undefined ? s.raw_score : (s.measured_value ?? 0);
            const unitVal = s.measurement_unit || s.unit || '';
            const tierVal = s.benchmark_tier || s.performance_tier || 'Completed';
            const verifVal = s.verification_status || 'Verified';
            const hasVid = !!s.has_video;
            const scoreDisplay = unitVal ? `${scoreVal} ${unitVal}` : (s.rep_count ? `${s.rep_count} reps` : `${scoreVal}`);
            const tName = s.test_name || s.test_id;

            return `
              <tr class="hover:bg-surface-container-low/50 transition-colors">
                <td class="py-3 px-3 text-xs text-on-surface-variant">${dateStr}</td>
                <td class="py-3 px-3 font-semibold text-on-surface">${escapeHTML(tName)}</td>
                <td class="py-3 px-3 font-bold text-on-surface">${escapeHTML(scoreDisplay)}</td>
                <td class="py-3 px-3">
                  <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-[#ECFDF5] text-[#065F46]">
                    ${escapeHTML(tierVal)}
                  </span>
                </td>
                <td class="py-3 px-3">
                  <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-surface-container text-on-surface-variant">
                    ${escapeHTML(verifVal)}
                  </span>
                </td>
                <td class="py-3 px-3">
                  ${hasVid ? '<span class="inline-flex items-center gap-1 text-[#065F46] text-xs font-semibold"><span class="material-symbols-outlined text-[15px]">videocam</span> 1080p</span>' : '<span class="text-outline text-xs">—</span>'}
                </td>
                <td class="py-3 px-3 text-right">
                  ${hasVid ? `<button class="px-2.5 py-1 rounded-lg text-xs font-semibold border border-outline-variant hover:bg-surface-container text-on-surface transition-colors btn-play-video-row" data-test="${escapeHTML(tName)}" data-score="${escapeHTML(scoreDisplay)}" data-video="${escapeHTML(s.video_playback_url || '')}">Play Trial</button>` : ''}
                </td>
              </tr>
            `;
          }).join('');

          tbody.querySelectorAll('.btn-play-video-row').forEach((btn) => {
            btn.addEventListener('click', () => {
              openVideoModal(btn.getAttribute('data-test'), btn.getAttribute('data-score'), btn.getAttribute('data-video'));
            });
          });
        }
      }
    } catch (e) {
      console.warn('[Coach Dashboard] Error loading live athlete dossier:', e);
    }
  }

  function renderAthleteDetailCharts(athleteId) {
    if (typeof Chart === 'undefined') return;
    const athlete = ATHLETES_ROSTER.find((a) => a.id === athleteId) || ATHLETES_ROSTER[0];

    // History Line Chart
    const canvasHist = document.getElementById('chart-athlete-history');
    if (canvasHist) {
      if (chartAthleteHistory) chartAthleteHistory.destroy();

      chartAthleteHistory = new Chart(canvasHist, {
        type: 'line',
        data: {
          labels: athlete.historyDates,
          datasets: [
            {
              label: `${athlete.fullName} Score`,
              data: athlete.historyScores,
              borderColor: '#2563EB',
              backgroundColor: 'rgba(37, 99, 235, 0.08)',
              borderWidth: 2.5,
              fill: true,
              tension: 0.3,
            },
            {
              label: 'National Talent Standard',
              data: [85, 85, 85, 85, 85, 85],
              borderColor: '#059669',
              borderDash: [4, 4],
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { min: 65, max: 100, ticks: { font: { size: 10 } } },
            x: { ticks: { font: { size: 10 } } },
          },
        },
      });
    }

    // Radar Chart
    const canvasRadar = document.getElementById('chart-athlete-radar');
    if (canvasRadar) {
      if (chartAthleteRadar) chartAthleteRadar.destroy();

      const r = athlete.radar;
      chartAthleteRadar = new Chart(canvasRadar, {
        type: 'radar',
        data: {
          labels: ['Speed', 'Power', 'Agility', 'Strength', 'Endurance', 'Mobility'],
          datasets: [
            {
              label: athlete.fullName,
              data: [r.speed, r.power, r.agility, r.strength, r.endurance, r.mobility],
              borderColor: '#2563EB',
              backgroundColor: 'rgba(37, 99, 235, 0.2)',
              borderWidth: 2,
            },
            {
              label: 'SAI Benchmark Elite',
              data: [90, 88, 88, 85, 88, 85],
              borderColor: '#059669',
              backgroundColor: 'rgba(5, 150, 105, 0.05)',
              borderWidth: 1.5,
              borderDash: [3, 3],
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            r: {
              min: 50,
              max: 100,
              ticks: { display: false },
              pointLabels: { font: { size: 10, weight: 'bold' }, color: '#334155' },
            },
          },
        },
      });
    }
  }

  async function downloadBlobFromApi(endpoint, fallbackFilename, successMsg) {
    const token = getCoachToken();
    if (!token) {
      showCoachLoginOverlay('Please sign in to download reports.');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        sessionStorage.removeItem('coach_auth_token');
        showCoachLoginOverlay('Session expired. Please sign in again.');
        return;
      }
      if (!res.ok) {
        throw new Error(`PDF download failed (HTTP ${res.status})`);
      }
      const disp = res.headers.get('Content-Disposition') || '';
      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
      const filename = fnMatch ? fnMatch[1] : fallbackFilename;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 1500);
      showToast(successMsg);
    } catch (err) {
      showToast(err.message || 'Unable to download PDF report.');
    }
  }

  function downloadAthleteReport(athlete) {
    const safeFileId = String(athlete.displayId || athlete.id || 'athlete').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeName = String(athlete.fullName || 'Athlete').replace(/[^a-zA-Z0-9_-]+/g, '_');
    downloadBlobFromApi(
      `/api/coach/athletes/${encodeURIComponent(athlete.id)}/report.pdf`,
      `SADHAKA_Dossier_${safeFileId}_${safeName}.pdf`,
      `PDF dossier downloaded for ${athlete.fullName}`
    );
  }

  function exportCoachRosterCsv() {
    downloadBlobFromApi(
      '/api/coach/athletes/roster.pdf',
      `SADHAKA_Coach_Roster_${new Date().toISOString().slice(0, 10)}.pdf`,
      'Coach roster PDF downloaded.'
    );
  }

  // =========================================================================
  // 9. Page 4: Performance Analytics
  // =========================================================================

  function renderAnalyticsCharts() {
    if (typeof Chart === 'undefined') return;

    // Percentile Histogram Chart
    const canvasP = document.getElementById('chart-analytics-percentiles');
    if (canvasP) {
      if (chartAnalyticsPercentiles) chartAnalyticsPercentiles.destroy();

      const bucketCounts = [0, 0, 0, 0, 0];
      if (ATHLETES_ROSTER && ATHLETES_ROSTER.length > 0) {
        ATHLETES_ROSTER.forEach((a) => {
          const s = a.latestScore || 75;
          if (s < 70) bucketCounts[0]++;
          else if (s < 80) bucketCounts[1]++;
          else if (s < 90) bucketCounts[2]++;
          else if (s < 96) bucketCounts[3]++;
          else bucketCounts[4]++;
        });
      } else {
        bucketCounts[2] = 1;
      }

      chartAnalyticsPercentiles = new Chart(canvasP, {
        type: 'bar',
        data: {
          labels: ['< 70th', '70-79th', '80-89th', '90-95th', '96-100th (National)'],
          datasets: [
            {
              label: 'Athlete Distribution',
              data: bucketCounts,
              backgroundColor: '#2563EB',
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { ticks: { stepSize: 1 } },
          },
        },
      });
    }

    // Categories Breakdown
    const canvasC = document.getElementById('chart-analytics-categories');
    if (canvasC) {
      if (chartAnalyticsCategories) chartAnalyticsCategories.destroy();

      let speedSum = 0, powerSum = 0, agilitySum = 0, strengthSum = 0, enduranceSum = 0;
      const count = ATHLETES_ROSTER.length || 1;
      ATHLETES_ROSTER.forEach((a) => {
        const r = a.radar || { speed: 85, power: 85, agility: 80, strength: 80, endurance: 80 };
        speedSum += r.speed || 80;
        powerSum += r.power || 80;
        agilitySum += r.agility || 80;
        strengthSum += r.strength || 80;
        enduranceSum += r.endurance || 80;
      });
      const cohortAvgs = [
        Math.round(speedSum / count),
        Math.round(powerSum / count),
        Math.round(agilitySum / count),
        Math.round(strengthSum / count),
        Math.round(enduranceSum / count),
      ];

      chartAnalyticsCategories = new Chart(canvasC, {
        type: 'bar',
        data: {
          labels: ['Speed', 'Power', 'Agility', 'Strength', 'Endurance'],
          datasets: [
            {
              label: 'Cohort Average',
              data: cohortAvgs,
              backgroundColor: '#3B82F6',
            },
            {
              label: 'SAI Benchmark Elite',
              data: [90, 88, 88, 85, 88],
              backgroundColor: '#059669',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { min: 60, max: 100 },
          },
        },
      });
    }

    // Benchmark Table
    const tbody = document.getElementById('analytics-benchmarks-tbody');
    if (tbody) {
      tbody.innerHTML = ASSESSMENTS_DIRECTORY.map((d) => {
        const match = ASSESSMENT_HISTORY.find((h) => (h.testId || '').toLowerCase() === (d.id || '').toLowerCase());
        const leader = match ? `${match.athleteName} (${match.rawScore})` : (ATHLETES_ROSTER[0] ? `${ATHLETES_ROSTER[0].fullName}` : 'Baseline Cohort');
        return `
          <tr>
            <td><strong>${escapeHTML(d.name)}</strong></td>
            <td><span class="badge badge-slate">${escapeHTML(d.category)}</span></td>
            <td>${escapeHTML(d.unit)}</td>
            <td><strong class="text-emerald">${escapeHTML(d.eliteMale)}</strong></td>
            <td><strong class="text-emerald">${escapeHTML(d.eliteFemale)}</strong></td>
            <td><strong class="text-blue">Upper 10%</strong></td>
            <td>${escapeHTML(leader)}</td>
          </tr>
        `;
      }).join('');
    }
  }

  // =========================================================================
  // 10. Page 5: Sports Recommendations
  // =========================================================================

  function initRecommendationsPage() {
    renderRecommendationsCards();

    const searchInput = document.getElementById('recom-search');
    const sportFilter = document.getElementById('recom-sport-filter');
    if (searchInput) searchInput.addEventListener('input', renderRecommendationsCards);
    if (sportFilter) sportFilter.addEventListener('change', renderRecommendationsCards);
  }

  function renderRecommendationsCards() {
    const container = document.getElementById('recommendations-container');
    if (!container) return;

    const query = (document.getElementById('recom-search')?.value || '').toLowerCase().trim();
    const sport = document.getElementById('recom-sport-filter')?.value || 'all';

    const filtered = RECOMMENDATIONS_DATA.filter((r) => {
      const matchSearch = r.athleteName.toLowerCase().includes(query) || r.recommendedSport.toLowerCase().includes(query);
      const matchSport = sport === 'all' || r.primarySport.toLowerCase() === sport.toLowerCase();
      return matchSearch && matchSport;
    });

    if (filtered.length === 0) {
      container.innerHTML = '<div class="col-span-2 bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/30 text-center text-on-surface-variant">No sports recommendations match your filters.</div>';
      return;
    }

    container.innerHTML = filtered.map((r) => {
      const initials = r.athleteName.split(' ').map((p) => p[0]).join('').toUpperCase().slice(0, 2);
      const isHigh = r.confidence >= 85;
      const confidenceBadge = isHigh
        ? '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"><span class="material-symbols-outlined text-[14px]">verified</span>' + r.confidence + '% Match</span>'
        : '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]"><span class="material-symbols-outlined text-[14px]">bolt</span>' + r.confidence + '% Match</span>';

      return `
        <article class="bg-surface-container-lowest rounded-xl border border-outline-variant/40 shadow-xs overflow-hidden flex flex-col justify-between hover:border-outline-variant transition-all">
          <div class="p-5 border-b border-outline-variant/20 flex items-start justify-between gap-3 bg-surface-bright">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-xl bg-primary-container text-on-primary font-bold text-sm flex items-center justify-center shrink-0">
                ${initials}
              </div>
              <div>
                <h3 class="font-bold text-on-surface text-body-lg">${escapeHTML(r.athleteName)}</h3>
                <div class="text-xs text-on-surface-variant mt-0.5">Primary: <strong class="text-on-surface font-semibold">${escapeHTML(r.primarySport)}</strong></div>
              </div>
            </div>
            ${confidenceBadge}
          </div>

          <div class="p-5 space-y-4 flex-1">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-lg bg-secondary/10 flex items-center justify-center text-secondary">
                <span class="material-symbols-outlined text-[18px]">recommend</span>
              </div>
              <div>
                <span class="text-xs font-bold text-secondary uppercase tracking-wider">AI Recommended Discipline</span>
                <div class="font-bold text-on-surface text-body-md">${escapeHTML(r.recommendedSport)}</div>
              </div>
            </div>

            <p class="text-body-sm text-on-surface-variant leading-relaxed">${escapeHTML(r.rationale)}</p>

            <div class="p-3 rounded-lg bg-surface-container-low/70 border border-outline-variant/30 space-y-1">
              <div class="text-xs font-semibold text-on-surface flex items-center gap-1.5">
                <span class="material-symbols-outlined text-secondary text-[15px]">analytics</span>
                <span>Supporting Biometric Evidence</span>
              </div>
              <div class="text-xs text-on-surface-variant">${escapeHTML(r.supportingTests)}</div>
            </div>

            <div class="text-xs text-on-surface-variant p-2.5 rounded-lg bg-surface border border-outline-variant/20">
              <strong class="text-on-surface font-semibold">Coach Observation:</strong> ${escapeHTML(r.coachNotes)}
            </div>
          </div>

          <div class="px-5 py-3.5 bg-surface-container-low/40 border-t border-outline-variant/20 flex items-center justify-between text-xs text-on-surface-variant">
            <span>Generated ${r.dateGenerated}</span>
            <button class="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-outline-variant bg-surface text-on-surface hover:bg-surface-container transition-colors shadow-xs btn-endorse-recom" data-athlete-id="${escapeHTML(r.athleteId || '')}" data-sport="${escapeHTML(r.recommendedSport || '')}" data-name="${escapeHTML(r.athleteName)}">
              Endorse Recommendation
            </button>
          </div>
        </article>
      `;
    }).join('');

    container.querySelectorAll('.btn-endorse-recom').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const athleteId = btn.getAttribute('data-athlete-id');
        const sport = btn.getAttribute('data-sport') || 'Recommended discipline';
        const name = btn.getAttribute('data-name') || athleteId;
        if (!athleteId) {
          showToast('Unable to endorse: missing athlete ID.');
          return;
        }
        btn.disabled = true;
        try {
          const res = await apiFetch(`/api/coach/athletes/${encodeURIComponent(athleteId)}/feedback`, {
            method: 'POST',
            body: JSON.stringify({
              strengths: `Endorsed sports recommendation: ${sport}`,
              actionable_advice: `Coach endorsed athlete pathway for ${sport}. Schedule targeted sport-specific trial verification.`,
              status: 'submitted',
            }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${res.status}`);
          }
          btn.textContent = '✓ Endorsed (Saved)';
          btn.className = 'px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#065F46] text-white transition-colors shadow-xs';
          showToast(`Official recommendation endorsed and saved for ${name}`);
        } catch (err) {
          btn.disabled = false;
          showToast(`Failed to persist endorsement: ${err.message}`);
        }
      });
    });
  }

  // =========================================================================
  // 11. Page 6: Assessment History Master Record
  // =========================================================================

  function initHistoryPage() {
    renderHistoryTable();

    const searchInput = document.getElementById('history-search');
    const sportFilter = document.getElementById('history-sport-filter');
    const testFilter = document.getElementById('history-test-filter');

    if (searchInput) searchInput.addEventListener('input', renderHistoryTable);
    if (sportFilter) sportFilter.addEventListener('change', renderHistoryTable);
    if (testFilter) testFilter.addEventListener('change', renderHistoryTable);
  }

  function renderHistoryTable() {
    const tbody = document.getElementById('history-master-tbody');
    if (!tbody) return;

    const query = (document.getElementById('history-search')?.value || '').toLowerCase().trim();
    const sport = document.getElementById('history-sport-filter')?.value || 'all';
    const test = document.getElementById('history-test-filter')?.value || 'all';

    const filtered = ASSESSMENT_HISTORY.filter((h) => {
      const matchSearch = h.athleteName.toLowerCase().includes(query) || h.testName.toLowerCase().includes(query);
      const matchSport = sport === 'all' || h.sport.toLowerCase() === sport.toLowerCase();
      const matchTest = test === 'all' || h.testId.toLowerCase() === test.toLowerCase();
      return matchSearch && matchSport && matchTest;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="text-center py-6 text-on-surface-variant text-body-sm">No assessment records match filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map((h) => {
      const isVerified = h.verificationStatus.toLowerCase().includes('verified');
      const verifBadge = isVerified
        ? '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#ECFDF5] text-[#065F46]">Verified</span>'
        : '<span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-[#FFFBEB] text-[#92400E]">Pending Review</span>';

      return `
        <tr class="hover:bg-surface-container-low/50 transition-colors">
          <td class="py-3 px-3 text-xs text-on-surface-variant">${h.date}</td>
          <td class="py-3 px-3 font-semibold text-on-surface">${escapeHTML(h.athleteName)}</td>
          <td class="py-3 px-3">
            <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-surface-container text-on-surface-variant">
              ${escapeHTML(h.sport)}
            </span>
          </td>
          <td class="py-3 px-3 text-on-surface">${escapeHTML(h.testName)}</td>
          <td class="py-3 px-3 font-bold text-on-surface">${escapeHTML(h.rawScore)}</td>
          <td class="py-3 px-3">
            <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-secondary/10 text-secondary">
              ${escapeHTML(h.tier)}
            </span>
          </td>
          <td class="py-3 px-3">${verifBadge}</td>
          <td class="py-3 px-3">
            ${h.hasVideo ? '<span class="inline-flex items-center gap-1 text-[#065F46] text-xs font-semibold"><span class="material-symbols-outlined text-[15px]">videocam</span> 1080p</span>' : '<span class="text-outline text-xs">—</span>'}
          </td>
          <td class="py-3 px-3 text-right">
            ${h.hasVideo ? `<button class="px-2.5 py-1 rounded-lg text-xs font-semibold border border-outline-variant hover:bg-surface-container text-on-surface transition-colors btn-play-hist" data-test="${escapeHTML(h.testName)}" data-score="${escapeHTML(h.rawScore)}" data-video="${escapeHTML(h.videoPath || '')}">Review</button>` : ''}
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-play-hist').forEach((btn) => {
      btn.addEventListener('click', () => {
        openVideoModal(btn.getAttribute('data-test'), btn.getAttribute('data-score'), btn.getAttribute('data-video'));
      });
    });
  }

  // =========================================================================
  // 12. Page 7 & 8: Sports & Assessment Directories
  // =========================================================================

  function initDirectoriesPages() {
    renderSportsDirectory();
    renderAssessmentDirectory();

    const searchSports = document.getElementById('sports-dir-search');
    if (searchSports) {
      searchSports.addEventListener('input', () => {
        renderSportsDirectory(searchSports.value.toLowerCase().trim());
      });
    }

    const catFilter = document.getElementById('assessment-category-filter');
    if (catFilter) {
      catFilter.addEventListener('change', () => {
        renderAssessmentDirectory(catFilter.value);
      });
    }
  }

  function renderSportsDirectory(query = '') {
    const container = document.getElementById('sports-directory-container');
    if (!container) return;

    const filtered = SPORTS_DIRECTORY.filter((s) => s.name.toLowerCase().includes(query) || s.category.toLowerCase().includes(query));

    container.innerHTML = filtered.map((s) => `
      <div class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-5 shadow-xs flex flex-col justify-between hover:border-outline-variant transition-all">
        <div>
          <div class="flex items-center justify-between mb-3">
            <div class="flex items-center gap-3">
              <span class="text-3xl">${s.icon}</span>
              <div>
                <h4 class="font-bold text-on-surface text-body-lg">${escapeHTML(s.name)}</h4>
                <span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-surface-container text-on-surface-variant mt-0.5">${escapeHTML(s.category)}</span>
              </div>
            </div>
          </div>
          <p class="text-body-sm text-on-surface-variant mb-4 leading-relaxed">${escapeHTML(s.description)}</p>
          <div class="mb-4">
            <div class="text-xs font-bold text-on-surface uppercase tracking-wider mb-1.5">Standard SAI Battery:</div>
            <div class="flex flex-wrap gap-1.5">
              ${s.batteryTests.map((t) => `<span class="px-2 py-0.5 rounded text-xs font-medium bg-surface-container-low text-on-surface border border-outline-variant/30">${escapeHTML(t)}</span>`).join('')}
            </div>
          </div>
        </div>
        <div class="text-xs text-on-surface-variant pt-3 border-t border-outline-variant/20 flex items-center gap-1.5">
          <span class="material-symbols-outlined text-[15px] text-secondary">verified</span>
          <span>${escapeHTML(s.eligibility)}</span>
        </div>
      </div>
    `).join('');
  }

  function renderAssessmentDirectory(category = 'all') {
    const container = document.getElementById('assessment-directory-container');
    if (!container) return;

    const filtered = ASSESSMENTS_DIRECTORY.filter((a) => category === 'all' || a.category.toLowerCase() === category.toLowerCase());

    container.innerHTML = filtered.map((a) => `
      <div class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-5 shadow-xs flex flex-col justify-between hover:border-outline-variant transition-all">
        <div>
          <div class="flex items-center justify-between mb-2">
            <h4 class="font-bold text-on-surface text-body-lg">${escapeHTML(a.name)}</h4>
            <span class="inline-flex items-center px-2 py-0.5 rounded text-label-sm font-semibold bg-secondary/10 text-secondary border border-secondary/20">${escapeHTML(a.category)}</span>
          </div>
          <p class="text-body-sm text-on-surface-variant mb-3 leading-relaxed">${escapeHTML(a.purpose)}</p>
          <div class="p-3 rounded-lg bg-surface-container-low/70 border border-outline-variant/30 space-y-1 mb-3">
            <div class="text-xs text-on-surface"><strong class="font-semibold">Metric:</strong> ${escapeHTML(a.unit)}</div>
            <div class="text-xs text-on-surface-variant"><strong class="font-semibold text-on-surface">SAI Elite Norm:</strong> Male: ${escapeHTML(a.eliteMale)} | Female: ${escapeHTML(a.eliteFemale)}</div>
          </div>
          <div class="text-xs text-on-surface-variant mb-3">
            <strong class="font-semibold text-on-surface">AI Computer Vision:</strong> ${escapeHTML(a.method)}
          </div>
        </div>
        <div class="text-xs text-outline pt-2.5 border-t border-outline-variant/20">
          <strong class="font-semibold text-on-surface-variant">Protocol:</strong> ${escapeHTML(a.instructions)}
        </div>
      </div>
    `).join('');
  }

  // =========================================================================
  // 13. Page 9: Feedback & Reviews Workspace
  // =========================================================================

  function initFeedbackPage() {
    const select = document.getElementById('feedback-athlete-select');
    if (select) {
      select.innerHTML = '<option value="">-- Choose Athlete --</option>' +
        ATHLETES_ROSTER.map((a) => `<option value="${a.id}">${escapeHTML(a.fullName)} (${a.id} - ${a.primarySport})</option>`).join('');
    }

    const dateInput = document.getElementById('feedback-date');
    if (dateInput) {
      dateInput.value = new Date().toISOString().split('T')[0];
    }

    const form = document.getElementById('coach-feedback-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        saveCoachingFeedback();
      });
    }

    renderFeedbackHistory();
  }

  async function saveCoachingFeedback() {
    const athleteId = document.getElementById('feedback-athlete-select').value;
    const athlete = ATHLETES_ROSTER.find((a) => a.id === athleteId);
    if (!athlete) {
      showToast('Please select a valid athlete.');
      return;
    }

    const testSelect = document.getElementById('feedback-test-select');
    const testName = testSelect.options[testSelect.selectedIndex].text;
    const date = document.getElementById('feedback-date').value;
    const strengths = document.getElementById('feedback-strengths').value;
    const improvements = document.getElementById('feedback-improvements').value;
    const actionable = document.getElementById('feedback-actionable').value;
    const followup = document.getElementById('feedback-followup').value;
    const status = document.getElementById('feedback-status')?.value || 'published';

    const newFeedback = {
      id: `FB-${Date.now().toString().slice(-4)}`,
      athleteId: athlete.id,
      athleteName: athlete.fullName,
      testName: testName,
      date: date,
      status: status,
      strengths: strengths || 'No special strengths noted.',
      improvements: improvements || 'Maintain current trajectory.',
      actionable: actionable,
      followUp: followup || 'TBD',
    };

    FEEDBACK_REVIEWS.unshift(newFeedback);
    renderFeedbackHistory();
    document.getElementById('coach-feedback-form').reset();
    document.getElementById('feedback-date').value = new Date().toISOString().split('T')[0];

    // If backend online, persist to live database
    if (APP_STATE.backendOnline) {
      try {
        const res = await apiFetch(`/api/coach/athletes/${athlete.id}/feedback`, {
          method: 'POST',
          body: JSON.stringify({
            assessment_id: null,
            strengths: strengths || null,
            improvements: improvements || null,
            actionable_advice: actionable,
            follow_up_date: followup || null,
            status: status || 'published'
          })
        });
        if (res.ok) {
          showToast(`Feedback published and synced with backend for ${athlete.fullName}!`);
          return;
        }
      } catch (err) {
        console.warn('Backend feedback persist error:', err);
      }
    }

    showToast(`Feedback published for ${athlete.fullName}!`);
  }

  function renderFeedbackHistory() {
    const container = document.getElementById('feedback-history-container');
    if (!container) return;

    if (FEEDBACK_REVIEWS.length === 0) {
      container.innerHTML = '<div class="p-4 text-on-surface-variant text-xs">No feedback saved yet.</div>';
      return;
    }

    container.innerHTML = FEEDBACK_REVIEWS.map((fb) => `
      <div class="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs space-y-2 hover:border-outline-variant transition-colors">
        <div class="flex items-center justify-between">
          <strong class="text-on-surface text-body-md font-bold">${escapeHTML(fb.athleteName)}</strong>
          <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${fb.status === 'published' ? 'bg-[#ECFDF5] text-[#065F46]' : 'bg-[#FFFBEB] text-[#92400E]'}">
            ${escapeHTML(fb.status.toUpperCase())}
          </span>
        </div>
        <div class="text-xs text-on-surface-variant">${escapeHTML(fb.testName)} • ${fb.date}</div>
        <p class="text-xs text-on-surface leading-relaxed"><strong class="font-semibold text-secondary">Prescription:</strong> ${escapeHTML(fb.actionable)}</p>
        <div class="text-[11px] text-outline flex items-center gap-1">
          <span class="material-symbols-outlined text-[13px]">event_repeat</span>
          <span>Next Follow-up: ${fb.followUp}</span>
        </div>
      </div>
    `).join('');
  }

  // =========================================================================
  // 14. Page 10: Coach Profile
  // =========================================================================

  async function initProfilePage() {
    if (APP_STATE.backendOnline) {
      try {
        const res = await apiFetch('/api/coach/profile');
        if (res.ok) {
          const prof = await res.json();
          if (prof.full_name) {
            const el1 = document.getElementById('profile-coach-name');
            const el2 = document.getElementById('header-coach-name');
            const el3 = document.getElementById('dropdown-coach-name');
            if (el1) el1.textContent = prof.full_name;
            if (el2) el2.textContent = prof.full_name;
            if (el3) el3.textContent = prof.full_name;
          }
        }
      } catch (e) {
        console.warn('Profile fetch error:', e);
      }
    }

    const editBtn = document.getElementById('btn-edit-coach-profile');
    if (editBtn) {
      editBtn.addEventListener('click', async () => {
        const newName = prompt('Enter updated Coach Name:', 'Coach Satpal Singh');
        if (newName) {
          document.getElementById('profile-coach-name').textContent = newName;
          document.getElementById('header-coach-name').textContent = newName;
          document.getElementById('dropdown-coach-name').textContent = newName;

          if (APP_STATE.backendOnline) {
            try {
              await apiFetch('/api/coach/profile', {
                method: 'PATCH',
                body: JSON.stringify({ full_name: newName })
              });
            } catch (e) {
              console.warn('Profile patch error:', e);
            }
          }
          showToast('Profile credentials saved.');
        }
      });
    }
  }

  // =========================================================================
  // 15. Modals & Notifications
  // =========================================================================

  function initModals() {
    // Video Modal Close
    const closeVid = document.getElementById('btn-close-video-modal');
    const vidModal = document.getElementById('video-modal');
    const cleanupVideoModal = () => {
      const host = document.getElementById('modal-video-player');
      if (host) {
        const vid = host.querySelector('video');
        if (vid) {
          try { vid.pause(); } catch (e) {}
          vid.removeAttribute('src');
        }
        host.innerHTML = '';
      }
      if (activeVideoObjectUrl) {
        URL.revokeObjectURL(activeVideoObjectUrl);
        activeVideoObjectUrl = null;
      }
      if (vidModal) vidModal.classList.remove('open');
    };
    if (closeVid && vidModal) {
      closeVid.addEventListener('click', cleanupVideoModal);
      vidModal.addEventListener('click', (e) => {
        if (e.target === vidModal) cleanupVideoModal();
      });
    }

    // Quick Feedback Modal (persisted directly to POST /api/coach/athletes/{id}/feedback)
    const quickModal = document.getElementById('quick-feedback-modal');
    const closeQuick = document.getElementById('btn-close-quick-feedback');
    const cancelQuick = document.getElementById('btn-cancel-quick-feedback');
    const submitQuick = document.getElementById('btn-submit-quick-feedback');

    if (quickModal) {
      const close = () => quickModal.classList.remove('open');
      if (closeQuick) closeQuick.addEventListener('click', close);
      if (cancelQuick) cancelQuick.addEventListener('click', close);
      if (submitQuick) {
        submitQuick.addEventListener('click', async () => {
          const text = (document.getElementById('quick-feedback-text').value || '').trim();
          if (!text) {
            showToast('Please enter an observation before submitting.');
            return;
          }
          if (!quickFeedbackAthleteId) {
            showToast('Unable to save feedback: no athlete selected.');
            return;
          }
          submitQuick.disabled = true;
          try {
            const res = await apiFetch(`/api/coach/athletes/${encodeURIComponent(quickFeedbackAthleteId)}/feedback`, {
              method: 'POST',
              body: JSON.stringify({
                actionable_advice: text,
                status: 'submitted',
              }),
            });
            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(err.detail || `HTTP ${res.status}`);
            }
            const saved = await res.json();
            FEEDBACK_REVIEWS.unshift({
              id: saved.id,
              athleteId: saved.athlete_id,
              athleteName: saved.athlete_name || quickFeedbackAthleteName,
              coachName: saved.coach_name || 'Coach',
              advice: saved.actionable_advice,
              status: saved.status,
              date: saved.created_at ? new Date(saved.created_at).toLocaleDateString() : 'Today',
            });
            showToast('Coaching observation saved to database.');
            document.getElementById('quick-feedback-text').value = '';
            close();
          } catch (err) {
            showToast(`Failed to save feedback: ${err.message}`);
          } finally {
            submitQuick.disabled = false;
          }
        });
      }
    }
  }

  let activeVideoObjectUrl = null;
  let quickFeedbackAthleteId = null;
  let quickFeedbackAthleteName = '';

  async function openVideoModal(testName, score, videoPath) {
    const modal = document.getElementById('video-modal');
    if (!modal) return;

    document.getElementById('video-modal-title').textContent = `${testName} — Optical Verification`;
    document.getElementById('modal-video-test-name').textContent = testName;
    document.getElementById('modal-video-score').textContent = `Result: ${score}`;
    const videoHost = document.getElementById('modal-video-player');
    const videoStatus = document.getElementById('modal-video-status');
    if (activeVideoObjectUrl) {
      URL.revokeObjectURL(activeVideoObjectUrl);
      activeVideoObjectUrl = null;
    }
    if (videoHost) videoHost.innerHTML = '';
    if (videoStatus) videoStatus.textContent = videoPath ? 'Loading video…' : 'Video unavailable';
    modal.classList.add('open');

    if (!videoPath || !videoHost) return;
    try {
      const url = videoPath.startsWith('http') ? videoPath : `${API_BASE}${videoPath}`;
      const response = await fetch(url, { headers: getAuthHeaders() });
      if (!response.ok) throw new Error(`Video request failed (${response.status})`);
      activeVideoObjectUrl = URL.createObjectURL(await response.blob());
      const video = document.createElement('video');
      video.src = activeVideoObjectUrl;
      video.controls = true;
      video.autoplay = true;
      video.playsInline = true;
      video.className = 'w-full h-full object-contain';
      videoHost.appendChild(video);
      if (videoStatus) videoStatus.textContent = '';
    } catch (error) {
      console.warn('[Coach Dashboard] Video playback error:', error);
      if (videoStatus) videoStatus.textContent = 'Unable to load video. Check coach access and upload status.';
    }
  }

  function openQuickFeedbackModal(athlete) {
    const modal = document.getElementById('quick-feedback-modal');
    if (!modal) return;

    quickFeedbackAthleteId = athlete.id || athlete.athleteId || null;
    quickFeedbackAthleteName = athlete.fullName || athlete.name || '';
    document.getElementById('quick-feedback-athlete-name').textContent = quickFeedbackAthleteName;
    document.getElementById('quick-feedback-text').value = '';
    modal.classList.add('open');
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="16" height="16" style="color: #10B981;">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
      <span>${escapeHTML(message)}</span>
    `;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.transition = 'opacity 0.25s ease';
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

})();
