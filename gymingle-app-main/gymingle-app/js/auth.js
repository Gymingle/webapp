/* =============================================
   GYMINGLE — auth.js
   Real Supabase authentication: login + signup
   (+ UI helpers used by login.html)
   Needs: js/config.js loaded BEFORE this file
   ============================================= */

'use strict';

const AUTH_CONFIG = {
  minPasswordLength: 8,
  loginRedirect:  'dashboard.html',
  signupRedirect: 'dashboard.html',
};

/* ─────────────────────────────────────────────
   UI HELPERS
───────────────────────────────────────────── */
const $ = (id) => document.getElementById(id);

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function showError(inputId, errId) {
  $(inputId)?.classList.add('is-error');
  $(errId)?.classList.add('show');
}

function clearAllErrors() {
  document.querySelectorAll('.field-input.is-error')
    .forEach((el) => el.classList.remove('is-error'));
  document.querySelectorAll('.field-error.show')
    .forEach((el) => el.classList.remove('show'));
}

let toastTimer = null;
function showToast(message, type = 'info') {
  const t = $('toast');
  if (!t) return;
  t.textContent = message;
  t.className = `toast ${type} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

function setLoading(btnId, isLoading, text) {
  const btn = $(btnId);
  if (!btn) return;
  btn.classList.toggle('loading', isLoading);
  btn.disabled = isLoading;
  if (isLoading && text) {
    const label = btn.querySelector('.btn-text');
    if (label) label.textContent = text;
  }
}

function switchTab(tab) {
  const isLogin = tab === 'login';
  $('tabLogin')?.classList.toggle('active', isLogin);
  $('tabSignup')?.classList.toggle('active', !isLogin);
  $('tabLogin')?.setAttribute('aria-selected', String(isLogin));
  $('tabSignup')?.setAttribute('aria-selected', String(!isLogin));
  $('panelLogin')?.classList.toggle('active', isLogin);
  $('panelSignup')?.classList.toggle('active', !isLogin);
  $('tabIndicator')?.classList.toggle('right', !isLogin);
  clearAllErrors();
}

function togglePw(inputId, btn) {
  const input = $(inputId);
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
  btn?.setAttribute('aria-pressed', String(input.type === 'text'));
}

function updateStrength(value) {
  const fill  = $('strengthFill');
  const label = $('strengthLabel');
  if (!fill || !label) return;

  let score = 0;
  if (value.length >= 8)  score++;
  if (value.length >= 12) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value))   score++;
  if (/[^A-Za-z0-9]/.test(value)) score++;

  if (!value) {
    fill.style.width = '0';
    label.textContent = '';
    return;
  }

  const levels = [
    { w: '20%',  c: 'var(--error)',   t: 'Weak' },
    { w: '40%',  c: 'var(--error)',   t: 'Weak' },
    { w: '60%',  c: 'var(--accent)',  t: 'Fair' },
    { w: '80%',  c: 'var(--success)', t: 'Good' },
    { w: '100%', c: 'var(--success)', t: 'Strong' },
  ];
  const lvl = levels[Math.min(Math.max(score - 1, 0), 4)];
  fill.style.width = lvl.w;
  fill.style.background = lvl.c;
  label.textContent = lvl.t;
  label.style.color = lvl.c;
}

/* ─────────────────────────────────────────────
   SUPABASE CLIENT
───────────────────────────────────────────── */
async function getSupabase() {
  if (!window.GymingleConfig) {
    throw new Error('config.js is not loaded. Add <script src="js/config.js"> before auth.js');
  }
  const existing = GymingleConfig.getClient();
  if (existing) return existing;
  await GymingleConfig.loadSupabase();
  return GymingleConfig.initSupabase();
}

function friendlyError(err) {
  const msg = (err && err.message) ? err.message : '';
  if (/invalid login credentials/i.test(msg))  return 'Incorrect email or password.';
  if (/email not confirmed/i.test(msg))        return 'Please confirm your email first. Check your inbox.';
  if (/already registered/i.test(msg))         return 'This email is already registered. Try logging in.';
  if (/rate limit|too many/i.test(msg))        return 'Too many attempts. Please wait a minute and try again.';
  if (/failed to fetch|network/i.test(msg))    return 'Network error. Check your internet connection.';
  return msg || 'Something went wrong. Please try again.';
}

/* ─────────────────────────────────────────────
   LOGIN
───────────────────────────────────────────── */
async function doLogin() {
  clearAllErrors();

  const email    = $('lEmail')?.value.trim() ?? '';
  const password = $('lPass')?.value ?? '';
  let valid = true;

  if (!isValidEmail(email)) { showError('lEmail', 'lEmailErr'); valid = false; }
  if (!password)            { showError('lPass',  'lPassErr');  valid = false; }
  if (!valid) return;

  setLoading('loginBtn', true, 'Signing in…');

  try {
    const sb = await getSupabase();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;

    showToast('Login successful! Redirecting…', 'success');
    setTimeout(() => { window.location.href = AUTH_CONFIG.loginRedirect; }, 800);

  } catch (err) {
    showToast(friendlyError(err), 'error');
    setLoading('loginBtn', false);
    const t = $('loginBtn')?.querySelector('.btn-text');
    if (t) t.textContent = 'Login';
  }
}

/* ─────────────────────────────────────────────
   SIGN UP
───────────────────────────────────────────── */
async function doSignup() {
  clearAllErrors();

  const name     = $('sName')?.value.trim() ?? '';
  const email    = $('sEmail')?.value.trim() ?? '';
  const password = $('sPass')?.value ?? '';
  const confirm  = $('sConfirm')?.value ?? '';
  let valid = true;

  if (name.length < 2)                 { showError('sName',    'sNameErr');    valid = false; }
  if (!isValidEmail(email))            { showError('sEmail',   'sEmailErr');   valid = false; }
  if (password.length < AUTH_CONFIG.minPasswordLength) {
                                         showError('sPass',    'sPassErr');    valid = false; }
  if (!confirm || password !== confirm){ showError('sConfirm', 'sConfirmErr'); valid = false; }
  if (!valid) return;

  setLoading('signupBtn', true, 'Creating account…');

  try {
    const sb = await getSupabase();
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: new URL('login.html', window.location.href).href,
      },
    });
    if (error) throw error;

    // Supabase returns a user with no identities when the email already exists
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('This email is already registered. Try logging in.');
    }

    if (data.session) {
      // Email confirmation is OFF: user is already logged in
      showToast('Account created! Welcome to Gymingle 🎉', 'success');
      setTimeout(() => { window.location.href = AUTH_CONFIG.signupRedirect; }, 1000);
    } else {
      // Email confirmation is ON: user must click the link in the email
      showToast('Account created! Check your email to confirm.', 'success');
      switchTab('login');
      if ($('lEmail')) $('lEmail').value = email;
      setLoading('signupBtn', false);
      const t = $('signupBtn')?.querySelector('.btn-text');
      if (t) t.textContent = 'Create Account';
    }

  } catch (err) {
    showToast(friendlyError(err), 'error');
    setLoading('signupBtn', false);
    const t = $('signupBtn')?.querySelector('.btn-text');
    if (t) t.textContent = 'Create Account';
  }
}

/* ─────────────────────────────────────────────
   GOOGLE (not set up yet)
───────────────────────────────────────────── */
async function doGoogle() {
  try {
    const sb = await getSupabase();
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: new URL(AUTH_CONFIG.loginRedirect, window.location.href).href,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
  } catch (err) {
    showToast(friendlyError(err), 'error');
  }
}


/* ─────────────────────────────────────────────
   PAGE INIT
───────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', async () => {

  if (window.location.hash === '#signup') switchTab('signup');

  ['lEmail', 'lPass'].forEach((id) => {
    $(id)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
  });
  $('sConfirm')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSignup(); });

  document.querySelectorAll('form').forEach((f) => {
    f.addEventListener('submit', (e) => e.preventDefault());
  });

  // Already logged in? Skip the login page.
  try {
    const sb = await getSupabase();
    const { data } = await sb.auth.getSession();
    if (data.session) window.location.href = AUTH_CONFIG.loginRedirect;
  } catch (err) {
    console.warn('Session check skipped:', err.message);
  }
});