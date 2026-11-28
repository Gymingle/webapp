/* GYMINGLE — ui-helpers.js: small helpers shared by the auth pages
   (login, forgot-password, reset-password). Uses the classes in css/style.css. */
'use strict';

const $ = (id) => document.getElementById(id);

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function showError(inputId, errId) {
  $(inputId)?.classList.add('is-error');
  $(errId)?.classList.add('show');
}

function clearAllErrors() {
  document.querySelectorAll('.field-input.is-error').forEach(el => el.classList.remove('is-error'));
  document.querySelectorAll('.field-error.show').forEach(el => el.classList.remove('show'));
}

function setLoading(btnId, on, text) {
  const btn = $(btnId);
  if (!btn) return;
  btn.classList.toggle('loading', on);
  btn.disabled = on;
  const t = btn.querySelector('.btn-text');
  if (on && t && text) t.textContent = text;
}

let _toastTimer;
function showToast(msg, type = 'info') {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.className = 'toast show ' + type;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

// Password strength meter (login.html calls updateStrength on the signup field)
function updateStrength(pw) {
  const fill = document.querySelector('.strength-fill');
  const label = document.querySelector('.strength-label');
  if (!fill) return;
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  fill.style.width = (pw ? score * 25 : 0) + '%';
  if (label) label.textContent = pw ? ['Weak', 'Weak', 'Fair', 'Good', 'Strong'][score] : '';
}

// Only referenced by leftover code; kept so nothing crashes.
const fakeRequest = (ms = 500) => new Promise(r => setTimeout(r, ms));
