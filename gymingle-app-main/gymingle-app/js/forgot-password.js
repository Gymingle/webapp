'use strict';

let countdownTimer = null;
let countdownSeconds = 60;

// Same helper as reset-password.html: returns the shared Supabase client
async function getSb() {
    const existing = GymingleConfig.getClient();
    if (existing) return existing;
    await GymingleConfig.loadSupabase();
    return GymingleConfig.initSupabase();
}

async function sendResetLink() {
    clearAllErrors();
    
    const email = document.getElementById('fpEmail')?.value.trim() || '';
    const btn = document.getElementById('sendBtn');
    const errEl = document.getElementById('fpEmailErr');
    
    if (!isValidEmail(email)) {
        document.getElementById('fpEmail').classList.add('is-error');
        errEl.classList.add('show');
        return;
    }
    
    setLoading('sendBtn', true, 'Sending…');
    
    try {
        const sb = await getSb();
        const { error } = await sb.auth.resetPasswordForEmail(email, {
            redirectTo: new URL('reset-password.html', location.href).href
        });
        if (error) throw error;
        
        // Show success state
        document.getElementById('stepRequest').classList.remove('active');
        document.getElementById('stepSuccess').classList.add('active');
        document.getElementById('sentEmailDisplay').textContent = email;
        
        showToast('Reset link sent successfully!', 'success');
        
        // Start resend cooldown
        startResendCooldown();
        
    } catch (error) {
        showToast(error.message || 'Failed to send reset link. Please try again.', 'error');
    } finally {
        setLoading('sendBtn', false);
        const btnText = document.querySelector('#sendBtn .btn-text');
        if (btnText) btnText.textContent = 'Send Reset Link';
    }
}

function startResendCooldown() {
    const btn = document.getElementById('resendBtn');
    const countdownEl = document.getElementById('resendCountdown');
    const timerEl = document.getElementById('countdownTimer');
    
    btn.disabled = true;
    countdownEl.style.display = 'block';
    countdownSeconds = 60;
    timerEl.textContent = countdownSeconds;
    
    clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
        countdownSeconds--;
        timerEl.textContent = countdownSeconds;
        
        if (countdownSeconds <= 0) {
            clearInterval(countdownTimer);
            btn.disabled = false;
            countdownEl.style.display = 'none';
        }
    }, 1000);
}

async function resendLink() {
    const email = document.getElementById('sentEmailDisplay').textContent;
    const btn = document.getElementById('resendBtn');
    
    btn.disabled = true;
    btn.textContent = 'Sending…';
    
    try {
        const sb = await getSb();
        const { error } = await sb.auth.resetPasswordForEmail(email, {
            redirectTo: new URL('reset-password.html', location.href).href
        });
        if (error) throw error;
        btn.textContent = 'Resend email';
        showToast('Reset link resent successfully!', 'success');
        startResendCooldown();
        
    } catch (error) {
        showToast(error.message || 'Failed to resend. Please try again.', 'error');
        btn.disabled = false;
        btn.textContent = 'Resend email';
    }
}

// Enter key support
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('fpEmail')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') sendResetLink();
    });
});