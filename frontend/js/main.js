(function () {
  'use strict';

  const API_BASE_URL = 'http://127.0.0.1:8000';
  const TOKEN_KEY = 'pcos_access_token';
  const PENDING_BOOKING_KEY = 'pcos_pending_booking';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const $ = (id) => document.getElementById(id);

  const MOOD_SCALE = [
    ['Very low', 'assets/mood-1.png'],
    ['Low', 'assets/mood-2.png'],
    ['Down', 'assets/mood-3.png'],
    ['Okay', 'assets/mood-4.png'],
    ['Good', 'assets/mood-5.png'],
    ['Great', 'assets/mood-6.png'],
    ['Amazing', 'assets/mood-7.png']
  ];

  const STRESS_SCALE = [
    ['Relaxed', 'assets/stress-1.png'],
    ['Calm', 'assets/mood-4.png'],
    ['Moderate', 'assets/mood-3.png'],
    ['Stressed', 'assets/stress-4.png'],
    ['Very stressed', 'assets/stress-5.png']
  ];

  const currentPage = () => {
    const seg = window.location.pathname.split('/').pop() || 'index.html';
    return seg.toLowerCase();
  };

  function homePageForRole(role) {
    const r = String(role || '').toLowerCase();
    if (r === 'admin') return 'admin.html';
    if (r === 'doctor' || r === 'nutritionist') return 'professional.html';
    return 'dashboard.html';
  }

  function displayRole(role) {
    const map = {
      patient: 'User / Patient',
      doctor: 'Doctor',
      nutritionist: 'Nutritionist',
      admin: 'Administrator'
    };
    return map[String(role || '').toLowerCase()] || role || 'User';
  }

  function backendRole(role) {
    const v = String(role || '').trim().toLowerCase();
    if (v === 'user / patient' || v === 'user' || v === 'patient') return 'patient';
    if (v === 'doctor') return 'doctor';
    if (v === 'nutritionist') return 'nutritionist';
    return '';
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(PENDING_BOOKING_KEY);
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysISO(baseISO, delta) {
    const d = new Date(`${baseISO}T00:00:00`);
    d.setDate(d.getDate() + delta);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function diffDays(olderISO, newerISO) {
    const a = new Date(`${String(olderISO).slice(0, 10)}T00:00:00`);
    const b = new Date(`${String(newerISO).slice(0, 10)}T00:00:00`);
    return Math.round((b - a) / 86400000);
  }

  function fmtDate(iso) {
    if (!iso) return 'Ongoing';
    const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
    return Number.isNaN(d.getTime())
      ? String(iso)
      : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? String(iso)
      : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function fmtTime(t) {
    if (!t || !String(t).includes(':')) return t || '';
    const [h, m] = String(t).split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showErr(errId, inputEl, msg) {
    const el = $(errId);
    if (el) {
      el.textContent = msg;
      el.classList.toggle('hidden', !msg);
    }
    if (inputEl) inputEl.classList.toggle('is-invalid', Boolean(msg));
    return Boolean(msg);
  }

  function clearFormErrors(form) {
    if (!form) return;
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('.field-error').forEach((el) => {
      el.textContent = '';
      el.classList.add('hidden');
    });
  }

  function showBanner(id, msg) {
    const el = $(id);
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function hideBanner(id) {
    const el = $(id);
    if (!el) return;
    if (!el.children.length) el.textContent = '';
    el.classList.add('hidden');
  }

  function bindTabs(attr, onSelect) {
    const buttons = document.querySelectorAll(`[${attr}]`);
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute(attr);
        buttons.forEach((b) => b.classList.toggle('active', b.getAttribute(attr) === val));
        onSelect(val);
      });
    });
  }

  async function apiRequest(path, options = {}, { skipAuthRedirect = false } = {}) {
    const token = localStorage.getItem(TOKEN_KEY);
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    };

    let response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers
      });
    } catch {
      throw new Error('Cannot reach backend server at http://127.0.0.1:8000. Make sure FastAPI is running.');
    }

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && !skipAuthRedirect) {
      const page = currentPage();
      if (page !== 'login.html' && page !== 'signup.html' && page !== 'index.html') {
        clearSession();
        window.location.href = 'login.html?expired=1';
      }
    }

    if (!response.ok) {
      const detail = data.detail;
      const message = Array.isArray(detail)
        ? detail.map((item) => item.msg || JSON.stringify(item)).join(', ')
        : (typeof detail === 'string' ? detail : `Request failed (${response.status})`);
      throw new Error(message);
    }

    return data;
  }

  // Password show/hide toggles
  document.querySelectorAll('[data-toggle-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = $(btn.getAttribute('data-toggle-pass'));
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(show));
    });
  });

  // Global logout binding
  function bindLogoutLinks() {
    document.querySelectorAll('#logout-link, a[href="login.html"]').forEach((link) => {
      if (link.id === 'logout-link' || /\blogout\b/i.test(link.textContent || '')) {
        if (link.dataset.logoutBound === '1') return;
        link.dataset.logoutBound = '1';
        link.addEventListener('click', async (e) => {
          e.preventDefault();
          const token = localStorage.getItem(TOKEN_KEY);
          if (token) {
            try {
              await apiRequest('/auth/logout', { method: 'POST' }, { skipAuthRedirect: true });
            } catch {
              // Proceed clearing local token even if server is offline
            }
          }
          clearSession();
          window.location.href = 'login.html?logout=1';
        });
      }
    });
  }
  bindLogoutLinks();

  // Authenticate and enforce role access for protected pages
  async function requireAuth(allowedRoles) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      window.location.href = 'login.html?expired=1';
      return null;
    }

    try {
      const profile = await apiRequest('/auth/me');
      const role = String(profile.role || '').toLowerCase();
      if (allowedRoles && !allowedRoles.includes(role)) {
        window.location.href = homePageForRole(role);
        return null;
      }

      document.querySelectorAll('#topbar-user-name, #dash-user-name').forEach((el) => {
        el.textContent = profile.name || 'User';
      });
      return profile;
    } catch {
      clearSession();
      window.location.href = 'login.html?expired=1';
      return null;
    }
  }

  // Adapt shared Community Forum sidebar to the logged-in role
  function adaptForumSidebarForRole(role) {
    const nav = document.querySelector('.sidebar-nav');
    if (!nav || currentPage() !== 'community.html') return;

    const r = String(role || '').toLowerCase();
    const avatarLink = document.querySelector('.avatar-pill');
    if (avatarLink) avatarLink.setAttribute('href', homePageForRole(r));

    if (r === 'admin') {
      nav.innerHTML = `
        <a class="nav-item" href="admin.html"><span>&#9635;</span><span>Admin Dashboard</span></a>
        <a class="nav-item active" href="community.html"><span>&#128172;</span><span>Community Forum</span></a>
      `;
    } else if (r === 'doctor' || r === 'nutritionist') {
      nav.innerHTML = `
        <a class="nav-item" href="professional.html"><span>&#128197;</span><span>Professional Dashboard</span></a>
        <a class="nav-item active" href="community.html"><span>&#128172;</span><span>Community Forum</span></a>
      `;
    }
  }

  // =========================================================
  // 1. SIGN UP PAGE
  // =========================================================
  function initSignupPage() {
    const signupForm = $('signup-form');
    if (!signupForm) return;

    signupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('signup-success-msg');
      hideBanner('signup-error-msg');

      const nameEl = $('su-name');
      const emailEl = $('su-email');
      const passEl = $('su-pass');
      const confEl = $('su-confirm');
      const name = nameEl.value.trim();
      const email = emailEl.value.trim();
      const password = passEl.value;
      const role = backendRole(signupForm.querySelector('input[name="role"]:checked')?.value || '');
      const passwordBytes = new TextEncoder().encode(password).length;

      const bad = [
        showErr('err-su-name', nameEl, !name ? 'Full name is required.' : (name.length < 2 ? 'Name must contain at least 2 characters.' : '')),
        showErr('err-su-email', emailEl, !email ? 'Email address is required.' : (!EMAIL_RE.test(email) ? 'Enter a valid email address.' : '')),
        showErr('err-su-pass', passEl, !password ? 'Password is required.' : (password.length < 8 ? 'Password must contain at least 8 characters.' : (passwordBytes > 72 ? 'Password must not exceed 72 UTF-8 bytes.' : ''))),
        showErr('err-su-confirm', confEl, !confEl.value ? 'Please confirm your password.' : (password !== confEl.value ? 'Passwords do not match.' : '')),
        showErr('err-su-role', null, !['patient', 'doctor', 'nutritionist'].includes(role) ? 'Please select a valid role.' : '')
      ].some(Boolean);
      if (bad) return;

      const btn = signupForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;

      try {
        const result = await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, role })
        }, { skipAuthRedirect: true });

        const successText = $('signup-success-text');
        if (successText) {
          successText.textContent = `Account created for ${result.name} (${displayRole(result.role)}). You can now sign in.`;
        }
        $('signup-success-msg')?.classList.remove('hidden');
        signupForm.reset();
      } catch (error) {
        const msg = error.message || 'Unable to register. Please try again.';
        if (/already|duplicate|exists|registered/i.test(msg)) {
          showErr('err-su-email', emailEl, msg);
        } else {
          showBanner('signup-error-msg', msg);
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  // =========================================================
  // 2. LOGIN & TWO-STEP PASSWORD RESET PAGE
  // =========================================================
  function initLoginPage() {
    const loginForm = $('login-form');
    if (!loginForm) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('expired') === '1') {
      showBanner('login-error', 'Your session has expired or you are not signed in. Please log in to continue.');
    } else if (params.get('logout') === '1') {
      showBanner('login-success', 'You have been logged out safely.');
    }

    // Admin Login button toggles visual mode — authentication still goes through /auth/login
    const adminBtn = $('admin-login-btn');
    const modeInput = $('login-mode');
    if (adminBtn && modeInput) {
      adminBtn.addEventListener('click', () => {
        const toAdmin = modeInput.value !== 'admin';
        modeInput.value = toAdmin ? 'admin' : 'user';
        $('login-heading').textContent = toAdmin ? 'Admin Sign In' : 'Welcome Back!';
        $('login-subheading').textContent = toAdmin
          ? 'Sign in with a backend-provisioned administrator account'
          : 'Login to continue your wellness journey';
        adminBtn.textContent = toAdmin ? 'Back to User Login' : 'Admin Login';
        hideBanner('login-error');
        $('login-email')?.focus();
      });
    }

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('login-error');
      hideBanner('login-success');

      const emailEl = $('login-email');
      const passEl = $('login-password');
      const email = emailEl.value.trim();
      const password = passEl.value;

      const bad = [
        showErr('err-login-email', emailEl, !email ? 'Email cannot be empty.' : (!EMAIL_RE.test(email) ? 'Please enter a valid email address.' : '')),
        showErr('err-login-password', passEl, !password ? 'Password cannot be empty.' : '')
      ].some(Boolean);
      if (bad) return;

      const btn = $('login-submit-btn');
      if (btn) btn.disabled = true;

      try {
        const result = await apiRequest('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password })
        }, { skipAuthRedirect: true });

        if (!result.access_token) throw new Error('Access token not received.');
        localStorage.setItem(TOKEN_KEY, result.access_token);

        const profile = await apiRequest('/auth/me', {}, { skipAuthRedirect: true });
        const dbRole = String(profile.role || '').toLowerCase();

        if (modeInput?.value === 'admin' && dbRole !== 'admin') {
          clearSession();
          showBanner('login-error', 'This account does not have administrator privileges.');
          return;
        }

        window.location.href = homePageForRole(dbRole);
      } catch (error) {
        clearSession();
        showBanner('login-error', error.message || 'Login failed. Please check your credentials.');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Two-step verified password reset
    const forgotBtn = $('forgot-pass-btn');
    const forgotBox = $('forgot-pass-box');
    const reqForm = $('forgot-request-form');
    const confirmForm = $('forgot-pass-form');

    if (forgotBtn && forgotBox && reqForm && confirmForm) {
      forgotBtn.addEventListener('click', () => {
        const opening = forgotBox.classList.contains('hidden');
        forgotBox.classList.toggle('hidden');
        hideBanner('forgot-error');
        hideBanner('forgot-success');
        hideBanner('forgot-info');
        clearFormErrors(reqForm);
        clearFormErrors(confirmForm);
        if (opening && !$('fp-email').value && $('login-email')?.value.trim()) {
          $('fp-email').value = $('login-email').value.trim();
        }
      });

      $('forgot-cancel-btn')?.addEventListener('click', () => {
        forgotBox.classList.add('hidden');
        reqForm.reset();
        confirmForm.reset();
        confirmForm.classList.add('hidden');
        hideBanner('forgot-error');
        hideBanner('forgot-success');
        hideBanner('forgot-info');
      });

      reqForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideBanner('forgot-error');
        hideBanner('forgot-success');
        hideBanner('forgot-info');

        const emailEl = $('fp-email');
        const email = emailEl.value.trim();
        if (showErr('err-fp-email', emailEl, !email ? 'Email address is required.' : (!EMAIL_RE.test(email) ? 'Enter a valid email address.' : ''))) return;

        try {
          const result = await apiRequest('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email })
          }, { skipAuthRedirect: true });

          let msg = result.message || 'If the account exists, a reset code was generated.';
          if (result.dev_reset_code) {
            msg += ` [Local dev preview code: ${result.dev_reset_code}]`;
            $('fp-code').value = result.dev_reset_code;
          }
          showBanner('forgot-info', msg);
          confirmForm.classList.remove('hidden');
        } catch (error) {
          showBanner('forgot-error', error.message || 'Could not request reset code.');
        }
      });

      confirmForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideBanner('forgot-error');
        hideBanner('forgot-success');

        const emailEl = $('fp-email');
        const codeEl = $('fp-code');
        const passEl = $('fp-new-pass');
        const confEl = $('fp-confirm-pass');
        const email = emailEl.value.trim();
        const code = codeEl.value.trim();
        const password = passEl.value;
        const confirmPassword = confEl.value;
        const passwordBytes = new TextEncoder().encode(password).length;

        const bad = [
          showErr('err-fp-email', emailEl, !EMAIL_RE.test(email) ? 'Enter a valid email address.' : ''),
          showErr('err-fp-code', codeEl, code.length < 6 ? 'Enter the 6-digit reset code.' : ''),
          showErr('err-fp-new-pass', passEl, password.length < 8 ? 'Password must contain at least 8 characters.' : (passwordBytes > 72 ? 'Password must not exceed 72 UTF-8 bytes.' : '')),
          showErr('err-fp-confirm-pass', confEl, password !== confirmPassword ? 'Passwords do not match.' : '')
        ].some(Boolean);
        if (bad) return;

        try {
          const result = await apiRequest('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({
              email,
              reset_code: code,
              new_password: password,
              confirm_password: confirmPassword
            })
          }, { skipAuthRedirect: true });

          showBanner('forgot-success', result.message || 'Password updated successfully.');
          confirmForm.reset();
          confirmForm.classList.add('hidden');
          hideBanner('forgot-info');
          if ($('login-email')) $('login-email').value = email;
        } catch (error) {
          showBanner('forgot-error', error.message || 'Password reset failed.');
        }
      });
    }
  }

  // =========================================================
  // 3. PATIENT DASHBOARD (MONGODB)
  // =========================================================
  async function initDashboardPage() {
    if (!$('dash-water')) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    function renderProgressSvg(data) {
      const svg = $('dash-progress-svg');
      if (!svg) return;
      const today = data.today || todayISO();
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const days = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i - 6));

      const hydMap = Object.fromEntries((data.hydration || []).map((r) => [String(r.date).slice(0, 10), Number(r.liters || 0)]));
      const sleepMap = Object.fromEntries((data.sleep || []).map((r) => [String(r.date).slice(0, 10), Number(r.hours || 0)]));
      const actSet = new Set((data.activities || []).map((r) => String(r.date).slice(0, 10)));

      const hasAny = days.some((d) => hydMap[d] > 0 || sleepMap[d] > 0 || actSet.has(d));

      let markup = `
        <line x1="40" y1="20" x2="580" y2="20" stroke="#f0e8fc" />
        <line x1="40" y1="70" x2="580" y2="70" stroke="#f0e8fc" />
        <line x1="40" y1="120" x2="580" y2="120" stroke="#f0e8fc" />
        <line x1="40" y1="170" x2="580" y2="170" stroke="#e5dff3" />
        <text x="12" y="25" font-size="11" fill="#777287">100%</text>
        <text x="16" y="75" font-size="11" fill="#777287">75%</text>
        <text x="16" y="125" font-size="11" fill="#777287">50%</text>
        <text x="22" y="175" font-size="11" fill="#777287">0%</text>
      `;

      if (!hasAny) {
        markup += '<text x="310" y="102" text-anchor="middle" font-size="13" fill="#777287">No wellness records in the last 7 days. Log your metrics to view progress.</text>';
      }

      days.forEach((dISO, i) => {
        const cx = 78 + i * 78;
        const label = dayLabels[new Date(`${dISO}T00:00:00`).getDay()];
        const hPct = Math.min(100, Math.round(((hydMap[dISO] || 0) / 2.0) * 100));
        const sPct = Math.min(100, Math.round(((sleepMap[dISO] || 0) / 8.0) * 100));
        const aPct = actSet.has(dISO) ? 100 : 0;

        const barH = (pct) => (pct > 0 ? Math.max(6, Math.round((pct / 100) * 150)) : 2);
        const hh = barH(hPct);
        const sh = barH(sPct);
        const ah = barH(aPct);

        markup += `
          <rect x="${cx - 18}" y="${170 - hh}" width="11" height="${hh}" rx="3" fill="#4f367d"><title>${dISO} Hydration: ${(hydMap[dISO] || 0).toFixed(2)} L</title></rect>
          <rect x="${cx - 5}" y="${170 - sh}" width="11" height="${sh}" rx="3" fill="#5c9ceb"><title>${dISO} Sleep: ${sleepMap[dISO] || 0} hrs</title></rect>
          <rect x="${cx + 8}" y="${170 - ah}" width="11" height="${ah}" rx="3" fill="#e77f98"><title>${dISO} Activity: ${actSet.has(dISO) ? 'Logged' : 'None'}</title></rect>
          <text x="${cx}" y="198" text-anchor="middle" font-size="12" fill="#777287">${label}</text>
        `;
      });

      svg.innerHTML = markup;
    }

    try {
      const data = await apiRequest('/analytics/?range=Weekly');
      const sum = data.summary || {};

      // Today's water intake only
      const todayWater = Number(sum.today_water_liters || 0);
      $('dash-water').textContent = `${todayWater.toFixed(1)} L / 2 L`;
      $('dash-water-note').textContent = sum.has_today_water
        ? (todayWater < 2 ? `Today: below target (${todayWater.toFixed(2)} / 2 L)` : 'Daily target achieved today!')
        : 'No water intake recorded for today yet.';

      const sleepObj = sum.today_sleep || sum.latest_sleep;
      $('dash-sleep').textContent = sleepObj ? `${sleepObj.hours} hrs` : '-- hrs';
      $('dash-sleep-note').textContent = sleepObj
        ? `${sum.today_sleep ? 'Today' : fmtDate(sleepObj.date)}: ${sleepObj.hours} hrs (${sleepObj.quality})`
        : 'No sleep recorded yet.';

      const actObj = sum.today_activity || sum.latest_activity;
      $('dash-activity').textContent = actObj ? `${actObj.activity_type} (${actObj.duration})` : '--';

      // Exact cycle day with NO artificial 60-day reset
      $('dash-cycle').textContent = data.current_cycle_day ? `Day ${data.current_cycle_day}` : '--';

      if (data.medications && data.medications[0]) {
        const m = data.medications[0];
        $('dash-med-name').textContent = m.dosage ? `${m.name} (${m.dosage})` : m.name;
        $('dash-med-time').textContent = `${fmtTime(m.time)} • ${m.frequency}`;
      }

      if (sum.upcoming_consultation) {
        const c = sum.upcoming_consultation;
        $('dash-appt-name').textContent = c.professional_name;
        $('dash-appt-date').textContent = `${fmtDate(c.date)} • ${c.time} (${c.status})`;
      }

      renderProgressSvg(data);
    } catch (error) {
      showBanner('dash-error', error.message || 'Failed to load dashboard data.');
    }
  }

  // =========================================================
  // 4. MENSTRUAL CYCLE TRACKING (MONGODB)
  // =========================================================
  async function initCyclePage() {
    const cycleForm = $('cycle-form');
    if (!cycleForm) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    const startEl = $('cycle-start');
    const endEl = $('cycle-end');
    const editIdEl = $('cycle-edit-id');
    const submitBtn = $('cycle-submit-btn');
    const cancelEditBtn = $('cycle-cancel-edit-btn');
    const today = todayISO();
    startEl.max = today;
    endEl.max = today;

    let cyclesCache = [];

    const calcLength = (s, e) => (s && e && e >= s ? diffDays(s, e) + 1 : null);
    const updatePreview = () => {
      const len = calcLength(startEl.value, endEl.value);
      const el = $('cycle-length-preview');
      if (el) el.textContent = len ? `Calculated length: ${len} ${len === 1 ? 'day' : 'days'}` : '';
    };
    startEl.addEventListener('input', updatePreview);
    endEl.addEventListener('input', updatePreview);

    const resetCycleForm = () => {
      cycleForm.reset();
      if (editIdEl) editIdEl.value = '';
      if (submitBtn) submitBtn.innerHTML = 'Save Record &rarr;';
      cancelEditBtn?.classList.add('hidden');
      clearFormErrors(cycleForm);
      updatePreview();
    };
    cancelEditBtn?.addEventListener('click', resetCycleForm);

    const loadCycles = async () => {
      const listEl = $('cycle-history-list');
      try {
        cyclesCache = await apiRequest('/cycles/');
        $('cycle-count').textContent = cyclesCache.length;
        listEl.innerHTML = cyclesCache.length
          ? cyclesCache.map((c) => {
            const lenText = c.cycle_length ? `Cycle length: ${c.cycle_length} ${c.cycle_length === 1 ? 'day' : 'days'}` : 'Cycle length: Ongoing';
            return `<div class="history-row">
              <span>${fmtDate(c.start_date)} &ndash; ${fmtDate(c.end_date)}</span>
              <span>${lenText}</span>
              <span>${esc(c.flow_intensity)} flow</span>
              <span style="display:inline-flex;gap:6px;align-items:center;">
                <button type="button" class="link-btn" style="font-size:12px;" data-edit-cycle="${esc(c.id)}">Edit</button>
                <button type="button" class="row-delete-btn" data-del-cycle="${esc(c.id)}">Delete</button>
              </span>
            </div>`;
          }).join('')
          : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No cycle records saved yet.</p>';
      } catch (error) {
        showBanner('cycle-error', error.message || 'Unable to load cycle history.');
      }
    };

    await loadCycles();

    $('cycle-history-list').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-cycle]');
      const delBtn = e.target.closest('[data-del-cycle]');
      if (editBtn) {
        const rec = cyclesCache.find((c) => c.id === editBtn.getAttribute('data-edit-cycle'));
        if (!rec) return;
        clearFormErrors(cycleForm);
        hideBanner('cycle-error');
        hideBanner('cycle-success');
        if (editIdEl) editIdEl.value = rec.id;
        startEl.value = String(rec.start_date || '').slice(0, 10);
        endEl.value = rec.end_date ? String(rec.end_date).slice(0, 10) : '';
        const flowRadio = cycleForm.querySelector(`input[name="flow"][value="${rec.flow_intensity}"]`);
        if (flowRadio) flowRadio.checked = true;
        if (submitBtn) submitBtn.textContent = 'Update Record';
        cancelEditBtn?.classList.remove('hidden');
        updatePreview();
        startEl.focus();
        return;
      }
      if (!delBtn) return;
      const delId = delBtn.getAttribute('data-del-cycle');
      hideBanner('cycle-error');
      hideBanner('cycle-success');
      try {
        await apiRequest(`/cycles/${delId}`, { method: 'DELETE' });
        if (editIdEl && editIdEl.value === delId) resetCycleForm();
        showBanner('cycle-success', 'Cycle record deleted.');
        await loadCycles();
      } catch (error) {
        showBanner('cycle-error', error.message || 'Failed to delete cycle record.');
      }
    });

    cycleForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('cycle-error');
      hideBanner('cycle-success');
      const now = todayISO();
      const sMsg = !startEl.value ? 'Start date is required.' : (startEl.value > now ? 'Start date cannot be in the future.' : '');
      const eMsg = endEl.value
        ? (endEl.value > now ? 'End date cannot be in the future.' : (startEl.value && endEl.value < startEl.value ? 'End date cannot be before start date.' : ''))
        : '';
      if ([showErr('err-cycle-start', startEl, sMsg), showErr('err-cycle-end', endEl, eMsg)].some(Boolean)) return;

      const flow = cycleForm.querySelector('input[name="flow"]:checked')?.value || 'Moderate';
      const editId = editIdEl?.value || '';
      const payload = {
        start_date: startEl.value,
        end_date: endEl.value || null,
        flow_intensity: flow
      };
      try {
        if (editId) {
          await apiRequest(`/cycles/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
          showBanner('cycle-success', 'Cycle record updated in database.');
        } else {
          await apiRequest('/cycles/', { method: 'POST', body: JSON.stringify(payload) });
          showBanner('cycle-success', 'Cycle record saved to database.');
        }
        resetCycleForm();
        await loadCycles();
      } catch (error) {
        showBanner('cycle-error', error.message || 'Failed to save cycle record.');
      }
    });
  }

  // =========================================================
  // 5. SYMPTOM TRACKER (MONGODB)
  // =========================================================
  async function initSymptomsPage() {
    const symptomForm = $('symptom-form');
    if (!symptomForm) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    const dateEl = $('symptom-date');
    const today = todayISO();
    dateEl.max = today;
    dateEl.value = today;

    let cachedLogs = [];

    const syncCheckboxesForDate = () => {
      const match = cachedLogs.find((r) => String(r.date).slice(0, 10) === dateEl.value);
      symptomForm.querySelectorAll('input[name="symptom"]').forEach((cb) => {
        cb.checked = match ? match.symptoms.includes(cb.value) : false;
      });
    };

    const loadSymptoms = async () => {
      try {
        cachedLogs = await apiRequest('/symptoms/');
        syncCheckboxesForDate();
        const listEl = $('symptom-history-list');
        listEl.innerHTML = cachedLogs.length
          ? cachedLogs.map((l) => `
            <div class="history-row" style="grid-template-columns:130px 1fr auto;">
              <span>${fmtDate(l.date)}</span>
              <span>${l.symptoms.map(esc).join(', ')}</span>
              <button type="button" class="row-delete-btn" data-del-sym="${esc(l.id)}">Delete</button>
            </div>
          `).join('')
          : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No symptom records saved yet.</p>';
      } catch (error) {
        showBanner('symptom-error', error.message || 'Unable to load symptom logs.');
      }
    };

    await loadSymptoms();
    dateEl.addEventListener('change', syncCheckboxesForDate);

    $('symptom-history-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-del-sym]');
      if (!btn) return;
      hideBanner('symptom-error');
      hideBanner('symptom-success');
      try {
        await apiRequest(`/symptoms/${btn.getAttribute('data-del-sym')}`, { method: 'DELETE' });
        await loadSymptoms();
      } catch (error) {
        showBanner('symptom-error', error.message || 'Failed to delete symptom record.');
      }
    });

    symptomForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('symptom-error');
      hideBanner('symptom-success');
      const selected = Array.from(symptomForm.querySelectorAll('input[name="symptom"]:checked')).map((c) => c.value);
      const bad = [
        showErr('err-symptom-date', dateEl, !dateEl.value ? 'Date is required.' : (dateEl.value > todayISO() ? 'Date cannot be in the future.' : '')),
        showErr('err-symptoms', null, !selected.length ? 'Please select at least one symptom.' : '')
      ].some(Boolean);
      if (bad) return;

      try {
        const saved = await apiRequest('/symptoms/', {
          method: 'POST',
          body: JSON.stringify({ date: dateEl.value, symptoms: selected })
        });
        $('symptom-success-text').textContent = `Saved ${saved.symptoms.length} symptom(s) for ${fmtDate(saved.date)}:`;
        $('symptom-saved-tags').innerHTML = saved.symptoms.map((s) => `<span class="tag-pill">${esc(s)}</span>`).join('');
        $('symptom-success').classList.remove('hidden');
        await loadSymptoms();
      } catch (error) {
        showBanner('symptom-error', error.message || 'Failed to save symptoms.');
      }
    });
  }

  // =========================================================
  // 6. DAILY WELLNESS (ACTIVITY, NUTRITION, HYDRATION, SLEEP)
  // =========================================================
  async function initWellnessPage() {
    const actForm = $('activity-form');
    if (!actForm) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    const dateEl = $('wellness-date');
    const today = todayISO();
    dateEl.max = today;
    dateEl.value = today;

    let state = { activity: [], nutrition: [], hydration: [], sleep: [] };

    const renderHydrationBar = (litersVal) => {
      const liters = Number(litersVal || 0);
      const pct = Math.min(100, Math.round((liters / 2.0) * 100));
      $('hyd-progress-label').textContent = `Daily goal: 2 L • Progress: ${liters.toFixed(2)} / 2 L (${pct}%)`;
      $('hyd-progress-bar').style.width = `${pct}%`;
    };

    const syncForSelectedDate = () => {
      const d = dateEl.value;
      const act = state.activity.find((r) => String(r.date).slice(0, 10) === d);
      $('act-type').value = act?.activity_type || '';
      $('act-duration').value = act?.duration || '';
      const actSummary = $('activity-summary-text');
      actSummary.style.color = act ? 'var(--text)' : 'var(--muted)';
      actSummary.innerHTML = act
        ? `<strong>${esc(act.activity_type)}</strong> &bull; Duration: <strong>${esc(act.duration)}</strong> (${fmtDate(d)})`
        : `No activity recorded for ${fmtDate(d)}.`;

      const nut = state.nutrition.find((r) => String(r.date).slice(0, 10) === d);
      ['breakfast', 'lunch', 'dinner'].forEach((meal) => {
        const val = nut?.[meal] || '';
        const input = $(`nut-${meal}`);
        const out = $(`out-${meal}`);
        const pill = out.closest('.meal-pill');
        input.value = val;
        input.title = val;
        out.style.color = val ? 'var(--text)' : 'var(--muted)';
        out.textContent = val || 'Not recorded';
        if (val) {
          out.title = val;
          pill?.setAttribute('data-full', val);
        } else {
          out.removeAttribute('title');
          pill?.removeAttribute('data-full');
        }
      });

      const hyd = state.hydration.find((r) => String(r.date).slice(0, 10) === d);
      $('hyd-liters').value = hyd ? hyd.liters : '';
      renderHydrationBar(hyd ? hyd.liters : 0);

      const slp = state.sleep.find((r) => String(r.date).slice(0, 10) === d);
      $('sleep-hours').value = slp ? slp.hours : '';
      if (slp?.quality) {
        const qRadio = $('sleep-form').querySelector(`input[name="quality"][value="${slp.quality}"]`);
        if (qRadio) qRadio.checked = true;
      }
      const slpSummary = $('sleep-summary-text');
      slpSummary.style.color = slp ? 'var(--text)' : 'var(--muted)';
      slpSummary.innerHTML = slp
        ? `<strong>${slp.hours} hours</strong> &bull; Quality: <strong>${esc(slp.quality)}</strong> (${fmtDate(d)})`
        : `No sleep record saved for ${fmtDate(d)}.`;
    };

    const renderHistories = () => {
      $('activity-history-list').innerHTML = state.activity.slice(0, 5).map((r) => `
        <div class="history-row-compact"><span>${fmtDate(r.date)} — ${esc(r.activity_type)} (${esc(r.duration)})</span>
        <button type="button" class="row-delete-btn" data-del-w="activity/${esc(r.id)}">Delete</button></div>`).join('');
      $('nutrition-history-list').innerHTML = state.nutrition.slice(0, 5).map((r) => `
        <div class="history-row-compact"><span>${fmtDate(r.date)} — ${esc([r.breakfast, r.lunch, r.dinner].filter(Boolean).join(' | '))}</span>
        <button type="button" class="row-delete-btn" data-del-w="nutrition/${esc(r.id)}">Delete</button></div>`).join('');
      $('hydration-history-list').innerHTML = state.hydration.length
        ? state.hydration.slice(0, 5).map((r) => `
          <div class="history-row-compact"><span>${fmtDate(r.date)} — <strong>${Number(r.liters).toFixed(2)} L</strong></span>
          <button type="button" class="row-delete-btn" data-del-w="hydration/${esc(r.id)}">Delete</button></div>`).join('')
        : '<p style="color:var(--muted);margin:0;">No hydration logs yet.</p>';
      $('sleep-history-list').innerHTML = state.sleep.slice(0, 5).map((r) => `
        <div class="history-row-compact"><span>${fmtDate(r.date)} — ${r.hours} hrs (${esc(r.quality)})</span>
        <button type="button" class="row-delete-btn" data-del-w="sleep/${esc(r.id)}">Delete</button></div>`).join('');
    };

    const loadWellness = async () => {
      hideBanner('wellness-global-error');
      try {
        state = await apiRequest('/wellness/');
        syncForSelectedDate();
        renderHistories();
      } catch (error) {
        showBanner('wellness-global-error', error.message || 'Unable to load wellness records.');
      }
    };

    await loadWellness();
    dateEl.addEventListener('change', syncForSelectedDate);

    // Delete delegate across all 4 cards
    document.querySelector('.wellness-grid')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-del-w]');
      if (!btn) return;
      hideBanner('wellness-global-error');
      try {
        await apiRequest(`/wellness/${btn.getAttribute('data-del-w')}`, { method: 'DELETE' });
        await loadWellness();
      } catch (error) {
        showBanner('wellness-global-error', error.message || 'Failed to delete record.');
      }
    });

    // Activity submit
    actForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('activity-error');
      hideBanner('activity-success');
      const typeEl = $('act-type');
      const durEl = $('act-duration');
      const t = typeEl.value.trim();
      const d = durEl.value.trim();
      const bad = [
        showErr('err-act-type', typeEl, t.length < 2 ? 'Enter an activity type (at least 2 chars).' : ''),
        showErr('err-act-duration', durEl, !d ? 'Duration is required.' : '')
      ].some(Boolean);
      if (bad) return;

      try {
        await apiRequest('/wellness/activity', {
          method: 'POST',
          body: JSON.stringify({ date: dateEl.value, activity_type: t, duration: d })
        });
        showBanner('activity-success', `Activity saved for ${fmtDate(dateEl.value)}.`);
        await loadWellness();
      } catch (error) {
        showBanner('activity-error', error.message || 'Failed to save activity.');
      }
    });

    // Nutrition submit
    $('nutrition-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('nutrition-error');
      hideBanner('nutrition-success');
      const b = $('nut-breakfast').value.trim();
      const l = $('nut-lunch').value.trim();
      const dn = $('nut-dinner').value.trim();
      if (!b && !l && !dn) {
        showBanner('nutrition-error', 'Enter at least one meal (breakfast, lunch, or dinner).');
        return;
      }
      try {
        await apiRequest('/wellness/nutrition', {
          method: 'POST',
          body: JSON.stringify({ date: dateEl.value, breakfast: b || null, lunch: l || null, dinner: dn || null })
        });
        showBanner('nutrition-success', `Meals saved for ${fmtDate(dateEl.value)}.`);
        await loadWellness();
      } catch (error) {
        showBanner('nutrition-error', error.message || 'Failed to save meals.');
      }
    });

    // Hydration quick-add & submit
    const saveHydrationValue = async (val) => {
      hideBanner('hydration-error');
      hideBanner('hydration-success');
      try {
        await apiRequest('/wellness/hydration', {
          method: 'POST',
          body: JSON.stringify({ date: dateEl.value, liters: Number(val.toFixed(2)) })
        });
        showBanner('hydration-success', `Water intake updated to ${val.toFixed(2)} L for ${fmtDate(dateEl.value)}.`);
        await loadWellness();
      } catch (error) {
        showBanner('hydration-error', error.message || 'Failed to save hydration.');
      }
    };

    const hydForm = $('hydration-form');
    hydForm.querySelectorAll('[data-add-water]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextVal = Math.min(20, Math.max(0, (Number($('hyd-liters').value) || 0) + Number(btn.getAttribute('data-add-water'))));
        $('hyd-liters').value = nextVal.toFixed(2);
        saveHydrationValue(nextVal);
      });
    });

    hydForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = Number($('hyd-liters').value);
      if (showErr('err-hyd-liters', $('hyd-liters'), $('hyd-liters').value === '' || Number.isNaN(val) || val < 0 || val > 20 ? 'Enter a value between 0 and 20 litres.' : '')) return;
      saveHydrationValue(val);
    });

    // Sleep submit
    $('sleep-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('sleep-error');
      hideBanner('sleep-success');
      const hrsEl = $('sleep-hours');
      const hrs = Number(hrsEl.value);
      const quality = $('sleep-form').querySelector('input[name="quality"]:checked')?.value || '';
      const bad = [
        showErr('err-sleep-hours', hrsEl, hrsEl.value === '' || Number.isNaN(hrs) || hrs < 0.5 || hrs > 16 ? 'Sleep duration must be between 0.5 and 16 hours.' : ''),
        showErr('err-sleep-quality', null, !quality ? 'Please select sleep quality.' : '')
      ].some(Boolean);
      if (bad) return;

      try {
        await apiRequest('/wellness/sleep', {
          method: 'POST',
          body: JSON.stringify({ date: dateEl.value, hours: hrs, quality })
        });
        showBanner('sleep-success', `Sleep saved for ${fmtDate(dateEl.value)}.`);
        await loadWellness();
      } catch (error) {
        showBanner('sleep-error', error.message || 'Failed to save sleep.');
      }
    });
  }

  // =========================================================
  // 7. MOOD, STRESS & MEDICATION REMINDERS (MONGODB)
  // =========================================================
  async function initMoodMedicationPage() {
    const moodForm = $('mood-form');
    const medForm = $('med-form');
    if (!moodForm || !medForm) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    const moodDateEl = $('mood-date');
    const notesEl = $('mood-notes');
    const today = todayISO();
    moodDateEl.max = today;
    moodDateEl.value = today;

    const picked = { mood: '', stress: '' };
    const scales = { mood: MOOD_SCALE, stress: STRESS_SCALE };

    const applyScale = (type, idx) => {
      const item = scales[type][idx];
      if (!item) return;
      $(`${type}-slider`).value = idx;
      picked[type] = item[0];
      moodForm.querySelectorAll(`[data-${type}-idx]`).forEach((b) => b.classList.toggle('active', Number(b.getAttribute(`data-${type}-idx`)) === idx));
      const img = $(`${type}-preview-img`);
      img.src = item[1];
      img.classList.remove('hidden');
      $(`${type}-selected-label`).textContent = item[0];
      showErr(`err-${type}`, null, '');
    };

    Object.entries(scales).forEach(([type]) => {
      const slider = $(`${type}-slider`);
      slider.addEventListener('input', () => applyScale(type, Number(slider.value)));
      slider.addEventListener('change', () => applyScale(type, Number(slider.value)));
      moodForm.querySelectorAll(`[data-${type}-idx]`).forEach((btn) => {
        btn.addEventListener('click', () => applyScale(type, Number(btn.getAttribute(`data-${type}-idx`))));
      });
    });

    let moodRecords = [];
    const syncMoodDate = () => {
      const match = moodRecords.find((r) => String(r.date).slice(0, 10) === moodDateEl.value);
      const out = $('mood-output-text');
      if (match) {
        out.style.color = 'var(--text)';
        out.innerHTML = `Mood: <strong>${esc(match.mood)}</strong> &bull; Stress: <strong>${esc(match.stress)}</strong>${match.notes ? ` &bull; ${esc(match.notes)}` : ''}`;
        const mIdx = MOOD_SCALE.findIndex(([l]) => l === match.mood);
        const sIdx = STRESS_SCALE.findIndex(([l]) => l === match.stress);
        if (mIdx >= 0) applyScale('mood', mIdx);
        if (sIdx >= 0) applyScale('stress', sIdx);
        notesEl.value = match.notes || '';
      } else {
        out.style.color = 'var(--muted)';
        out.textContent = `No mood & stress recorded for ${fmtDate(moodDateEl.value)}.`;
        notesEl.value = '';
      }
    };

    const loadMood = async () => {
      try {
        moodRecords = await apiRequest('/mood-stress/');
        syncMoodDate();
        $('mood-history-list').innerHTML = moodRecords.slice(0, 5).map((r) => `
          <div class="history-row-compact">
            <span>${fmtDate(r.date)} — ${esc(r.mood)} / ${esc(r.stress)}</span>
            <button type="button" class="row-delete-btn" data-del-ms="${esc(r.id)}">Delete</button>
          </div>
        `).join('');
      } catch (error) {
        showBanner('mood-error', error.message || 'Unable to load mood & stress records.');
      }
    };

    moodDateEl.addEventListener('change', syncMoodDate);
    $('mood-history-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-del-ms]');
      if (!btn) return;
      try {
        await apiRequest(`/mood-stress/${btn.getAttribute('data-del-ms')}`, { method: 'DELETE' });
        await loadMood();
      } catch (error) {
        showBanner('mood-error', error.message || 'Failed to delete record.');
      }
    });

    moodForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('mood-error');
      hideBanner('mood-success');
      const bad = [
        showErr('err-mood', null, !picked.mood ? 'Please select a mood level.' : ''),
        showErr('err-stress', null, !picked.stress ? 'Please select a stress level.' : '')
      ].some(Boolean);
      if (bad) return;

      try {
        await apiRequest('/mood-stress/', {
          method: 'POST',
          body: JSON.stringify({
            date: moodDateEl.value,
            mood: picked.mood,
            stress: picked.stress,
            notes: notesEl.value.trim() || null
          })
        });
        showBanner('mood-success', `Saved Mood (${picked.mood}) and Stress (${picked.stress}) for ${fmtDate(moodDateEl.value)}.`);
        await loadMood();
      } catch (error) {
        showBanner('mood-error', error.message || 'Failed to save mood & stress.');
      }
    });

    // Medications
    const medEditIdEl = $('med-edit-id');
    const medSubmitBtn = $('med-submit-btn');
    const medCancelEditBtn = $('med-cancel-edit-btn');
    let medsCache = [];

    const resetMedForm = () => {
      medForm.reset();
      if (medEditIdEl) medEditIdEl.value = '';
      if (medSubmitBtn) medSubmitBtn.textContent = 'Save reminder';
      medCancelEditBtn?.classList.add('hidden');
      clearFormErrors(medForm);
    };
    medCancelEditBtn?.addEventListener('click', resetMedForm);

    const loadMeds = async () => {
      try {
        medsCache = await apiRequest('/medications/');
        $('med-reminder-list').innerHTML = medsCache.length
          ? medsCache.map((m) => `
            <div class="reminder-item" style="justify-content:space-between;align-items:center;">
              <div style="display:flex;gap:10px;align-items:flex-start;">
                <img src="assets/pill.png" alt="Pill" />
                <div>
                  <strong>${esc(m.name)}${m.dosage ? ` — ${esc(m.dosage)}` : ''}</strong>
                  <span>${fmtTime(m.time)} &bull; ${esc(m.frequency)} &bull; ${esc((m.channels || []).join(', '))}</span>
                </div>
              </div>
              <span style="display:inline-flex;gap:6px;align-items:center;flex-shrink:0;">
                <button type="button" class="link-btn" style="font-size:12px;" data-edit-med="${esc(m.id)}">Edit</button>
                <button type="button" class="row-delete-btn" data-del-med="${esc(m.id)}">Delete</button>
              </span>
            </div>
          `).join('')
          : '<p style="color:var(--muted);margin:0;">No medication reminders saved yet.</p>';
      } catch (error) {
        showBanner('med-error', error.message || 'Unable to load medication reminders.');
      }
    };

    $('med-reminder-list').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-med]');
      const delBtn = e.target.closest('[data-del-med]');
      if (editBtn) {
        const med = medsCache.find((m) => m.id === editBtn.getAttribute('data-edit-med'));
        if (!med) return;
        clearFormErrors(medForm);
        hideBanner('med-error');
        hideBanner('med-success');
        if (medEditIdEl) medEditIdEl.value = med.id;
        $('med-name').value = med.name || '';
        $('med-dosage').value = med.dosage || '';
        $('med-time').value = med.time || '';
        $('med-freq').value = med.frequency || 'Daily';
        medForm.querySelectorAll('input[name="channel"]').forEach((cb) => {
          cb.checked = (med.channels || []).includes(cb.value);
        });
        if (medSubmitBtn) medSubmitBtn.textContent = 'Update reminder';
        medCancelEditBtn?.classList.remove('hidden');
        $('med-name').focus();
        return;
      }
      if (!delBtn) return;
      const delId = delBtn.getAttribute('data-del-med');
      hideBanner('med-error');
      hideBanner('med-success');
      try {
        await apiRequest(`/medications/${delId}`, { method: 'DELETE' });
        if (medEditIdEl && medEditIdEl.value === delId) resetMedForm();
        showBanner('med-success', 'Medication reminder deleted.');
        await loadMeds();
      } catch (error) {
        showBanner('med-error', error.message || 'Failed to delete reminder.');
      }
    });

    medForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('med-error');
      hideBanner('med-success');

      const nameEl = $('med-name');
      const dosageEl = $('med-dosage');
      const timeEl = $('med-time');
      const freqEl = $('med-freq');
      const channels = Array.from(medForm.querySelectorAll('input[name="channel"]:checked')).map((c) => c.value);

      const bad = [
        showErr('err-med-name', nameEl, nameEl.value.trim().length < 2 ? 'Enter at least 2 characters.' : ''),
        showErr('err-med-dosage', dosageEl, !dosageEl.value.trim() ? 'Dosage is required (e.g. 500 mg).' : ''),
        showErr('err-med-time', timeEl, !timeEl.value ? 'Time is required.' : ''),
        showErr('err-med-freq', freqEl, !freqEl.value ? 'Frequency is required.' : ''),
        showErr('err-med-channel', null, !channels.length ? 'Select at least one channel.' : '')
      ].some(Boolean);
      if (bad) return;

      const editId = medEditIdEl?.value || '';
      const payload = {
        name: nameEl.value.trim(),
        dosage: dosageEl.value.trim(),
        time: timeEl.value,
        frequency: freqEl.value,
        channels
      };
      try {
        const res = editId
          ? await apiRequest(`/medications/${editId}`, { method: 'PUT', body: JSON.stringify(payload) })
          : await apiRequest('/medications/', { method: 'POST', body: JSON.stringify(payload) });
        showBanner('med-success', res.message || (editId ? 'Medication reminder updated.' : 'Medication reminder saved.'));
        resetMedForm();
        await loadMeds();
      } catch (error) {
        showBanner('med-error', error.message || 'Failed to save medication reminder.');
      }
    });

    await Promise.all([loadMood(), loadMeds()]);
  }

  // =========================================================
  // 8. ANALYTICS & REPORTS (MONGODB)
  // =========================================================
  async function initAnalyticsPage() {
    const symTagsEl = $('analytics-symptom-tags');
    if (!symTagsEl) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    const dayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const renderBarChart = (containerId, bars, maxScale, pink) => {
      $(containerId).innerHTML = bars.map(({ label, displayVal, numVal }) => {
        const h = numVal > 0 ? Math.max(8, Math.min(100, Math.round((numVal / maxScale) * 100))) : 4;
        return `<div class="bar-col"><span class="bar-val">${esc(displayVal)}</span><div class="bar-rect${pink ? ' pink' : ''}" style="height:${h}%;"></div><span class="bar-label">${esc(label)}</span></div>`;
      }).join('');
    };

    const inWindow = (isoDate, today, maxDays) => {
      if (!isoDate) return false;
      const d = diffDays(isoDate, today);
      return d >= 0 && d < maxDays;
    };

    const buildBuckets = (range, today, logs, valKey, targetVal) => {
      if (range === 'Daily') {
        const rec = Number(logs.find((r) => String(r.date).slice(0, 10) === today)?.[valKey] || 0);
        return [
          { label: 'Today', displayVal: valKey === 'liters' ? rec.toFixed(1) : String(rec), numVal: rec },
          { label: 'Goal', displayVal: valKey === 'liters' ? targetVal.toFixed(1) : String(targetVal), numVal: targetVal }
        ];
      }
      if (range === 'Weekly') {
        return Array.from({ length: 7 }, (_, i) => {
          const dISO = addDaysISO(today, i - 6);
          const rec = Number(logs.find((r) => String(r.date).slice(0, 10) === dISO)?.[valKey] || 0);
          const wd = dayLetters[new Date(`${dISO}T00:00:00`).getDay()];
          return { label: wd, displayVal: valKey === 'liters' ? rec.toFixed(1) : String(rec), numVal: rec };
        });
      }
      return [0, 1, 2, 3].map((wk) => {
        const startOffset = -27 + wk * 7;
        const vals = Array.from({ length: 7 }, (_, d) => {
          const dISO = addDaysISO(today, startOffset + d);
          return Number(logs.find((r) => String(r.date).slice(0, 10) === dISO)?.[valKey] || 0);
        }).filter((v) => v > 0);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        return { label: `W${wk + 1}`, displayVal: avg.toFixed(1), numVal: avg };
      });
    };

    const loadRange = async (range) => {
      hideBanner('an-error');
      try {
        const data = await apiRequest(`/analytics/?range=${encodeURIComponent(range)}`);
        const today = data.today || todayISO();
        const maxDays = range === 'Daily' ? 1 : (range === 'Weekly' ? 7 : 30);

        $('an-cycles').textContent = data.total_cycles;
        $('an-symptoms').textContent = data.total_symptom_logs;
        const latestAct = data.summary?.today_activity || data.summary?.latest_activity;
        $('an-activity').textContent = latestAct ? latestAct.duration : '--';
        $('an-sleep').textContent = `${data.summary?.average_sleep_hours || 0} hrs`;

        $('an-hydration-subtitle').textContent = `${range} water intake (litres)`;
        $('an-sleep-subtitle').textContent = `${range} sleep duration (hours)`;
        renderBarChart('an-hydration-chart', buildBuckets(range, today, data.hydration || [], 'liters', 2.0), 2.5, false);
        renderBarChart('an-sleep-chart', buildBuckets(range, today, data.sleep || [], 'hours', 8.0), 10, true);

        const symLogs = (data.symptoms || []).filter((l) => inWindow(l.date, today, maxDays));
        const counts = {};
        symLogs.forEach((l) => (l.symptoms || []).forEach((s) => { counts[s] = (counts[s] || 0) + 1; }));
        symTagsEl.innerHTML = Object.entries(counts).map(([k, v]) => `<span class="tag-pill pink">${esc(k)} (${v})</span>`).join('');
        $('analytics-symptom-logs').innerHTML = symLogs.length
          ? symLogs.map((l) => `<div class="history-row" style="grid-template-columns:140px 1fr;"><span>${fmtDate(l.date)}</span><span>${(l.symptoms || []).map(esc).join(', ')}</span></div>`).join('')
          : `<p style="color:var(--muted);font-size:13.5px;margin:0;">No symptoms logged for the ${range.toLowerCase()} period.</p>`;

        const avgW = Number(data.summary?.average_water_liters || 0);
        if (avgW > 0) {
          $('an-suggestion-text').textContent = avgW < 2
            ? `Your ${range.toLowerCase()} average hydration (${avgW.toFixed(2)} L) is below your 2 L daily target.`
            : `Great job keeping your ${range.toLowerCase()} hydration (${avgW.toFixed(2)} L) on target!`;
        } else {
          $('an-suggestion-text').textContent = 'Start recording your cycle, hydration, sleep, and symptoms to see personalized suggestions.';
        }
      } catch (error) {
        showBanner('an-error', error.message || 'Failed to load analytics.');
      }
    };

    await loadRange('Weekly');
    bindTabs('data-range', loadRange);
    $('download-pdf-btn')?.addEventListener('click', () => window.print());
  }

  // =========================================================
  // 9. COMMUNITY FORUM (MONGODB, SAFE DOM RENDERING, COMMENTS)
  // =========================================================
  async function initCommunityPage() {
    const forumList = $('forum-posts-list');
    if (!forumList) return;
    const profile = await requireAuth(['patient', 'doctor', 'nutritionist', 'admin']);
    if (!profile) return;
    adaptForumSidebarForRole(profile.role);

    let activeFilter = 'All';
    const postForm = $('forum-post-form');
    const editIdEl = $('fp-edit-id');
    const submitBtn = $('fp-submit-btn');
    const cancelEditBtn = $('fp-cancel-edit-btn');

    const resetPostForm = () => {
      postForm.reset();
      editIdEl.value = '';
      $('forum-form-heading').textContent = 'Start a discussion';
      submitBtn.textContent = 'Publish Post';
      cancelEditBtn.classList.add('hidden');
      clearFormErrors(postForm);
    };
    cancelEditBtn?.addEventListener('click', resetPostForm);

    const buildQuery = () => {
      if (activeFilter === 'Mine') return '/forum/posts?filter=mine';
      if (activeFilter === 'Interacted') return '/forum/posts?filter=interacted';
      if (activeFilter === 'Questions' || activeFilter === 'Discussion') {
        return `/forum/posts?category=${encodeURIComponent(activeFilter)}`;
      }
      return '/forum/posts';
    };

    let postsCache = [];

    const renderPosts = () => {
      forumList.innerHTML = '';
      if (!postsCache.length) {
        const empty = document.createElement('div');
        empty.className = 'card';
        const p = document.createElement('p');
        p.style.cssText = 'color:var(--muted);margin:0;font-size:13.5px;';
        p.textContent = 'No discussions found here yet. Start a conversation!';
        empty.appendChild(p);
        forumList.appendChild(empty);
        return;
      }

      postsCache.forEach((post) => {
        const article = document.createElement('article');
        article.className = 'post-card';

        const header = document.createElement('div');
        header.className = 'post-author';
        header.textContent = `${post.author_name} (${displayRole(post.author_role)}) • ${post.category} • ${fmtDateTime(post.created_at)}`;
        if (post.moderation_status === 'Flagged') {
          const flagBadge = document.createElement('span');
          flagBadge.className = 'tag-pill pink';
          flagBadge.style.marginLeft = '8px';
          flagBadge.textContent = 'Flagged';
          header.appendChild(flagBadge);
        }

        const titleEl = document.createElement('h3');
        titleEl.className = 'post-title';
        titleEl.textContent = post.title;

        const bodyEl = document.createElement('p');
        bodyEl.className = 'post-body';
        bodyEl.textContent = post.body;

        const meta = document.createElement('div');
        meta.className = 'post-meta';

        const likeBtn = document.createElement('button');
        likeBtn.type = 'button';
        likeBtn.className = 'link-btn like-btn';
        likeBtn.dataset.likePost = post.id;
        likeBtn.textContent = `${post.liked_by_me ? '♥' : '♡'} Like (${post.like_count})`;

        const replyCount = document.createElement('span');
        replyCount.textContent = `${post.comment_count} ${post.comment_count === 1 ? 'reply' : 'replies'}`;

        meta.append(likeBtn, replyCount);

        const actions = document.createElement('div');
        actions.className = 'post-actions';
        if (post.can_edit) {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'link-btn';
          editBtn.dataset.editPost = post.id;
          editBtn.textContent = 'Edit';
          actions.appendChild(editBtn);
        }
        if (post.can_delete) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'link-btn btn-danger-link';
          delBtn.dataset.delPost = post.id;
          delBtn.textContent = 'Delete';
          actions.appendChild(delBtn);
        }
        if (actions.childNodes.length) meta.appendChild(actions);

        // Comments section
        const commentsWrap = document.createElement('div');
        commentsWrap.className = 'post-comments';
        (post.comments || []).forEach((c) => {
          const cItem = document.createElement('div');
          cItem.className = 'comment-item';
          const cMeta = document.createElement('div');
          cMeta.className = 'comment-meta';
          const who = document.createElement('span');
          who.textContent = `${c.author_name} • ${fmtDateTime(c.created_at)}`;
          cMeta.appendChild(who);
          if (c.can_delete) {
            const delC = document.createElement('button');
            delC.type = 'button';
            delC.className = 'row-delete-btn';
            delC.dataset.delComment = c.id;
            delC.dataset.postId = post.id;
            delC.textContent = 'Delete';
            cMeta.appendChild(delC);
          }
          const cBody = document.createElement('div');
          cBody.textContent = c.body;
          cItem.append(cMeta, cBody);
          commentsWrap.appendChild(cItem);
        });

        const cForm = document.createElement('form');
        cForm.className = 'comment-form';
        cForm.dataset.commentForm = post.id;
        const cInput = document.createElement('input');
        cInput.type = 'text';
        cInput.className = 'input';
        cInput.placeholder = 'Write a reply...';
        cInput.maxLength = 1000;
        const cBtn = document.createElement('button');
        cBtn.type = 'submit';
        cBtn.className = 'btn btn-soft btn-sm';
        cBtn.textContent = 'Reply';
        cForm.append(cInput, cBtn);
        commentsWrap.appendChild(cForm);

        article.append(header, titleEl, bodyEl, meta, commentsWrap);
        forumList.appendChild(article);
      });
    };

    const loadPosts = async () => {
      hideBanner('forum-error');
      try {
        postsCache = await apiRequest(buildQuery());
        renderPosts();
      } catch (error) {
        showBanner('forum-error', error.message || 'Unable to load forum posts.');
      }
    };

    await loadPosts();
    bindTabs('data-forum-filter', (f) => {
      activeFilter = f;
      loadPosts();
    });

    forumList.addEventListener('click', async (e) => {
      const likeBtn = e.target.closest('[data-like-post]');
      const editBtn = e.target.closest('[data-edit-post]');
      const delBtn = e.target.closest('[data-del-post]');
      const delCBtn = e.target.closest('[data-del-comment]');

      hideBanner('forum-error');
      hideBanner('forum-success');

      try {
        if (likeBtn) {
          await apiRequest(`/forum/posts/${likeBtn.dataset.likePost}/like`, { method: 'POST' });
          await loadPosts();
        } else if (editBtn) {
          const post = postsCache.find((p) => p.id === editBtn.dataset.editPost);
          if (!post) return;
          editIdEl.value = post.id;
          $('fp-cat').value = post.category;
          $('fp-title').value = post.title;
          $('fp-body').value = post.body;
          $('forum-form-heading').textContent = 'Edit discussion';
          submitBtn.textContent = 'Update Post';
          cancelEditBtn.classList.remove('hidden');
          $('fp-title').focus();
        } else if (delBtn) {
          await apiRequest(`/forum/posts/${delBtn.dataset.delPost}`, { method: 'DELETE' });
          showBanner('forum-success', 'Post deleted.');
          await loadPosts();
        } else if (delCBtn) {
          await apiRequest(`/forum/posts/${delCBtn.dataset.postId}/comments/${delCBtn.dataset.delComment}`, { method: 'DELETE' });
          await loadPosts();
        }
      } catch (error) {
        showBanner('forum-error', error.message || 'Action failed.');
      }
    });

    forumList.addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-comment-form]');
      if (!form) return;
      e.preventDefault();
      hideBanner('forum-error');
      const input = form.querySelector('input');
      const text = input.value.trim();
      if (!text) return;

      try {
        await apiRequest(`/forum/posts/${form.dataset.commentForm}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body: text })
        });
        await loadPosts();
      } catch (error) {
        showBanner('forum-error', error.message || 'Failed to add reply.');
      }
    });

    postForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('forum-error');
      hideBanner('forum-success');
      const titleEl = $('fp-title');
      const bodyEl = $('fp-body');
      const title = titleEl.value.trim();
      const body = bodyEl.value.trim();
      const bad = [
        showErr('err-fp-title', titleEl, title.length < 3 ? 'Post title must be at least 3 characters.' : ''),
        showErr('err-fp-body', bodyEl, body.length < 3 ? 'Message must be at least 3 characters.' : '')
      ].some(Boolean);
      if (bad) return;

      try {
        const payload = { category: $('fp-cat').value, title, body };
        if (editIdEl.value) {
          await apiRequest(`/forum/posts/${editIdEl.value}`, { method: 'PUT', body: JSON.stringify(payload) });
          showBanner('forum-success', 'Post updated in MongoDB.');
        } else {
          await apiRequest('/forum/posts', { method: 'POST', body: JSON.stringify(payload) });
          showBanner('forum-success', 'Post published to MongoDB.');
        }
        resetPostForm();
        await loadPosts();
      } catch (error) {
        showBanner('forum-error', error.message || 'Failed to save post.');
      }
    });
  }

  // =========================================================
  // 10. FIND PROFESSIONALS & PATIENT BOOKINGS (MONGODB)
  // =========================================================
  async function initProfessionalsPage() {
    const bookingForm = $('booking-form');
    if (!bookingForm) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    const dateEl = $('book-date');
    const today = todayISO();
    dateEl.min = today;
    dateEl.value = today;

    let professionals = [];
    let activeFilter = 'All';
    let selectedPro = null;

    const renderPros = () => {
      const list = professionals.filter((p) => activeFilter === 'All' || p.type === activeFilter);
      $('pro-cards-grid').innerHTML = list.length
        ? list.map((p) => {
          const isSel = selectedPro && selectedPro.id === p.id;
          return `<div class="pro-card ${isSel ? 'selected' : ''}" data-pro-id="${esc(p.id)}">
            <div class="pro-badge ${p.type === 'Nutritionist' ? 'nutri' : ''}">${esc(p.initials || (p.type === 'Nutritionist' ? 'NT' : 'DR'))}</div>
            <h3 style="margin:0 0 4px;font-size:17px;color:var(--heading);">${esc(p.name)}</h3>
            <div style="font-size:12.5px;color:var(--muted);">${esc(p.specialty)}</div>
            <div style="font-size:12.5px;color:var(--text);margin:3px 0 6px;">${esc(p.focus)}</div>
            ${p.availability ? `<div style="font-size:11.5px;color:var(--muted);margin-bottom:6px;">${esc(p.availability)}</div>` : ''}
            <div style="font-size:13px;font-weight:700;color:var(--primary-deep);margin-bottom:10px;">Consultation fee: &#8377;${esc(p.fee)}</div>
            <button type="button" class="btn btn-outline btn-sm select-pro-btn">${isSel ? '✓ Selected' : `Connect with ${esc(p.type)}`}</button>
          </div>`;
        }).join('')
        : `<p style="color:var(--muted);font-size:13.5px;margin:0;">No active ${activeFilter.toLowerCase()} profiles found.</p>`;
    };

    const loadConsultations = async () => {
      try {
        const items = await apiRequest('/consultations/my');
        [['Doctor', 'doctor-consultations-list', ''], ['Nutritionist', 'nutritionist-consultations-list', ' pink']].forEach(([type, listId, cls]) => {
          const filtered = items.filter((c) => c.professional_type === type);
          $(listId).innerHTML = filtered.length
            ? filtered.map((c) => `<div class="consult-row${cls}">
              <span>${esc(c.professional_name)} &bull; ${fmtDate(c.date)} &bull; ${esc(c.time)} &bull; <small>${esc(c.payment_mode || 'DEMO')}</small></span>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="tag-pill${c.status === 'Cancelled' ? ' pink' : cls}">${esc(c.status)}</span>
                ${c.status !== 'Cancelled' && c.status !== 'Completed' ? `<button type="button" class="row-delete-btn" data-cancel-booking="${esc(c.id)}">Cancel</button>` : ''}
              </div>
            </div>`).join('')
            : `<p style="color:var(--muted);font-size:13px;margin:8px 0 0;">No ${type.toLowerCase()} consultations booked yet.</p>`;
        });
      } catch (error) {
        showBanner('booking-error', error.message || 'Unable to load consultation history.');
      }
    };

    const loadPros = async () => {
      try {
        professionals = await apiRequest('/professionals/');
        renderPros();
      } catch (error) {
        showBanner('booking-error', error.message || 'Unable to load professionals.');
      }
    };

    await Promise.all([loadPros(), loadConsultations()]);
    bindTabs('data-pro-filter', (f) => {
      activeFilter = f;
      renderPros();
    });

    $('pro-cards-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.pro-card');
      const pro = card && professionals.find((p) => p.id === card.dataset.proId);
      if (!pro) return;
      selectedPro = pro;
      $('selected-pro-id').value = pro.id;
      $('selected-pro-label').innerHTML = `Selected professional: <strong>${esc(pro.name)}</strong> (${esc(pro.type)})`;
      showErr('err-booking-pro', null, '');
      renderPros();
    });

    document.querySelector('.main-area')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-cancel-booking]');
      if (!btn) return;
      hideBanner('booking-error');
      hideBanner('booking-success');
      try {
        await apiRequest(`/consultations/${btn.dataset.cancelBooking}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Cancelled' })
        });
        showBanner('booking-success', 'Consultation cancelled.');
        await loadConsultations();
      } catch (error) {
        showBanner('booking-error', error.message || 'Failed to cancel consultation.');
      }
    });

    bookingForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = [
        showErr('err-booking-pro', null, !selectedPro ? 'Please select a professional first.' : ''),
        showErr('err-booking-date', dateEl, !dateEl.value ? 'Select a preferred date.' : (dateEl.value < todayISO() ? 'Date cannot be in the past.' : ''))
      ].some(Boolean);
      if (bad) return;

      const pending = {
        professional_id: selectedPro.id,
        name: selectedPro.name,
        type: selectedPro.type,
        fee: selectedPro.fee,
        date: dateEl.value,
        time: $('book-time').value,
        notes: $('book-notes')?.value.trim() || ''
      };
      localStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(pending));
      window.location.href = 'payment.html';
    });
  }

  // =========================================================
  // 11. DEMO PAYMENT & MONGODB BOOKING CONFIRMATION
  // =========================================================
  async function initPaymentPage() {
    const paymentForm = $('payment-form');
    if (!paymentForm) return;
    const profile = await requireAuth(['patient']);
    if (!profile) return;

    let pending = null;
    try {
      pending = JSON.parse(localStorage.getItem(PENDING_BOOKING_KEY) || 'null');
    } catch {
      pending = null;
    }

    if (!pending || !pending.professional_id) {
      $('payment-empty-state').classList.remove('hidden');
      $('payment-workspace').classList.add('hidden');
      return;
    }

    const badge = $('pay-pro-badge');
    const isNutri = pending.type === 'Nutritionist';
    badge.textContent = isNutri ? 'NT' : 'DR';
    badge.classList.toggle('nutri', isNutri);
    $('pay-pro-name').textContent = pending.name;
    $('pay-pro-type').textContent = pending.type;
    $('pay-date').textContent = fmtDate(pending.date);
    $('pay-time').textContent = pending.time;
    $('pay-fee').innerHTML = `&#8377;${esc(pending.fee)}`;
    $('pay-total').innerHTML = `&#8377;${esc(pending.fee)}`;
    $('pay-submit-btn').innerHTML = `Confirm Demo Payment (&#8377;${esc(pending.fee)})`;

    const panels = {
      Card: $('pay-panel-card'),
      UPI: $('pay-panel-upi'),
      NetBanking: $('pay-panel-netbanking')
    };
    bindTabs('data-pay-method', (method) => {
      $('pay-method-input').value = method;
      Object.entries(panels).forEach(([k, el]) => el.classList.toggle('hidden', k !== method));
    });

    paymentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('payment-error');
      hideBanner('payment-success');

      const submitBtn = $('pay-submit-btn');
      submitBtn.disabled = true;

      try {
        const booking = await apiRequest('/consultations/', {
          method: 'POST',
          body: JSON.stringify({
            professional_id: pending.professional_id,
            date: pending.date,
            time: pending.time,
            payment_method: $('pay-method-input').value,
            notes: pending.notes || null
          })
        });

        localStorage.removeItem(PENDING_BOOKING_KEY);
        const statusPill = $('pay-status-pill');
        statusPill.textContent = 'Confirmed (Demo)';
        statusPill.style.background = '#dff5e8';
        statusPill.style.color = '#1f5c3e';
        submitBtn.textContent = 'Demo Booking Saved';

        showBanner('payment-success', `Demo booking saved in MongoDB (Ref: ${booking.demo_reference}). No real payment was charged and no email was sent.`);

        $('booking-email-body').innerHTML = `
          <div><strong>Preview To:</strong> ${esc(profile.email)}</div>
          <div><strong>Demo Reference:</strong> <code>${esc(booking.demo_reference)}</code></div>
          <div style="margin-top:6px;">
            Simulated preview for <strong>${esc(profile.name)}</strong>: your ${esc(booking.professional_type)} consultation with <strong>${esc(booking.professional_name)}</strong> is booked for <strong>${esc(fmtDate(booking.date))}</strong> at <strong>${esc(booking.time)}</strong> (Amount: &#8377;${esc(booking.fee)} via ${esc(booking.payment_method)} DEMO). No real email was sent.
          </div>
        `;
        $('booking-email-card').classList.remove('hidden');
      } catch (error) {
        submitBtn.disabled = false;
        showBanner('payment-error', error.message || 'Failed to save consultation booking.');
      }
    });
  }

  // =========================================================
  // 12. PROFESSIONAL DASHBOARD (DOCTOR / NUTRITIONIST)
  // =========================================================
  async function initProfessionalDashboard() {
    if (!$('pro-panel-consultations')) return;
    const profile = await requireAuth(['doctor', 'nutritionist']);
    if (!profile) return;

    $('pro-dash-name').textContent = profile.name;
    $('pro-role-badge').textContent = displayRole(profile.role);

    bindTabs('data-pro-tab', (tab) => {
      $('pro-panel-consultations').classList.toggle('hidden', tab !== 'consultations');
      $('pro-panel-profile').classList.toggle('hidden', tab !== 'profile');
    });

    const loadAll = async () => {
      hideBanner('pro-error');
      try {
        const [proDoc, consults] = await Promise.all([
          apiRequest('/professionals/me'),
          apiRequest('/consultations/assigned')
        ]);

        $('prof-specialty').value = proDoc.specialty || '';
        $('prof-focus').value = proDoc.focus || '';
        $('prof-availability').value = proDoc.availability || '';
        $('prof-bio').value = proDoc.bio || '';
        $('prof-fee').value = proDoc.fee || '';
        $('pro-kpi-fee').innerHTML = `&#8377;${esc(proDoc.fee || 0)}`;
        $('pro-dash-subtitle').textContent = `${proDoc.specialty || displayRole(profile.role)} • ${proDoc.availability || 'By appointment'}`;

        const upcoming = consults.filter((c) => c.status === 'Pending' || c.status === 'Confirmed').length;
        const completed = consults.filter((c) => c.status === 'Completed').length;
        $('pro-kpi-total').textContent = consults.length;
        $('pro-kpi-upcoming').textContent = upcoming;
        $('pro-kpi-completed').textContent = completed;

        const wrap = $('pro-consults-table-wrap');
        wrap.innerHTML = consults.length
          ? `<table class="admin-table"><thead><tr><th>Patient</th><th>Date &amp; Time</th><th>Notes</th><th>Payment</th><th>Status</th></tr></thead><tbody>${consults.map((c) => `
            <tr>
              <td><strong>${esc(c.patient_name)}</strong><br/><small style="color:var(--muted);">${esc(c.patient_email)}</small></td>
              <td>${fmtDate(c.date)}<br/><small>${esc(c.time)}</small></td>
              <td>${esc(c.notes || '—')}</td>
              <td><span class="tag-pill">${esc(c.payment_mode || 'DEMO')}</span></td>
              <td>
                <select class="status-select" data-booking-status="${esc(c.id)}">
                  ${['Pending', 'Confirmed', 'Completed', 'Cancelled'].map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </td>
            </tr>`).join('')}</tbody></table>`
          : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No consultation requests assigned to you yet.</p>';
      } catch (error) {
        showBanner('pro-error', error.message || 'Failed to load professional dashboard.');
      }
    };

    await loadAll();

    $('pro-consults-table-wrap').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-booking-status]');
      if (!sel) return;
      hideBanner('pro-error');
      hideBanner('pro-success');
      try {
        await apiRequest(`/consultations/${sel.dataset.bookingStatus}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value })
        });
        showBanner('pro-success', `Consultation status updated to ${sel.value}.`);
        await loadAll();
      } catch (error) {
        showBanner('pro-error', error.message || 'Failed to update consultation status.');
      }
    });

    $('pro-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('pro-error');
      hideBanner('pro-success');
      const specEl = $('prof-specialty');
      const focusEl = $('prof-focus');
      const feeEl = $('prof-fee');
      const fee = Number(feeEl.value);

      const bad = [
        showErr('err-prof-specialty', specEl, specEl.value.trim().length < 2 ? 'Specialty is required.' : ''),
        showErr('err-prof-focus', focusEl, focusEl.value.trim().length < 2 ? 'Focus area is required.' : ''),
        showErr('err-prof-fee', feeEl, Number.isNaN(fee) || fee <= 0 || fee > 50000 ? 'Fee must be ₹1 – ₹50,000.' : '')
      ].some(Boolean);
      if (bad) return;

      try {
        await apiRequest('/professionals/me', {
          method: 'PUT',
          body: JSON.stringify({
            specialty: specEl.value.trim(),
            focus: focusEl.value.trim(),
            availability: $('prof-availability').value.trim(),
            bio: $('prof-bio').value.trim(),
            fee
          })
        });
        showBanner('pro-success', 'Professional profile updated in MongoDB.');
        await loadAll();
      } catch (error) {
        showBanner('pro-error', error.message || 'Failed to update profile.');
      }
    });
  }

  // =========================================================
  // 13. ADMIN DASHBOARD (MONGODB, AUDIT LOGS, NO DEFAULT PASSWORDS)
  // =========================================================
  async function initAdminDashboard() {
    if (!$('admin-panel-overview')) return;
    const profile = await requireAuth(['admin']);
    if (!profile) return;

    bindTabs('data-admin-tab', (tab) => {
      ['overview', 'users', 'professionals', 'consultations', 'forum', 'audit'].forEach((t) => {
        $(`admin-panel-${t}`).classList.toggle('hidden', t !== tab);
      });
    });

    let usersCache = [];
    let prosCache = [];
    let postsCache = [];

    const loadStats = async () => {
      const s = await apiRequest('/admin/stats');
      $('adm-users').textContent = s.total_users;
      $('adm-pros').textContent = s.active_professionals;
      $('adm-posts').textContent = s.total_posts;
      $('adm-flagged').textContent = s.flagged_posts;
    };

    const loadUsers = async () => {
      usersCache = await apiRequest('/admin/users');
      $('adm-users-table-wrap').innerHTML = usersCache.length
        ? `<table class="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>${usersCache.map((u) => {
          const isDisabled = u.status === 'Disabled';
          return `<tr>
            <td>${esc(u.name)}</td>
            <td>${esc(u.email)}</td>
            <td>${esc(displayRole(u.role))}</td>
            <td><span class="tag-pill ${isDisabled ? 'pink' : ''}">${esc(u.status || 'Active')}</span></td>
            <td style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-soft btn-sm" data-edit-user="${esc(u.id)}">Update</button>
              <button type="button" class="link-btn" style="color:${isDisabled ? 'var(--primary)' : 'var(--danger)'};" data-toggle-user="${esc(u.id)}" data-next-status="${isDisabled ? 'Active' : 'Disabled'}">${isDisabled ? 'Enable' : 'Disable'}</button>
            </td>
          </tr>`;
        }).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No users found.</p>';
    };

    const loadPros = async () => {
      prosCache = await apiRequest('/admin/professionals');
      $('adm-pros-table-wrap').innerHTML = prosCache.length
        ? `<table class="admin-table"><thead><tr><th>Name</th><th>Type</th><th>Specialty</th><th>Fee</th><th>Active</th><th>Actions</th></tr></thead><tbody>${prosCache.map((p) => `
          <tr>
            <td>${esc(p.name)}</td>
            <td>${esc(p.type)}</td>
            <td>${esc(p.specialty)}</td>
            <td>&#8377;${esc(p.fee)}</td>
            <td><span class="tag-pill ${p.is_active === false ? 'pink' : ''}">${p.is_active === false ? 'Inactive' : 'Active'}</span></td>
            <td style="display:flex;gap:8px;">
              <button type="button" class="btn btn-soft btn-sm" data-edit-pro="${esc(p.id)}">Update</button>
              <button type="button" class="link-btn btn-danger-link" data-del-pro="${esc(p.id)}">Delete</button>
            </td>
          </tr>`).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No professionals found.</p>';
    };

    const loadConsults = async () => {
      const items = await apiRequest('/admin/consultations');
      $('adm-consults-table-wrap').innerHTML = items.length
        ? `<table class="admin-table"><thead><tr><th>Patient</th><th>Professional</th><th>Date</th><th>Fee</th><th>Payment</th><th>Status</th></tr></thead><tbody>${items.map((c) => `
          <tr>
            <td>${esc(c.patient_name)}<br/><small style="color:var(--muted);">${esc(c.patient_email)}</small></td>
            <td>${esc(c.professional_name)}<br/><small style="color:var(--muted);">${esc(c.professional_type)}</small></td>
            <td>${fmtDate(c.date)}<br/><small>${esc(c.time)}</small></td>
            <td>&#8377;${esc(c.fee)}</td>
            <td><span class="tag-pill">${esc(c.payment_mode || 'DEMO')}</span></td>
            <td>
              <select class="status-select" data-admin-booking-status="${esc(c.id)}">
                ${['Pending', 'Confirmed', 'Completed', 'Cancelled'].map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </td>
          </tr>`).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No consultation bookings yet.</p>';
    };

    const loadForum = async () => {
      postsCache = await apiRequest('/forum/posts');
      $('adm-forum-table-wrap').innerHTML = postsCache.length
        ? `<table class="admin-table"><thead><tr><th>Author</th><th>Category</th><th>Title</th><th>Likes / Replies</th><th>Status</th><th>Actions</th></tr></thead><tbody>${postsCache.map((p) => {
          const flagged = p.moderation_status === 'Flagged';
          return `<tr>
            <td>${esc(p.author_name)}</td>
            <td>${esc(p.category)}</td>
            <td>${esc(p.title)}</td>
            <td>${p.like_count} / ${p.comment_count}</td>
            <td><span class="tag-pill ${flagged ? 'pink' : ''}">${esc(p.moderation_status)}</span></td>
            <td style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-soft btn-sm" data-edit-post="${esc(p.id)}">Update</button>
              <button type="button" class="btn btn-outline btn-sm" data-mod-post="${esc(p.id)}" data-next-mod="${flagged ? 'Approved' : 'Flagged'}">${flagged ? 'Approve' : 'Flag'}</button>
              <button type="button" class="link-btn btn-danger-link" data-del-post="${esc(p.id)}">Delete</button>
            </td>
          </tr>`;
        }).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No forum posts available.</p>';
    };

    const loadAudit = async () => {
      const logs = await apiRequest('/admin/audit-logs');
      $('adm-audit-table-wrap').innerHTML = logs.length
        ? `<table class="admin-table"><thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead><tbody>${logs.map((l) => `
          <tr>
            <td>${esc(fmtDateTime(l.created_at))}</td>
            <td>${esc(l.admin_email)}</td>
            <td><span class="tag-pill">${esc(l.action)}</span></td>
            <td>${esc(l.details)}</td>
          </tr>`).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No audit log entries yet.</p>';
    };

    const refreshAll = async () => {
      hideBanner('admin-error');
      try {
        await Promise.all([loadStats(), loadUsers(), loadPros(), loadConsults(), loadForum(), loadAudit()]);
      } catch (error) {
        showBanner('admin-error', error.message || 'Failed to load administrator data.');
      }
    };

    await refreshAll();

    // Users form
    const userForm = $('adm-user-form');
    $('adm-add-user-toggle').addEventListener('click', () => {
      userForm.reset();
      clearFormErrors(userForm);
      $('adm-user-edit-id').value = '';
      $('adm-user-form-title').textContent = 'Add User';
      $('adm-u-password').placeholder = 'Password (min 8 chars, required)';
      userForm.classList.remove('hidden');
    });
    $('adm-user-cancel').addEventListener('click', () => userForm.classList.add('hidden'));

    userForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('admin-error');
      hideBanner('admin-success');
      const editId = $('adm-user-edit-id').value;
      const nameEl = $('adm-u-name');
      const emailEl = $('adm-u-email');
      const passEl = $('adm-u-password');
      const bad = [
        showErr('err-adm-u-name', nameEl, nameEl.value.trim().length < 2 ? 'Name required.' : ''),
        showErr('err-adm-u-email', emailEl, !EMAIL_RE.test(emailEl.value.trim()) ? 'Valid email required.' : ''),
        showErr('err-adm-u-password', passEl, !editId && passEl.value.length < 8 ? 'Min 8 char password required.' : (passEl.value && passEl.value.length < 8 ? 'Min 8 chars.' : ''))
      ].some(Boolean);
      if (bad) return;

      try {
        if (editId) {
          const payload = {
            name: nameEl.value.trim(),
            email: emailEl.value.trim(),
            role: $('adm-u-role').value,
            status: $('adm-u-status').value
          };
          if (passEl.value) payload.new_password = passEl.value;
          await apiRequest(`/admin/users/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
          showBanner('admin-success', 'User updated.');
        } else {
          await apiRequest('/admin/users', {
            method: 'POST',
            body: JSON.stringify({
              name: nameEl.value.trim(),
              email: emailEl.value.trim(),
              password: passEl.value,
              role: $('adm-u-role').value,
              status: $('adm-u-status').value
            })
          });
          showBanner('admin-success', 'User created.');
        }
        userForm.classList.add('hidden');
        await refreshAll();
      } catch (error) {
        showBanner('admin-error', error.message || 'Failed to save user.');
      }
    });

    $('adm-users-table-wrap').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-user]');
      const toggleBtn = e.target.closest('[data-toggle-user]');
      hideBanner('admin-error');
      hideBanner('admin-success');
      if (editBtn) {
        const u = usersCache.find((x) => x.id === editBtn.dataset.editUser);
        if (!u) return;
        clearFormErrors(userForm);
        $('adm-user-edit-id').value = u.id;
        $('adm-user-form-title').textContent = 'Update User';
        $('adm-u-name').value = u.name;
        $('adm-u-email').value = u.email;
        $('adm-u-password').value = '';
        $('adm-u-password').placeholder = 'New password (leave blank to keep)';
        $('adm-u-role').value = u.role;
        $('adm-u-status').value = u.status || 'Active';
        userForm.classList.remove('hidden');
      } else if (toggleBtn) {
        try {
          await apiRequest(`/admin/users/${toggleBtn.dataset.toggleUser}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: toggleBtn.dataset.nextStatus })
          });
          showBanner('admin-success', `Account set to ${toggleBtn.dataset.nextStatus}.`);
          await refreshAll();
        } catch (error) {
          showBanner('admin-error', error.message || 'Failed to change user status.');
        }
      }
    });

    // Professionals form
    const proForm = $('adm-pro-form');
    $('adm-add-pro-toggle').addEventListener('click', () => {
      proForm.reset();
      clearFormErrors(proForm);
      $('adm-pro-edit-id').value = '';
      $('adm-pro-form-title').textContent = 'Add Professional';
      $('adm-p-active').checked = true;
      proForm.classList.remove('hidden');
    });
    $('adm-pro-cancel').addEventListener('click', () => proForm.classList.add('hidden'));

    proForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('admin-error');
      hideBanner('admin-success');
      const editId = $('adm-pro-edit-id').value;
      const nameEl = $('adm-p-name');
      const specEl = $('adm-p-spec');
      const focusEl = $('adm-p-focus');
      const feeEl = $('adm-p-fee');
      const fee = Number(feeEl.value);
      const bad = [
        showErr('err-adm-p-name', nameEl, nameEl.value.trim().length < 2 ? 'Name required.' : ''),
        showErr('err-adm-p-spec', specEl, specEl.value.trim().length < 2 ? 'Specialty required.' : ''),
        showErr('err-adm-p-focus', focusEl, focusEl.value.trim().length < 2 ? 'Focus required.' : ''),
        showErr('err-adm-p-fee', feeEl, Number.isNaN(fee) || fee <= 0 || fee > 50000 ? 'Fee ₹1–₹50,000.' : '')
      ].some(Boolean);
      if (bad) return;

      const payload = {
        name: nameEl.value.trim(),
        type: $('adm-p-type').value,
        specialty: specEl.value.trim(),
        focus: focusEl.value.trim(),
        fee,
        availability: $('adm-p-avail').value.trim(),
        bio: $('adm-p-bio').value.trim(),
        is_active: $('adm-p-active').checked
      };

      try {
        if (editId) {
          await apiRequest(`/admin/professionals/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
          showBanner('admin-success', 'Professional updated.');
        } else {
          await apiRequest('/admin/professionals', { method: 'POST', body: JSON.stringify(payload) });
          showBanner('admin-success', 'Professional added.');
        }
        proForm.classList.add('hidden');
        await refreshAll();
      } catch (error) {
        showBanner('admin-error', error.message || 'Failed to save professional.');
      }
    });

    $('adm-pros-table-wrap').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-pro]');
      const delBtn = e.target.closest('[data-del-pro]');
      hideBanner('admin-error');
      hideBanner('admin-success');
      if (editBtn) {
        const p = prosCache.find((x) => x.id === editBtn.dataset.editPro);
        if (!p) return;
        clearFormErrors(proForm);
        $('adm-pro-edit-id').value = p.id;
        $('adm-pro-form-title').textContent = 'Update Professional';
        $('adm-p-name').value = p.name;
        $('adm-p-type').value = p.type;
        $('adm-p-spec').value = p.specialty;
        $('adm-p-focus').value = p.focus;
        $('adm-p-fee').value = p.fee;
        $('adm-p-avail').value = p.availability || '';
        $('adm-p-bio').value = p.bio || '';
        $('adm-p-active').checked = p.is_active !== false;
        proForm.classList.remove('hidden');
      } else if (delBtn) {
        try {
          await apiRequest(`/admin/professionals/${delBtn.dataset.delPro}`, { method: 'DELETE' });
          showBanner('admin-success', 'Professional deleted.');
          await refreshAll();
        } catch (error) {
          showBanner('admin-error', error.message || 'Failed to delete professional.');
        }
      }
    });

    // Consultations status update
    $('adm-consults-table-wrap').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-admin-booking-status]');
      if (!sel) return;
      hideBanner('admin-error');
      hideBanner('admin-success');
      try {
        await apiRequest(`/consultations/${sel.dataset.adminBookingStatus}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value })
        });
        showBanner('admin-success', `Consultation status updated to ${sel.value}.`);
        await refreshAll();
      } catch (error) {
        showBanner('admin-error', error.message || 'Failed to update consultation.');
      }
    });

    // Forum moderation form & actions
    const postForm = $('adm-post-form');
    $('adm-add-post-toggle').addEventListener('click', () => {
      postForm.reset();
      clearFormErrors(postForm);
      $('adm-post-edit-id').value = '';
      $('adm-post-form-title').textContent = 'Add Forum Post';
      postForm.classList.remove('hidden');
    });
    $('adm-post-cancel').addEventListener('click', () => postForm.classList.add('hidden'));

    postForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner('admin-error');
      hideBanner('admin-success');
      const editId = $('adm-post-edit-id').value;
      const titleEl = $('adm-f-title');
      const bodyEl = $('adm-f-body');
      const bad = [
        showErr('err-adm-f-title', titleEl, titleEl.value.trim().length < 3 ? 'Min 3 chars.' : ''),
        showErr('err-adm-f-body', bodyEl, bodyEl.value.trim().length < 3 ? 'Min 3 chars.' : '')
      ].some(Boolean);
      if (bad) return;

      const payload = { category: $('adm-f-cat').value, title: titleEl.value.trim(), body: bodyEl.value.trim() };
      try {
        if (editId) {
          await apiRequest(`/forum/posts/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
          showBanner('admin-success', 'Forum post updated.');
        } else {
          await apiRequest('/forum/posts', { method: 'POST', body: JSON.stringify(payload) });
          showBanner('admin-success', 'Forum post created.');
        }
        postForm.classList.add('hidden');
        await refreshAll();
      } catch (error) {
        showBanner('admin-error', error.message || 'Failed to save forum post.');
      }
    });

    $('adm-forum-table-wrap').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-post]');
      const modBtn = e.target.closest('[data-mod-post]');
      const delBtn = e.target.closest('[data-del-post]');
      hideBanner('admin-error');
      hideBanner('admin-success');
      if (editBtn) {
        const p = postsCache.find((x) => x.id === editBtn.dataset.editPost);
        if (!p) return;
        clearFormErrors(postForm);
        $('adm-post-edit-id').value = p.id;
        $('adm-post-form-title').textContent = 'Update Forum Post';
        $('adm-f-cat').value = p.category;
        $('adm-f-title').value = p.title;
        $('adm-f-body').value = p.body;
        postForm.classList.remove('hidden');
      } else if (modBtn) {
        try {
          await apiRequest(`/forum/posts/${modBtn.dataset.modPost}/moderate`, {
            method: 'PATCH',
            body: JSON.stringify({ moderation_status: modBtn.dataset.nextMod })
          });
          showBanner('admin-success', `Post marked ${modBtn.dataset.nextMod}.`);
          await refreshAll();
        } catch (error) {
          showBanner('admin-error', error.message || 'Moderation action failed.');
        }
      } else if (delBtn) {
        try {
          await apiRequest(`/forum/posts/${delBtn.dataset.delPost}`, { method: 'DELETE' });
          showBanner('admin-success', 'Forum post deleted.');
          await refreshAll();
        } catch (error) {
          showBanner('admin-error', error.message || 'Delete failed.');
        }
      }
    });
  }

  // Boot current page module
  initSignupPage();
  initLoginPage();
  initDashboardPage();
  initCyclePage();
  initSymptomsPage();
  initWellnessPage();
  initMoodMedicationPage();
  initAnalyticsPage();
  initCommunityPage();
  initProfessionalsPage();
  initPaymentPage();
  initProfessionalDashboard();
  initAdminDashboard();
})();
