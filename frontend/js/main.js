(function () {
  const KEY = 'pcos_tracker_data_v4';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const $ = (id) => document.getElementById(id);

  const emptyUserData = () => ({
    cycles: [],
    symptomLogs: [],
    activity: null,
    meals: null,
    hydration: null,
    hydrationLogs: [],
    sleep: null,
    sleepLogs: [],
    moodStress: null,
    medications: [],
    consultations: [],
    pendingBooking: null,
    drafts: {}
  });

  const defaults = {
    users: [],
    currentUser: null,
    userRecords: {},
    professionals: [
      { id: 'pro-1', initials: 'DR', name: 'Dr. Priya Sharma', type: 'Doctor', specialty: 'Gynaecologist', focus: "PCOS & women's health", fee: 800 },
      { id: 'pro-2', initials: 'NT', name: 'Ms. Ananya Desai', type: 'Nutritionist', specialty: 'Clinical Nutritionist', focus: 'PCOS nutrition & meal planning', fee: 600 }
    ],
    forumPosts: [
      { id: 'fp-1', author: 'Aarohi', category: 'Questions', title: 'How do you stay consistent with daily tracking?', body: 'I am trying to build a simple routine for recording sleep, hydration and activity. What works for you?', likes: 12, likedBy: [], replies: 12, flagged: false },
      { id: 'fp-2', author: 'Mira', category: 'Discussion', title: 'Sharing my weekly wellness routine', body: 'I started using reminders for water and sleep logging. It has helped me stay more consistent with my records.', likes: 8, likedBy: [], replies: 8, flagged: false },
      { id: 'fp-3', author: 'Sana', category: 'Questions', title: 'Any tips for organizing meal records?', body: 'Looking for easy ways to keep track of meals and food patterns during a busy week.', likes: 5, likedBy: [], replies: 5, flagged: false }
    ]
  };

  function getStore() {
    try {
      const raw = localStorage.getItem(KEY);
      const data = raw ? Object.assign(structuredClone(defaults), JSON.parse(raw)) : structuredClone(defaults);
      data.userRecords ||= {};
      if (!Array.isArray(data.professionals) || !data.professionals.length) {
        data.professionals = structuredClone(defaults.professionals);
      }
      return data;
    } catch {
      return structuredClone(defaults);
    }
  }

  function saveStore(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  }

  const store = getStore();
  const userKey = () => (store.currentUser?.email || 'guest').toLowerCase();
  const getUserData = () => {
    const k = userKey();
    if (!store.userRecords[k] || typeof store.userRecords[k] !== 'object') {
      store.userRecords[k] = emptyUserData();
    } else {
      const base = emptyUserData();
      Object.keys(base).forEach((key) => {
        if (store.userRecords[k][key] === undefined) store.userRecords[k][key] = base[key];
      });
    }
    return store.userRecords[k];
  };

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysISO(baseISO, delta) {
    const d = new Date(baseISO + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function diffDays(olderISO, newerISO) {
    const a = new Date(olderISO + 'T00:00:00'), b = new Date(newerISO + 'T00:00:00');
    return Math.round((b - a) / 86400000);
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

  function bindCardAutoSave(form, onAutoSave) {
    const card = form.closest('.card') || form;
    let dirty = false;
    card.addEventListener('input', () => { dirty = true; });
    card.addEventListener('change', () => { dirty = true; });
    const flush = () => {
      if (!dirty) return;
      dirty = false;
      onAutoSave();
    };
    card.addEventListener('focusout', (e) => {
      if (e.relatedTarget && card.contains(e.relatedTarget)) return;
      setTimeout(() => {
        if (!card.contains(document.activeElement)) flush();
      }, 0);
    });
    window.addEventListener('pagehide', flush);
    return { resetDirty: () => { dirty = false; } };
  }

  function fmtDate(iso) {
    if (!iso) return 'Ongoing';
    const d = new Date(iso + 'T00:00:00');
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function fmtTime(t) {
    if (!t || !t.includes(':')) return t;
    const [h, m] = t.split(':').map(Number);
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

  function nameFromEmail(email) {
    const part = String(email).split('@')[0].replace(/[._-]+/g, ' ').trim();
    return part ? part.replace(/\b\w/g, (c) => c.toUpperCase()) : 'User';
  }

  // Topbar user display & session-only logout
  document.querySelectorAll('#topbar-user-name, #dash-user-name').forEach((el) => {
    el.textContent = store.currentUser?.name || ($('admin-panel-overview') ? 'Admin' : 'User');
  });

  document.querySelectorAll('a[href="login.html"]').forEach((link) => {
    if (link.id === 'logout-link' || /logout/i.test(link.textContent)) {
      link.addEventListener('click', () => {
        store.currentUser = null;
        saveStore(store);
      });
    }
  });

  // Password show / hide toggle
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

  // 1. SIGN UP
  const signupForm = $('signup-form');
  if (signupForm) {
    signupForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameEl = $('su-name'), emailEl = $('su-email'), passEl = $('su-pass'), confEl = $('su-confirm');
      const email = emailEl.value.trim();
      const role = signupForm.querySelector('input[name="role"]:checked')?.value || '';
      const duplicate = email && store.users.some((u) => u.email.toLowerCase() === email.toLowerCase());

      const bad = [
        showErr('err-su-name', nameEl, !nameEl.value.trim() ? 'Full name is required.' : ''),
        showErr('err-su-email', emailEl, !email ? 'Email address is required.' : (!EMAIL_RE.test(email) ? 'Enter a valid email address.' : (duplicate ? 'An account with this email already exists.' : ''))),
        showErr('err-su-pass', passEl, !passEl.value ? 'Password is required.' : (passEl.value.length < 6 ? 'Password must be at least 6 characters.' : '')),
        showErr('err-su-confirm', confEl, !confEl.value ? 'Please confirm your password.' : (passEl.value !== confEl.value ? 'Passwords do not match.' : '')),
        showErr('err-su-role', null, !role ? 'Please select a role.' : '')
      ].some(Boolean);
      if (bad) return;

      const newUser = { name: nameEl.value.trim(), email, password: passEl.value, role, status: 'Active' };
      store.users.push(newUser);
      saveStore(store);

      $('signup-success-text').textContent = `Account created for ${newUser.name} (${email}) as ${role}.`;
      $('signup-success-msg').classList.remove('hidden');
      signupForm.reset();
    });
  }

  // DEMO GOOGLE LOGIN (Login & Sign Up)
  const googleBtn = $('google-login-btn'), googleBox = $('google-login-box'), googleForm = $('google-login-form');
  if (googleBtn && googleBox && googleForm) {
    googleBtn.addEventListener('click', () => {
      googleBox.classList.toggle('hidden');
      $('forgot-pass-box')?.classList.add('hidden');
      if (!googleBox.classList.contains('hidden')) $('google-email').focus();
    });
    $('google-cancel-btn')?.addEventListener('click', () => {
      googleBox.classList.add('hidden');
      googleForm.reset();
      showErr('err-google-email', $('google-email'), '');
    });
    googleForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const gEl = $('google-email'), gEmail = gEl.value.trim();
      const mode = $('login-mode')?.value || 'user';
      if (showErr('err-google-email', gEl, !gEmail ? 'Please enter your Google email address.' : (!EMAIL_RE.test(gEmail) ? 'Please enter a valid Google email address.' : ''))) return;

      const existing = store.users.find((u) => u.email.toLowerCase() === gEmail.toLowerCase());
      if (existing && (existing.status === 'Disabled' || existing.status === 'Inactive')) {
        return showErr('err-google-email', gEl, 'This account is disabled. Contact an administrator.');
      }
      if (mode === 'admin' && (!existing || existing.role !== 'Admin')) {
        return showErr('err-google-email', gEl, 'This Google account does not have administrator access.');
      }

      const userObj = existing || { name: nameFromEmail(gEmail), email: gEmail, role: 'User / Patient', status: 'Active' };
      if (!existing) store.users.push(userObj);
      store.currentUser = userObj;
      saveStore(store);
      window.location.href = userObj.role === 'Admin' ? 'admin.html' : 'dashboard.html';
    });
  }

  // 2. SIGN IN (User & Admin)
  const loginForm = $('login-form');
  if (loginForm) {
    const modeInput = $('login-mode'), adminBtn = $('admin-login-btn');
    adminBtn?.addEventListener('click', () => {
      const toAdmin = modeInput.value !== 'admin';
      modeInput.value = toAdmin ? 'admin' : 'user';
      $('login-heading').textContent = toAdmin ? 'Admin Login' : 'Welcome Back!';
      $('login-subheading').textContent = toAdmin ? 'Enter administrator credentials to access Admin Dashboard' : 'Login to continue your wellness journey';
      $('login-submit-btn').textContent = toAdmin ? 'Login as Admin' : 'Login';
      adminBtn.textContent = toAdmin ? 'Back to User Login' : 'Admin Login';
      clearFormErrors(loginForm);
      $('login-banner').classList.add('hidden');
    });

    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const emailEl = $('login-email'), passEl = $('login-password');
      $('login-banner').classList.add('hidden');
      const emailVal = emailEl.value.trim();

      const bad = [
        showErr('err-login-email', emailEl, !emailVal ? 'Email cannot be empty.' : (!EMAIL_RE.test(emailVal) ? 'Please enter a valid email address.' : '')),
        showErr('err-login-password', passEl, !passEl.value ? 'Password cannot be empty.' : (passEl.value.length < 6 ? 'Password must be at least 6 characters.' : ''))
      ].some(Boolean);
      if (bad) return;

      const existing = store.users.find((u) => u.email.toLowerCase() === emailVal.toLowerCase());
      if (existing && existing.password && existing.password !== passEl.value) {
        return showErr('err-login-password', passEl, 'Incorrect password for this account.');
      }
      if (existing && (existing.status === 'Disabled' || existing.status === 'Inactive')) {
        return showBanner('login-banner', 'This account has been disabled. Please contact an administrator.');
      }

      if (modeInput.value === 'admin') {
        if (existing && existing.role !== 'Admin') {
          return showErr('err-login-email', emailEl, 'This account does not have administrator access.');
        }
        store.currentUser = existing || { name: nameFromEmail(emailVal), email: emailVal, role: 'Admin', status: 'Active' };
        saveStore(store);
        window.location.href = 'admin.html';
        return;
      }

      const activeUser = existing || { name: nameFromEmail(emailVal), email: emailVal, role: 'User / Patient', status: 'Active' };
      if (!existing) store.users.push({ ...activeUser, password: passEl.value });
      store.currentUser = activeUser;
      saveStore(store);
      window.location.href = activeUser.role === 'Admin' ? 'admin.html' : 'dashboard.html';
    });
  }

  // FORGOT PASSWORD (Login Page)
  const forgotBtn = $('forgot-pass-btn'), forgotBox = $('forgot-pass-box'), forgotForm = $('forgot-pass-form');
  if (forgotBtn && forgotBox && forgotForm) {
    forgotBtn.addEventListener('click', () => {
      const opening = forgotBox.classList.contains('hidden');
      forgotBox.classList.toggle('hidden');
      $('google-login-box')?.classList.add('hidden');
      $('forgot-success')?.classList.add('hidden');
      clearFormErrors(forgotForm);
      if (opening) {
        if (!$('fp-email').value && $('login-email')?.value.trim()) $('fp-email').value = $('login-email').value.trim();
        $('fp-email').focus();
      }
    });

    $('forgot-cancel-btn')?.addEventListener('click', () => {
      forgotBox.classList.add('hidden');
      forgotForm.reset();
      clearFormErrors(forgotForm);
      $('forgot-success')?.classList.add('hidden');
    });

    forgotForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const emailEl = $('fp-email'), passEl = $('fp-new-pass'), confEl = $('fp-confirm-pass');
      const email = emailEl.value.trim();
      $('forgot-success')?.classList.add('hidden');
      const idx = email ? store.users.findIndex((u) => u.email.toLowerCase() === email.toLowerCase()) : -1;

      const bad = [
        showErr('err-fp-email', emailEl, !email ? 'Email address is required.' : (!EMAIL_RE.test(email) ? 'Enter a valid email address.' : (idx < 0 ? 'No registered account found with this email.' : ''))),
        showErr('err-fp-new-pass', passEl, !passEl.value ? 'New password is required.' : (passEl.value.length < 6 ? 'Password must be at least 6 characters.' : '')),
        showErr('err-fp-confirm-pass', confEl, !confEl.value ? 'Please confirm your new password.' : (passEl.value !== confEl.value ? 'Passwords do not match.' : ''))
      ].some(Boolean);
      if (bad) return;

      store.users[idx].password = passEl.value;
      saveStore(store);
      if ($('login-email')) $('login-email').value = email;
      forgotForm.reset();
      showBanner('forgot-success', `Password updated for ${email}. You can now login with your new password.`);
    });
  }

  // 3. CYCLE TRACKING
  const cycleForm = $('cycle-form');
  if (cycleForm) {
    const u = getUserData();
    const startEl = $('cycle-start'), endEl = $('cycle-end');
    const today = todayISO();
    startEl.max = today;
    endEl.max = today;

    let autoCycle = null;
    if (u.drafts.cycle) {
      if (u.drafts.cycle.startDate) startEl.value = u.drafts.cycle.startDate;
      if (u.drafts.cycle.endDate) endEl.value = u.drafts.cycle.endDate;
      const r = u.drafts.cycle.flow && cycleForm.querySelector(`input[name="flow"][value="${u.drafts.cycle.flow}"]`);
      if (r) r.checked = true;
    }

    const calcLength = (start, end) => (start && end && end >= start ? diffDays(start, end) + 1 : null);

    const updateLengthPreview = () => {
      const len = calcLength(startEl.value, endEl.value);
      const el = $('cycle-length-preview');
      if (el) el.textContent = len ? `Calculated length: ${len} ${len === 1 ? 'day' : 'days'}` : '';
    };

    const renderCycles = () => {
      $('cycle-count').textContent = u.cycles.length;
      $('cycle-history-list').innerHTML = u.cycles.length
        ? u.cycles.map((c) => {
          const len = calcLength(c.startDate, c.endDate);
          const lenText = len ? `Cycle length: ${len} ${len === 1 ? 'day' : 'days'}` : 'Cycle length: Ongoing';
          return `<div class="history-row"><span>${fmtDate(c.startDate)} &ndash; ${fmtDate(c.endDate)}</span><span>${lenText}</span><span>${esc(c.flow)} flow</span></div>`;
        }).join('')
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No cycle records saved yet.</p>';
    };
    renderCycles();
    updateLengthPreview();
    startEl.addEventListener('input', updateLengthPreview);
    endEl.addEventListener('input', updateLengthPreview);

    const saveCycleRecord = (isAuto) => {
      const flow = cycleForm.querySelector('input[name="flow"]:checked')?.value || 'Moderate';
      const days = calcLength(startEl.value, endEl.value);
      const entry = { startDate: startEl.value, endDate: endEl.value, days, flow };
      if (autoCycle) Object.assign(autoCycle, entry);
      else {
        u.cycles.unshift(entry);
        autoCycle = u.cycles[0];
      }
      saveStore(store);
      renderCycles();
      showBanner('cycle-success', isAuto ? 'Cycle record auto-saved.' : 'Cycle record saved and displayed in Cycle History.');
    };

    const cycleTracker = bindCardAutoSave(cycleForm, () => {
      const now = todayISO();
      const flow = cycleForm.querySelector('input[name="flow"]:checked')?.value || 'Moderate';
      u.drafts.cycle = { startDate: startEl.value, endDate: endEl.value, flow };
      const sOk = Boolean(startEl.value) && startEl.value <= now;
      const eOk = !endEl.value || (endEl.value <= now && (!startEl.value || endEl.value >= startEl.value));
      if (sOk && eOk) saveCycleRecord(true);
      else saveStore(store);
    });

    cycleForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const now = todayISO();
      const sMsg = !startEl.value ? 'Start date is required.' : (startEl.value > now ? 'Start date cannot be in the future.' : '');
      const eMsg = endEl.value
        ? (endEl.value > now ? 'End date cannot be in the future.' : (startEl.value && endEl.value < startEl.value ? 'End date cannot be before start date.' : ''))
        : '';

      const bad = [showErr('err-cycle-start', startEl, sMsg), showErr('err-cycle-end', endEl, eMsg)].some(Boolean);
      if (bad) return;

      saveCycleRecord(false);
      delete u.drafts.cycle;
      autoCycle = null;
      saveStore(store);
      cycleTracker.resetDirty();
      cycleForm.reset();
      updateLengthPreview();
      startEl.max = now;
      endEl.max = now;
    });
  }

  // 4. SYMPTOM TRACKER
  const symptomForm = $('symptom-form');
  if (symptomForm) {
    const u = getUserData();
    const today = todayISO();
    let autoSymLog = u.symptomLogs.find((l) => l.date === today) || null;
    if (autoSymLog) {
      symptomForm.querySelectorAll('input[name="symptom"]').forEach((cb) => {
        cb.checked = autoSymLog.symptoms.includes(cb.value);
      });
    }

    const commitSymptoms = (selected, isAuto) => {
      if (autoSymLog) autoSymLog.symptoms = selected;
      else {
        u.symptomLogs.unshift({ date: todayISO(), symptoms: selected });
        autoSymLog = u.symptomLogs[0];
      }
      saveStore(store);
      $('symptom-success-text').textContent = `${isAuto ? 'Auto-saved' : 'Saved'} ${selected.length} symptom(s) to Analytics & Reports:`;
      $('symptom-saved-tags').innerHTML = selected.map((s) => `<span class="tag-pill">${esc(s)}</span>`).join('');
      $('symptom-success').classList.remove('hidden');
    };

    symptomForm.addEventListener('change', () => {
      if (symptomForm.querySelector('input[name="symptom"]:checked')) showErr('err-symptoms', null, '');
    });

    const symTracker = bindCardAutoSave(symptomForm, () => {
      const selected = Array.from(symptomForm.querySelectorAll('input[name="symptom"]:checked')).map((c) => c.value);
      if (selected.length) commitSymptoms(selected, true);
    });

    symptomForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const selected = Array.from(symptomForm.querySelectorAll('input[name="symptom"]:checked')).map((c) => c.value);
      if (showErr('err-symptoms', null, !selected.length ? 'Please select at least one symptom.' : '')) return;
      commitSymptoms(selected, false);
      symTracker.resetDirty();
    });
  }

  // 5. DAILY WELLNESS
  const actForm = $('activity-form');
  if (actForm) {
    const u = getUserData();
    const typeEl = $('act-type'), durEl = $('act-duration');
    const savedAct = u.activity || u.drafts.activity;
    if (savedAct) {
      if (savedAct.type) typeEl.value = savedAct.type;
      if (savedAct.duration) durEl.value = savedAct.duration;
    }

    const isValidDur = (durVal) => {
      const nums = durVal.match(/\d+(?:\.\d+)?/g);
      const hasNeg = durVal.startsWith('-') || /-\s*\d/.test(durVal);
      return !hasNeg && Boolean(nums) && nums.some((n) => Number(n) > 0) && nums.every((n) => Number(n) <= 720);
    };

    const showAct = () => {
      const el = $('activity-summary-text');
      el.style.color = u.activity ? 'var(--text)' : 'var(--muted)';
      el.innerHTML = u.activity ? `<strong>${esc(u.activity.type)}</strong> &bull; Duration: <strong>${esc(u.activity.duration)}</strong>` : 'No activity recorded yet.';
    };
    showAct();

    const actTracker = bindCardAutoSave(actForm, () => {
      const t = typeEl.value.trim(), d = durEl.value.trim();
      u.drafts.activity = { type: t, duration: d };
      if (t && d && isValidDur(d)) {
        showErr('err-act-type', typeEl, '');
        showErr('err-act-duration', durEl, '');
        u.activity = { type: t, duration: d };
        saveStore(store);
        showAct();
        showBanner('activity-success', 'Activity auto-saved!');
      } else {
        saveStore(store);
      }
    });

    actForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const durVal = durEl.value.trim();
      const bad = [
        showErr('err-act-type', typeEl, !typeEl.value.trim() ? 'Activity type is required.' : ''),
        showErr('err-act-duration', durEl, !durVal ? 'Duration is required.' : (!isValidDur(durVal) ? 'Duration must be a positive value (e.g., 30 mins or 1 hour).' : ''))
      ].some(Boolean);
      if (bad) return;

      u.activity = { type: typeEl.value.trim(), duration: durVal };
      delete u.drafts.activity;
      saveStore(store);
      showAct();
      actTracker.resetDirty();
      showBanner('activity-success', 'Activity summary updated!');
    });
  }

  const nutForm = $('nutrition-form');
  if (nutForm) {
    const u = getUserData();
    const bEl = $('nut-breakfast'), lEl = $('nut-lunch'), dEl = $('nut-dinner');
    [bEl, lEl, dEl].forEach((inp) => {
      inp.addEventListener('input', () => { inp.title = inp.value; });
    });
    if (u.meals) {
      if (u.meals.breakfast) { bEl.value = u.meals.breakfast; bEl.title = u.meals.breakfast; }
      if (u.meals.lunch) { lEl.value = u.meals.lunch; lEl.title = u.meals.lunch; }
      if (u.meals.dinner) { dEl.value = u.meals.dinner; dEl.title = u.meals.dinner; }
    }

    const showMeals = () => {
      ['breakfast', 'lunch', 'dinner'].forEach((k) => {
        const el = $(`out-${k}`);
        const pill = el.closest('.meal-pill');
        const val = u.meals?.[k] || '';
        el.style.color = val ? 'var(--text)' : 'var(--muted)';
        el.textContent = val || 'Not recorded';
        if (val) {
          el.title = val;
          pill?.setAttribute('data-full', val);
        } else {
          el.removeAttribute('title');
          pill?.removeAttribute('data-full');
        }
      });
    };
    showMeals();

    const nutTracker = bindCardAutoSave(nutForm, () => {
      const bVal = bEl.value.trim(), lVal = lEl.value.trim(), dVal = dEl.value.trim();
      if (!bVal && !lVal && !dVal) return;
      if (bVal.length > 100 || lVal.length > 100 || dVal.length > 100) return;
      if (bVal) showErr('err-nut-breakfast', bEl, '');
      if (lVal) showErr('err-nut-lunch', lEl, '');
      if (dVal) showErr('err-nut-dinner', dEl, '');
      u.meals = { breakfast: bVal, lunch: lVal, dinner: dVal };
      saveStore(store);
      showMeals();
      showBanner('nutrition-success', 'Meals auto-saved!');
    });

    nutForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const bVal = bEl.value.trim(), lVal = lEl.value.trim(), dVal = dEl.value.trim();
      const mealErr = (v, label) => (!v ? `${label} entry cannot be empty.` : (v.length > 100 ? `${label} must be 100 characters or less.` : ''));
      const bad = [
        showErr('err-nut-breakfast', bEl, mealErr(bVal, 'Breakfast')),
        showErr('err-nut-lunch', lEl, mealErr(lVal, 'Lunch')),
        showErr('err-nut-dinner', dEl, mealErr(dVal, 'Dinner'))
      ].some(Boolean);
      if (bad) return;

      u.meals = { breakfast: bVal, lunch: lVal, dinner: dVal };
      saveStore(store);
      showMeals();
      nutTracker.resetDirty();
      showBanner('nutrition-success', 'Breakfast, lunch and dinner records saved!');
    });
  }

  const hydForm = $('hydration-form');
  if (hydForm) {
    const u = getUserData(), hydEl = $('hyd-liters');
    const showHyd = () => {
      const liters = Number(u.hydration || 0);
      const pct = Math.min(100, Math.round((liters / 2.0) * 100));
      $('hyd-progress-label').textContent = `Daily goal: 2 L • Progress: ${liters.toFixed(2)} / 2 L (${pct}%)`;
      $('hyd-progress-bar').style.width = pct + '%';
    };
    if (u.hydration !== null) hydEl.value = u.hydration;
    showHyd();

    const saveHydration = (val, isAuto) => {
      const today = todayISO();
      u.hydration = val;
      const idx = u.hydrationLogs.findIndex((r) => r.date === today);
      if (idx >= 0) u.hydrationLogs[idx].liters = val;
      else u.hydrationLogs.push({ date: today, liters: val });
      saveStore(store);
      showHyd();
      showBanner('hydration-success', `Water intake ${isAuto ? 'auto-saved' : 'updated'} to ${val.toFixed(2)} L.`);
    };

    const hydTracker = bindCardAutoSave(hydForm, () => {
      const raw = hydEl.value.trim();
      if (raw === '') return;
      const val = Number(raw);
      if (!Number.isNaN(val) && val >= 0 && val <= 20) {
        showErr('err-hyd-liters', hydEl, '');
        saveHydration(val, true);
      }
    });

    hydForm.querySelectorAll('[data-add-water]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextVal = Math.min(20, Math.max(0, (Number(hydEl.value) || 0) + Number(btn.getAttribute('data-add-water'))));
        hydEl.value = nextVal.toFixed(2);
        showErr('err-hyd-liters', hydEl, '');
        saveHydration(Number(nextVal.toFixed(2)), false);
        hydTracker.resetDirty();
      });
    });

    hydForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = Number(hydEl.value);
      const msg = hydEl.value === '' || Number.isNaN(val) || val < 0 || val > 20 ? 'Water intake must be between 0 and 20 litres.' : '';
      if (showErr('err-hyd-liters', hydEl, msg)) return;
      saveHydration(val, false);
      hydTracker.resetDirty();
    });
  }

  const sleepForm = $('sleep-form');
  if (sleepForm) {
    const u = getUserData();
    const hrsEl = $('sleep-hours');
    const savedSleep = u.sleep || u.drafts.sleep;
    if (savedSleep) {
      if (savedSleep.hours !== '' && savedSleep.hours !== undefined) hrsEl.value = savedSleep.hours;
      const qRadio = savedSleep.quality && sleepForm.querySelector(`input[name="quality"][value="${savedSleep.quality}"]`);
      if (qRadio) qRadio.checked = true;
    }

    const showSleep = () => {
      const el = $('sleep-summary-text');
      el.style.color = u.sleep ? 'var(--text)' : 'var(--muted)';
      el.innerHTML = u.sleep ? `<strong>${u.sleep.hours} hours</strong> &bull; Quality: <strong>${esc(u.sleep.quality)}</strong>` : 'No sleep record saved yet.';
    };
    showSleep();

    const commitSleep = (hrs, quality, isAuto) => {
      const today = todayISO();
      u.sleep = { hours: hrs, quality };
      const idx = u.sleepLogs.findIndex((r) => r.date === today);
      if (idx >= 0) u.sleepLogs[idx] = { date: today, hours: hrs, quality };
      else u.sleepLogs.push({ date: today, hours: hrs, quality });
      saveStore(store);
      showSleep();
      showBanner('sleep-success', isAuto ? 'Sleep record auto-saved!' : 'Sleep duration and quality saved!');
    };

    const sleepTracker = bindCardAutoSave(sleepForm, () => {
      const raw = hrsEl.value.trim(), hrs = Number(raw);
      const quality = sleepForm.querySelector('input[name="quality"]:checked')?.value || '';
      u.drafts.sleep = { hours: raw, quality };
      if (raw !== '' && !Number.isNaN(hrs) && hrs >= 0.5 && hrs <= 16 && quality) {
        showErr('err-sleep-hours', hrsEl, '');
        showErr('err-sleep-quality', null, '');
        commitSleep(hrs, quality, true);
      } else {
        saveStore(store);
      }
    });

    sleepForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const hrs = Number(hrsEl.value);
      const quality = sleepForm.querySelector('input[name="quality"]:checked')?.value || '';
      const bad = [
        showErr('err-sleep-hours', hrsEl, hrsEl.value === '' || Number.isNaN(hrs) || hrs < 0.5 || hrs > 16 ? 'Sleep duration must be between 0.5 and 16 hours.' : ''),
        showErr('err-sleep-quality', null, !quality ? 'Please select sleep quality.' : '')
      ].some(Boolean);
      if (bad) return;

      delete u.drafts.sleep;
      commitSleep(hrs, quality, false);
      sleepTracker.resetDirty();
    });
  }

  // 6. MOOD & STRESS + MEDICATION REMINDERS
  const moodForm = $('mood-form');
  if (moodForm) {
    const u = getUserData();
    const scales = {
      mood: [['Very low', 'assets/mood-1.png'], ['Low', 'assets/mood-2.png'], ['Down', 'assets/mood-3.png'], ['Okay', 'assets/mood-4.png'], ['Good', 'assets/mood-5.png'], ['Great', 'assets/mood-6.png'], ['Amazing', 'assets/mood-7.png']],
      stress: [['Relaxed', 'assets/stress-1.png'], ['Calm', 'assets/mood-4.png'], ['Moderate', 'assets/mood-3.png'], ['Stressed', 'assets/stress-4.png'], ['Very stressed', 'assets/stress-5.png']]
    };
    const picked = { mood: '', stress: '' };

    const showMS = () => {
      const el = $('mood-output-text');
      el.style.color = u.moodStress ? 'var(--text)' : 'var(--muted)';
      el.innerHTML = u.moodStress ? `Mood: <strong>${esc(u.moodStress.mood)}</strong> &bull; Stress: <strong>${esc(u.moodStress.stress)}</strong>` : 'No mood & stress recorded yet.';
    };
    showMS();

    const savedMS = u.moodStress || u.drafts.moodStress;
    Object.entries(scales).forEach(([type, list]) => {
      const slider = $(`${type}-slider`);
      const apply = (idx) => {
        const item = list[idx];
        if (!item) return;
        slider.value = idx;
        picked[type] = item[0];
        moodForm.querySelectorAll(`[data-${type}-idx]`).forEach((b) => b.classList.toggle('active', Number(b.getAttribute(`data-${type}-idx`)) === idx));
        const img = $(`${type}-preview-img`);
        img.src = item[1];
        img.classList.remove('hidden');
        $(`${type}-selected-label`).textContent = item[0];
        showErr(`err-${type}`, null, '');
      };

      const syncFromSlider = () => apply(Number(slider.value));
      slider.addEventListener('input', syncFromSlider);
      slider.addEventListener('change', syncFromSlider);
      slider.addEventListener('click', syncFromSlider);
      moodForm.querySelectorAll(`[data-${type}-idx]`).forEach((btn) => {
        btn.addEventListener('click', () => {
          apply(Number(btn.getAttribute(`data-${type}-idx`)));
          moodForm.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      if (savedMS?.[type]) {
        const savedIdx = list.findIndex(([label]) => label === savedMS[type]);
        if (savedIdx >= 0) apply(savedIdx);
      }
    });

    const moodTracker = bindCardAutoSave(moodForm, () => {
      u.drafts.moodStress = { mood: picked.mood, stress: picked.stress };
      if (picked.mood && picked.stress) {
        u.moodStress = { mood: picked.mood, stress: picked.stress };
        saveStore(store);
        showMS();
        showBanner('mood-success', `Auto-saved Mood (${picked.mood}) and Stress (${picked.stress})!`);
      } else {
        saveStore(store);
      }
    });

    moodForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = [
        showErr('err-mood', null, !picked.mood ? 'Please select a mood level using the slider.' : ''),
        showErr('err-stress', null, !picked.stress ? 'Please select a stress level using the slider.' : '')
      ].some(Boolean);
      if (bad) return;

      u.moodStress = { mood: picked.mood, stress: picked.stress };
      delete u.drafts.moodStress;
      saveStore(store);
      showMS();
      moodTracker.resetDirty();
      showBanner('mood-success', `Saved Mood (${picked.mood}) and Stress (${picked.stress})!`);
    });
  }

  const medForm = $('med-form');
  if (medForm) {
    const u = getUserData();
    const nameEl = $('med-name'), timeEl = $('med-time'), freqEl = $('med-freq');
    let autoMed = null;

    if (u.drafts.med) {
      if (u.drafts.med.name) nameEl.value = u.drafts.med.name;
      if (u.drafts.med.time) timeEl.value = u.drafts.med.time;
      if (u.drafts.med.frequency) freqEl.value = u.drafts.med.frequency;
      if (Array.isArray(u.drafts.med.channels)) {
        medForm.querySelectorAll('input[name="channel"]').forEach((c) => {
          c.checked = u.drafts.med.channels.includes(c.value);
        });
      }
    }

    const renderMeds = () => {
      $('med-reminder-list').innerHTML = u.medications.length
        ? u.medications.map((m) => `<div class="reminder-item"><img src="assets/pill.png" alt="Pill" /><div><strong>${esc(m.name)}</strong><span>${fmtTime(m.time)} &bull; ${esc(m.frequency)} &bull; ${esc((m.channels || []).join(', '))}</span></div></div>`).join('')
        : '<p style="color:var(--muted);margin:0;">No medication reminders saved yet.</p>';
    };
    renderMeds();

    const saveMedRecord = (medName, time, freq, channels, isAuto) => {
      const entry = { name: medName, time, frequency: freq, channels };
      if (autoMed) Object.assign(autoMed, entry);
      else {
        u.medications.unshift(entry);
        autoMed = u.medications[0];
      }
      saveStore(store);
      renderMeds();
      showBanner('med-success', `Reminder ${isAuto ? 'auto-saved' : 'saved'} for ${medName} at ${fmtTime(time)}.`);
    };

    const medTracker = bindCardAutoSave(medForm, () => {
      const medName = nameEl.value.trim(), time = timeEl.value, freq = freqEl.value;
      const channels = Array.from(medForm.querySelectorAll('input[name="channel"]:checked')).map((c) => c.value);
      u.drafts.med = { name: medName, time, frequency: freq, channels };
      if (medName.length >= 2 && time && freq && channels.length) {
        saveMedRecord(medName, time, freq, channels, true);
      } else {
        saveStore(store);
      }
    });

    medForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const channels = Array.from(medForm.querySelectorAll('input[name="channel"]:checked')).map((c) => c.value);
      const medName = nameEl.value.trim();

      const bad = [
        showErr('err-med-name', nameEl, !medName ? 'Medicine name is required.' : (medName.length < 2 ? 'Enter at least 2 characters.' : '')),
        showErr('err-med-time', timeEl, !timeEl.value ? 'Time is required.' : ''),
        showErr('err-med-freq', freqEl, !freqEl.value ? 'Frequency is required.' : ''),
        showErr('err-med-channel', null, !channels.length ? 'Select at least one reminder channel.' : '')
      ].some(Boolean);
      if (bad) return;

      saveMedRecord(medName, timeEl.value, freqEl.value, channels, false);
      delete u.drafts.med;
      autoMed = null;
      saveStore(store);
      medTracker.resetDirty();
      medForm.reset();
    });
  }

  // 7. ANALYTICS & REPORTS (WORKING DAILY / WEEKLY / MONTHLY FILTERS)
  const symTagsEl = $('analytics-symptom-tags');
  if (symTagsEl) {
    const u = getUserData();
    const dayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

    const inWindow = (isoDate, maxDays) => {
      if (!isoDate) return false;
      const d = diffDays(isoDate, todayISO());
      return d >= 0 && d < maxDays;
    };

    const renderBarChart = (containerId, bars, maxScale, pink) => {
      $(containerId).innerHTML = bars.map(({ label, displayVal, numVal }) => {
        const h = numVal > 0 ? Math.max(8, Math.min(100, Math.round((numVal / maxScale) * 100))) : 4;
        return `<div class="bar-col"><span class="bar-val">${esc(displayVal)}</span><div class="bar-rect${pink ? ' pink' : ''}" style="height:${h}%;"></div><span class="bar-label">${esc(label)}</span></div>`;
      }).join('');
    };

    const buildBuckets = (range, logs, valKey, targetVal) => {
      const today = todayISO();
      if (range === 'Daily') {
        const rec = logs.find((r) => r.date === today)?.[valKey] ?? (valKey === 'liters' ? u.hydration : u.sleep?.hours) ?? 0;
        return [
          { label: 'Today', displayVal: valKey === 'liters' ? Number(rec).toFixed(1) : String(rec), numVal: Number(rec) },
          { label: 'Goal', displayVal: valKey === 'liters' ? targetVal.toFixed(1) : String(targetVal), numVal: targetVal }
        ];
      }
      if (range === 'Weekly') {
        return Array.from({ length: 7 }, (_, idx) => {
          const dISO = addDaysISO(today, idx - 6);
          const rec = logs.find((r) => r.date === dISO)?.[valKey] ?? (dISO === today ? (valKey === 'liters' ? u.hydration : u.sleep?.hours) : 0) ?? 0;
          const wd = dayLetters[new Date(dISO + 'T00:00:00').getDay()];
          return { label: wd, displayVal: valKey === 'liters' ? Number(rec).toFixed(1) : String(rec), numVal: Number(rec) };
        });
      }
      // Monthly: 4 weekly buckets across last 28 days
      return [0, 1, 2, 3].map((wk) => {
        const startOffset = -27 + wk * 7;
        const vals = Array.from({ length: 7 }, (_, d) => {
          const dISO = addDaysISO(today, startOffset + d);
          return Number(logs.find((r) => r.date === dISO)?.[valKey] ?? (dISO === today ? (valKey === 'liters' ? u.hydration : u.sleep?.hours) : 0) ?? 0);
        }).filter((v) => v > 0);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        return { label: `W${wk + 1}`, displayVal: avg.toFixed(1), numVal: avg };
      });
    };

    const renderAnalytics = (range) => {
      const maxDays = range === 'Daily' ? 1 : (range === 'Weekly' ? 7 : 30);
      const cycles = u.cycles.filter((c) => inWindow(c.startDate, maxDays));
      const symLogs = u.symptomLogs.filter((l) => inWindow(l.date, maxDays));
      const hydLogs = u.hydrationLogs.filter((l) => inWindow(l.date, maxDays));
      const sleepLogs = u.sleepLogs.filter((l) => inWindow(l.date, maxDays));

      $('an-cycles').textContent = cycles.length;
      $('an-symptoms').textContent = symLogs.length;
      $('an-activity').textContent = u.activity ? u.activity.duration : '--';

      const avgSleep = sleepLogs.length
        ? (sleepLogs.reduce((a, b) => a + Number(b.hours), 0) / sleepLogs.length)
        : (u.sleep && range === 'Daily' ? Number(u.sleep.hours) : 0);
      $('an-sleep').textContent = `${Number(avgSleep.toFixed(1))} hrs`;

      $('an-hydration-subtitle').textContent = `${range} water intake (litres)`;
      $('an-sleep-subtitle').textContent = `${range} sleep duration (hours)`;
      renderBarChart('an-hydration-chart', buildBuckets(range, u.hydrationLogs, 'liters', 2.0), 2.5, false);
      renderBarChart('an-sleep-chart', buildBuckets(range, u.sleepLogs, 'hours', 8.0), 10, true);

      const counts = {};
      symLogs.forEach((l) => l.symptoms.forEach((s) => { counts[s] = (counts[s] || 0) + 1; }));
      symTagsEl.innerHTML = Object.entries(counts).map(([k, v]) => `<span class="tag-pill pink">${esc(k)} (${v})</span>`).join('');
      $('analytics-symptom-logs').innerHTML = symLogs.length
        ? symLogs.map((l) => `<div class="history-row" style="grid-template-columns:140px 1fr;"><span>${fmtDate(l.date)}</span><span>${l.symptoms.map(esc).join(', ')}</span></div>`).join('')
        : `<p style="color:var(--muted);font-size:13.5px;margin:0;">No symptoms logged for the ${range.toLowerCase()} period.</p>`;

      const latestWater = hydLogs.length
        ? hydLogs.reduce((a, b) => a + Number(b.liters), 0) / hydLogs.length
        : (u.hydration !== null ? Number(u.hydration) : null);
      if (latestWater !== null) {
        $('an-suggestion-text').textContent = latestWater < 2
          ? `Your ${range.toLowerCase()} average hydration (${latestWater.toFixed(1)} L) is below your 2 L daily target.`
          : `Great job keeping your ${range.toLowerCase()} hydration (${latestWater.toFixed(1)} L) on target!`;
      } else {
        $('an-suggestion-text').textContent = 'Start recording your cycle, hydration, sleep, and symptoms to see personalized suggestions.';
      }
    };

    renderAnalytics('Weekly');
    bindTabs('data-range', renderAnalytics);
    $('download-pdf-btn')?.addEventListener('click', () => window.print());
  }

  // 8. DASHBOARD SYNC
  if ($('dash-water')) {
    const fmtLiters = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(Number(n.toFixed(2))));
    const syncDashboard = () => {
      const fresh = getStore();
      const k = (fresh.currentUser?.email || 'guest').toLowerCase();
      const u = Object.assign(emptyUserData(), fresh.userRecords?.[k] || {});
      const waterVal = Number(u.hydration || 0);
      const waterStr = fmtLiters(waterVal);

      $('dash-water').textContent = `${waterStr} L / 2 L`;
      $('dash-sleep').textContent = u.sleep ? `${u.sleep.hours} hrs` : '-- hrs';
      $('dash-activity').textContent = u.activity ? `${u.activity.type} (${u.activity.duration})` : '--';

      if (u.cycles[0]?.startDate) {
        const diff = Math.max(1, diffDays(u.cycles[0].startDate, todayISO()) + 1);
        $('dash-cycle').textContent = `Day ${diff <= 60 ? diff : 1}`;
      } else {
        $('dash-cycle').textContent = '--';
      }
      $('dash-water-note').textContent = u.hydration !== null
        ? (waterVal < 2 ? `Below target (${waterStr} / 2 L)` : 'Daily target achieved!')
        : 'No water intake recorded yet.';
      $('dash-sleep-note').textContent = u.sleep
        ? `Latest: ${u.sleep.hours} hrs (${u.sleep.quality})`
        : 'No sleep recorded yet.';
      if (u.medications[0]) {
        $('dash-med-name').textContent = u.medications[0].name;
        $('dash-med-time').textContent = `${fmtTime(u.medications[0].time)} • ${u.medications[0].frequency}`;
      }
      if (u.consultations[0]) {
        $('dash-appt-name').textContent = u.consultations[0].name;
        $('dash-appt-date').textContent = `${fmtDate(u.consultations[0].date)} • ${u.consultations[0].time}`;
      }
      if (u.cycles.length || u.sleep || u.activity || u.hydration !== null) {
        $('dash-chart-empty').textContent = `Logged: Water ${waterStr} L • Sleep ${u.sleep ? u.sleep.hours + ' hrs' : '--'} • Activity ${u.activity ? `${u.activity.type} (${u.activity.duration})` : '--'}`;
      }
    };

    syncDashboard();
    window.addEventListener('pageshow', syncDashboard);
    window.addEventListener('storage', syncDashboard);
  }

  // 9. COMMUNITY FORUM (SAFE DOM RENDERING + PER-USER LIKES + FILTER + VALIDATION)
  const forumList = $('forum-posts-list');
  if (forumList) {
    let activeCat = 'All';
    const currentLikeKey = userKey();

    const isLiked = (p) => (Array.isArray(p.likedBy) ? p.likedBy.includes(currentLikeKey) : Boolean(p.liked));

    const renderForum = () => {
      forumList.innerHTML = '';
      const filtered = store.forumPosts.filter((p) => activeCat === 'All' || p.category === activeCat);
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'card';
        empty.innerHTML = '<p style="color:var(--muted);margin:0;font-size:13.5px;">No posts in this category yet.</p>';
        forumList.appendChild(empty);
        return;
      }

      filtered.forEach((p) => {
        const article = document.createElement('article');
        article.className = 'post-card';
        article.dataset.category = p.category;

        const authorRow = document.createElement('div');
        authorRow.className = 'post-author';
        const authorTxt = document.createTextNode(`${p.author} • `);
        const catSpan = document.createElement('span');
        catSpan.style.cssText = 'color:var(--muted);font-weight:500;';
        catSpan.textContent = p.category;
        authorRow.append(authorTxt, catSpan);

        const h3 = document.createElement('h3');
        h3.className = 'post-title';
        h3.textContent = p.title;

        const bodyP = document.createElement('p');
        bodyP.className = 'post-body';
        bodyP.textContent = p.body;

        const meta = document.createElement('div');
        meta.className = 'post-meta';
        const likeBtn = document.createElement('button');
        likeBtn.type = 'button';
        likeBtn.className = 'link-btn like-btn';
        likeBtn.dataset.postId = p.id;
        likeBtn.textContent = `${isLiked(p) ? '♥' : '♡'} Like (${p.likes})`;

        const repliesSpan = document.createElement('span');
        repliesSpan.textContent = `${p.replies || 0} replies`;

        meta.append(likeBtn, repliesSpan);
        article.append(authorRow, h3, bodyP, meta);
        forumList.appendChild(article);
      });
    };
    renderForum();
    bindTabs('data-forum-filter', (cat) => { activeCat = cat; renderForum(); });

    forumList.addEventListener('click', (e) => {
      const btn = e.target.closest('.like-btn');
      const post = btn && store.forumPosts.find((p) => p.id === btn.dataset.postId);
      if (!post) return;
      post.likedBy ||= [];
      const idx = post.likedBy.indexOf(currentLikeKey);
      if (idx >= 0) {
        post.likedBy.splice(idx, 1);
        post.likes = Math.max(0, post.likes - 1);
      } else {
        post.likedBy.push(currentLikeKey);
        post.likes += 1;
      }
      saveStore(store);
      renderForum();
    });

    $('forum-post-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const titleEl = $('fp-title'), bodyEl = $('fp-body');
      const title = titleEl.value.trim(), body = bodyEl.value.trim();
      const bad = [
        showErr('err-fp-title', titleEl, !title ? 'Post title is required.' : ''),
        showErr('err-fp-body', bodyEl, !body ? 'Message content cannot be empty.' : '')
      ].some(Boolean);
      if (bad) return;

      store.forumPosts.unshift({
        id: 'fp-' + Date.now(),
        author: store.currentUser?.name || 'User',
        category: $('fp-cat').value,
        title,
        body,
        likes: 0,
        likedBy: [],
        replies: 0,
        flagged: false
      });
      saveStore(store);
      renderForum();
      e.target.reset();
    });
  }

  // 10. ADMIN DASHBOARD
  if ($('admin-panel-overview')) {
    const updateKpis = () => {
      $('adm-users').textContent = store.users.length;
      $('adm-pros').textContent = store.professionals.length;
      $('adm-posts').textContent = store.forumPosts.length;
      $('adm-flagged').textContent = store.forumPosts.filter((p) => p.flagged).length;
    };

    bindTabs('data-admin-tab', (tab) => {
      ['overview', 'users', 'professionals', 'forum'].forEach((t) => $(`admin-panel-${t}`).classList.toggle('hidden', t !== tab));
    });

    const bindCrudForm = (addBtnId, cancelBtnId, form, idxId, titleId, addTitle) => {
      $(addBtnId).addEventListener('click', () => {
        $(idxId).value = '-1';
        $(titleId).textContent = addTitle;
        form.reset();
        clearFormErrors(form);
        form.classList.remove('hidden');
      });
      $(cancelBtnId).addEventListener('click', () => {
        clearFormErrors(form);
        form.classList.add('hidden');
      });
    };

    // Users CRUD
    const userForm = $('adm-user-form');
    const renderAdminUsers = () => {
      updateKpis();
      $('adm-users-table-wrap').innerHTML = store.users.length
        ? `<table class="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>${store.users.map((u, i) => {
          const isDisabled = u.status === 'Disabled' || u.status === 'Inactive';
          const statusLabel = isDisabled ? 'Disabled' : 'Active';
          return `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td><span class="tag-pill ${isDisabled ? 'pink' : ''}">${statusLabel}</span></td><td style="display:flex;gap:8px;"><button type="button" class="btn btn-soft btn-sm" data-edit-user="${i}">Update</button><button type="button" class="link-btn" style="color:${isDisabled ? 'var(--primary)' : 'var(--danger)'};" data-toggle-user="${i}">${isDisabled ? 'Enable' : 'Disable'}</button></td></tr>`;
        }).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No registered users yet. Click "+ Add User" to add one.</p>';
    };
    renderAdminUsers();
    bindCrudForm('adm-add-user-toggle', 'adm-user-cancel', userForm, 'adm-user-edit-idx', 'adm-user-form-title', 'Add User');

    userForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const idx = Number($('adm-user-edit-idx').value);
      const nameEl = $('adm-u-name'), emailEl = $('adm-u-email');
      const name = nameEl.value.trim(), email = emailEl.value.trim(), role = $('adm-u-role').value, status = $('adm-u-status').value;
      const dup = email && store.users.some((u, i) => i !== idx && u.email.toLowerCase() === email.toLowerCase());

      const bad = [
        showErr('err-adm-u-name', nameEl, !name ? 'Name is required.' : ''),
        showErr('err-adm-u-email', emailEl, !email ? 'Email is required.' : (!EMAIL_RE.test(email) ? 'Enter a valid email.' : (dup ? 'Email already exists.' : '')))
      ].some(Boolean);
      if (bad) return;

      if (idx >= 0 && store.users[idx]) {
        const oldKey = store.users[idx].email.toLowerCase(), newKey = email.toLowerCase();
        if (oldKey !== newKey && store.userRecords[oldKey]) {
          store.userRecords[newKey] = store.userRecords[oldKey];
          delete store.userRecords[oldKey];
        }
        store.users[idx] = { ...store.users[idx], name, email, role, status };
      } else {
        store.users.push({ name, email, password: 'password123', role, status });
      }
      saveStore(store);
      userForm.classList.add('hidden');
      renderAdminUsers();
    });

    $('adm-users-table-wrap').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-user]'), toggleBtn = e.target.closest('[data-toggle-user]');
      if (editBtn) {
        const idx = Number(editBtn.getAttribute('data-edit-user')), u = store.users[idx];
        clearFormErrors(userForm);
        $('adm-user-edit-idx').value = idx;
        $('adm-user-form-title').textContent = 'Update User';
        $('adm-u-name').value = u.name;
        $('adm-u-email').value = u.email;
        $('adm-u-role').value = u.role || 'User / Patient';
        $('adm-u-status').value = (u.status === 'Disabled' || u.status === 'Inactive') ? 'Disabled' : 'Active';
        userForm.classList.remove('hidden');
      } else if (toggleBtn) {
        const idx = Number(toggleBtn.getAttribute('data-toggle-user')), u = store.users[idx];
        if (!u) return;
        const isDisabled = u.status === 'Disabled' || u.status === 'Inactive';
        u.status = isDisabled ? 'Active' : 'Disabled';
        saveStore(store);
        renderAdminUsers();
      }
    });

    // Professionals CRUD
    const proForm = $('adm-pro-form');
    const renderAdminPros = () => {
      updateKpis();
      $('adm-pros-table-wrap').innerHTML = store.professionals.length
        ? `<table class="admin-table"><thead><tr><th>Name</th><th>Type</th><th>Specialty</th><th>Focus</th><th>Fee</th><th>Actions</th></tr></thead><tbody>${store.professionals.map((p, i) => `<tr><td>${esc(p.name)}</td><td>${esc(p.type)}</td><td>${esc(p.specialty)}</td><td>${esc(p.focus)}</td><td>&#8377;${esc(p.fee)}</td><td style="display:flex;gap:8px;"><button type="button" class="btn btn-soft btn-sm" data-edit-pro="${i}">Update</button><button type="button" class="link-btn" style="color:var(--danger);" data-del-pro="${i}">Delete</button></td></tr>`).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No professionals listed. Click "+ Add Professional" to add one.</p>';
    };
    renderAdminPros();
    bindCrudForm('adm-add-pro-toggle', 'adm-pro-cancel', proForm, 'adm-pro-edit-idx', 'adm-pro-form-title', 'Add Professional');

    proForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const idx = Number($('adm-pro-edit-idx').value);
      const nameEl = $('adm-p-name'), specEl = $('adm-p-spec'), focusEl = $('adm-p-focus'), feeEl = $('adm-p-fee');
      const name = nameEl.value.trim(), type = $('adm-p-type').value, specialty = specEl.value.trim(), focus = focusEl.value.trim();
      const fee = Number(feeEl.value);
      const feeMsg = feeEl.value === '' || Number.isNaN(fee) || fee <= 0 || fee > 50000 ? 'Fee must be ₹1 – ₹50,000.' : '';

      const bad = [
        showErr('err-adm-p-name', nameEl, !name ? 'Name is required.' : ''),
        showErr('err-adm-p-spec', specEl, !specialty ? 'Specialty is required.' : ''),
        showErr('err-adm-p-focus', focusEl, !focus ? 'Focus area is required.' : ''),
        showErr('err-adm-p-fee', feeEl, feeMsg)
      ].some(Boolean);
      if (bad) return;

      const initials = type === 'Nutritionist' ? 'NT' : 'DR';
      if (idx >= 0 && store.professionals[idx]) store.professionals[idx] = { ...store.professionals[idx], name, type, initials, specialty, focus, fee };
      else store.professionals.push({ id: 'pro-' + Date.now(), initials, name, type, specialty, focus, fee });
      saveStore(store);
      proForm.classList.add('hidden');
      renderAdminPros();
    });

    $('adm-pros-table-wrap').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-pro]'), delBtn = e.target.closest('[data-del-pro]');
      if (editBtn) {
        const idx = Number(editBtn.getAttribute('data-edit-pro')), p = store.professionals[idx];
        clearFormErrors(proForm);
        $('adm-pro-edit-idx').value = idx;
        $('adm-pro-form-title').textContent = 'Update Professional';
        $('adm-p-name').value = p.name;
        $('adm-p-type').value = p.type;
        $('adm-p-spec').value = p.specialty;
        $('adm-p-focus').value = p.focus;
        $('adm-p-fee').value = p.fee;
        proForm.classList.remove('hidden');
      } else if (delBtn) {
        store.professionals.splice(Number(delBtn.getAttribute('data-del-pro')), 1);
        saveStore(store);
        renderAdminPros();
      }
    });

    // Forum CRUD
    const postForm = $('adm-post-form');
    const renderAdminForum = () => {
      updateKpis();
      $('adm-forum-table-wrap').innerHTML = store.forumPosts.length
        ? `<table class="admin-table"><thead><tr><th>Author</th><th>Category</th><th>Title</th><th>Status</th><th>Actions</th></tr></thead><tbody>${store.forumPosts.map((p, i) => `<tr><td>${esc(p.author)}</td><td>${esc(p.category)}</td><td>${esc(p.title)}</td><td><span class="tag-pill ${p.flagged ? 'pink' : ''}">${p.flagged ? 'Flagged' : 'Approved'}</span></td><td style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn btn-soft btn-sm" data-edit-post="${i}">Update</button><button type="button" class="btn btn-outline btn-sm" data-flag-post="${i}">${p.flagged ? 'Approve' : 'Flag'}</button><button type="button" class="link-btn" style="color:var(--danger);" data-del-post="${i}">Delete</button></td></tr>`).join('')}</tbody></table>`
        : '<p style="color:var(--muted);font-size:13.5px;margin:0;">No forum posts available.</p>';
    };
    renderAdminForum();
    bindCrudForm('adm-add-post-toggle', 'adm-post-cancel', postForm, 'adm-post-edit-idx', 'adm-post-form-title', 'Add Forum Post');

    postForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const idx = Number($('adm-post-edit-idx').value);
      const authEl = $('adm-f-author'), titleEl = $('adm-f-title'), bodyEl = $('adm-f-body');
      const author = authEl.value.trim(), category = $('adm-f-cat').value, title = titleEl.value.trim(), body = bodyEl.value.trim();

      const bad = [
        showErr('err-adm-f-author', authEl, !author ? 'Author is required.' : ''),
        showErr('err-adm-f-title', titleEl, !title ? 'Title is required.' : ''),
        showErr('err-adm-f-body', bodyEl, !body ? 'Message is required.' : '')
      ].some(Boolean);
      if (bad) return;

      if (idx >= 0 && store.forumPosts[idx]) store.forumPosts[idx] = { ...store.forumPosts[idx], author, category, title, body };
      else store.forumPosts.unshift({ id: 'fp-' + Date.now(), author, category, title, body, likes: 0, likedBy: [], replies: 0, flagged: false });
      saveStore(store);
      postForm.classList.add('hidden');
      renderAdminForum();
    });

    $('adm-forum-table-wrap').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-post]'), flagBtn = e.target.closest('[data-flag-post]'), delBtn = e.target.closest('[data-del-post]');
      if (editBtn) {
        const idx = Number(editBtn.getAttribute('data-edit-post')), p = store.forumPosts[idx];
        clearFormErrors(postForm);
        $('adm-post-edit-idx').value = idx;
        $('adm-post-form-title').textContent = 'Update Forum Post';
        $('adm-f-author').value = p.author;
        $('adm-f-cat').value = p.category;
        $('adm-f-title').value = p.title;
        $('adm-f-body').value = p.body;
        postForm.classList.remove('hidden');
      } else if (flagBtn) {
        const idx = Number(flagBtn.getAttribute('data-flag-post'));
        store.forumPosts[idx].flagged = !store.forumPosts[idx].flagged;
        saveStore(store);
        renderAdminForum();
      } else if (delBtn) {
        store.forumPosts.splice(Number(delBtn.getAttribute('data-del-post')), 1);
        saveStore(store);
        renderAdminForum();
      }
    });
  }

  // 11. FIND PROFESSIONALS
  const bookingForm = $('booking-form');
  if (bookingForm) {
    const u = getUserData();
    const dateEl = $('book-date');
    const today = todayISO();
    dateEl.min = today;
    if (!dateEl.value) dateEl.value = today;

    let selectedPro = null, activeFilter = 'All';

    const renderPros = () => {
      const list = store.professionals.filter((p) => activeFilter === 'All' || String(p.type || '').trim().toLowerCase() === activeFilter.toLowerCase());
      $('pro-cards-grid').innerHTML = list.length
        ? list.map((p) => {
          const isSel = selectedPro && String(selectedPro.id) === String(p.id);
          const pType = p.type || 'Doctor';
          return `
          <div class="pro-card ${isSel ? 'selected' : ''}" data-pro-id="${esc(p.id)}">
            <div class="pro-badge ${pType === 'Nutritionist' ? 'nutri' : ''}">${esc(p.initials || (pType === 'Nutritionist' ? 'NT' : 'DR'))}</div>
            <h3 style="margin:0 0 4px;font-size:17px;color:var(--heading);">${esc(p.name)}</h3>
            <div style="font-size:12.5px;color:var(--muted);">${esc(p.specialty)}</div>
            <div style="font-size:12.5px;color:var(--text);margin:3px 0 6px;">${esc(p.focus)}</div>
            <div style="font-size:13px;font-weight:700;color:var(--primary-deep);margin-bottom:10px;">Consultation fee: &#8377;${esc(p.fee)}</div>
            <button type="button" class="btn btn-outline btn-sm select-pro-btn">${isSel ? '✓ Selected' : `Connect with ${esc(pType)}`}</button>
          </div>`;
        }).join('')
        : `<p style="color:var(--muted);font-size:13.5px;margin:0;">No ${activeFilter.toLowerCase()} profiles found.</p>`;
    };

    const renderConsults = () => {
      [['Doctor', 'doctor-consultations-list', ''], ['Nutritionist', 'nutritionist-consultations-list', ' pink']].forEach(([type, listId, cls]) => {
        const items = u.consultations.filter((c) => c.type === type);
        $(listId).innerHTML = items.length
          ? items.map((c) => `<div class="consult-row${cls}"><span>${esc(c.name)} &bull; ${fmtDate(c.date)} &bull; ${esc(c.time)}</span><span class="tag-pill${cls}">Booked</span></div>`).join('')
          : `<p style="color:var(--muted);font-size:13px;margin:8px 0 0;">No ${type.toLowerCase()} consultations booked yet.</p>`;
      });
    };

    renderPros();
    renderConsults();
    bindTabs('data-pro-filter', (f) => { activeFilter = f; renderPros(); });

    $('pro-cards-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.pro-card');
      const id = card?.getAttribute('data-pro-id');
      const pro = id && store.professionals.find((p) => String(p.id) === String(id));
      if (!pro) return;
      selectedPro = pro;
      $('selected-pro-id').value = pro.id;
      $('selected-pro-label').innerHTML = `Selected professional: <strong>${esc(pro.name)}</strong> (${esc(pro.type)})`;
      showErr('err-booking-pro', null, '');
      renderPros();
    });

    bookingForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const now = todayISO();
      const dErr = !dateEl.value ? 'Please select a preferred date.' : (dateEl.value < now ? 'Preferred date cannot be in the past.' : '');
      const bad = [
        showErr('err-booking-pro', null, !selectedPro ? 'Please select a professional before booking a consultation.' : ''),
        showErr('err-booking-date', dateEl, dErr)
      ].some(Boolean);
      if (bad) return;

      u.pendingBooking = {
        id: selectedPro.id,
        name: selectedPro.name,
        type: selectedPro.type,
        fee: selectedPro.fee,
        date: dateEl.value,
        time: $('book-time').value
      };
      saveStore(store);
      window.location.href = 'payment.html';
    });
  }

  // 12. CONSULTATION PAYMENT & SIMULATED CONFIRMATION PREVIEW
  const paymentForm = $('payment-form');
  if (paymentForm) {
    const u = getUserData();
    const pending = u.pendingBooking;
    if (!pending) {
      $('payment-empty-state').classList.remove('hidden');
      $('payment-workspace').classList.add('hidden');
    } else {
      const badge = $('pay-pro-badge'), isNutri = pending.type === 'Nutritionist';
      badge.textContent = isNutri ? 'NT' : 'DR';
      badge.classList.toggle('nutri', isNutri);
      $('pay-pro-name').textContent = pending.name;
      $('pay-pro-type').textContent = pending.type;
      $('pay-date').textContent = fmtDate(pending.date);
      $('pay-time').textContent = pending.time;
      $('pay-fee').innerHTML = `&#8377;${esc(pending.fee)}`;
      $('pay-total').innerHTML = `&#8377;${esc(pending.fee)}`;
      $('pay-submit-btn').innerHTML = `Confirm Demo Payment (&#8377;${esc(pending.fee)})`;

      const panels = { Card: $('pay-panel-card'), UPI: $('pay-panel-upi'), NetBanking: $('pay-panel-netbanking') };

      bindTabs('data-pay-method', (method) => {
        $('pay-method-input').value = method;
        Object.entries(panels).forEach(([k, el]) => el.classList.toggle('hidden', k !== method));
        clearFormErrors(paymentForm);
      });

      paymentForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const method = $('pay-method-input').value;
        let bad = false;

        if (method === 'Card') {
          const nameEl = $('pay-card-name'), numEl = $('pay-card-num'), expEl = $('pay-card-exp'), cvvEl = $('pay-card-cvv');
          bad = [
            showErr('err-pay-card-name', nameEl, !nameEl.value.trim() ? 'Cardholder name is required.' : ''),
            showErr('err-pay-card-num', numEl, !/^\d{16}$/.test(numEl.value.replace(/\s+/g, '')) ? 'Enter a valid 16-digit card number.' : ''),
            showErr('err-pay-card-exp', expEl, !/^(0[1-9]|1[0-2])\/\d{2}$/.test(expEl.value.trim()) ? 'Enter expiry as MM/YY.' : ''),
            showErr('err-pay-card-cvv', cvvEl, !/^\d{3,4}$/.test(cvvEl.value.trim()) ? 'Enter a valid 3 or 4 digit CVV.' : '')
          ].some(Boolean);
        } else if (method === 'UPI') {
          const upiEl = $('pay-upi-id');
          bad = showErr('err-pay-upi-id', upiEl, !/^[\w.\-]+@[\w.\-]+$/.test(upiEl.value.trim()) ? 'Enter a valid UPI ID (e.g., name@upi).' : '');
        } else {
          const bankEl = $('pay-bank');
          bad = showErr('err-pay-bank', bankEl, !bankEl.value ? 'Please select a bank.' : '');
        }
        if (bad) return;

        u.consultations.unshift({ name: pending.name, type: pending.type, date: pending.date, time: pending.time, fee: pending.fee, paymentMethod: method });
        u.pendingBooking = null;
        saveStore(store);

        const userEmail = store.currentUser?.email || 'user@example.com';
        const userName = store.currentUser?.name || 'User';
        const ref = 'DEMO-' + String(Date.now()).slice(-6);

        const statusPill = $('pay-status-pill');
        statusPill.textContent = 'Confirmed (Demo)';
        statusPill.style.background = '#dff5e8';
        statusPill.style.color = '#1f5c3e';

        const submitBtn = $('pay-submit-btn');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Demo Booking Saved';

        showBanner('payment-success', `Demo booking saved for ₹${pending.fee} (${method}). No real payment was charged or email sent.`);

        $('booking-email-body').innerHTML = `
          <div><strong>Preview To:</strong> ${esc(userEmail)}</div>
          <div><strong>Preview Subject:</strong> ${esc(`Booking Preview - ${pending.name} (${ref})`)}</div>
          <div style="margin-top:6px;">
            Simulated preview for <strong>${esc(userName)}</strong>: your ${esc(pending.type)} consultation with <strong>${esc(pending.name)}</strong> is saved locally for <strong>${esc(fmtDate(pending.date))}</strong> at <strong>${esc(pending.time)}</strong> (Amount: &#8377;${esc(pending.fee)} via ${esc(method)}, Demo Ref: <code>${ref}</code>). No real email was dispatched.
          </div>`;
        $('booking-email-card').classList.remove('hidden');
      });
    }
  }
})();
