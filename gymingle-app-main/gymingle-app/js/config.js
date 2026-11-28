

// ===================================================
// GYMINGLE - SUPABASE CONFIGURATION
// ===================================================

// Supabase configuration (replace with your actual credentials)
const SUPABASE_URL = 'https://swqjbmcxunilpfhebrqj.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_jZ9218PCN1i6QvH2DxE3-w_8ueWOz4E';

// Initialize Supabase client (will be loaded from CDN)
let supabaseClient = null;

// Function to initialize Supabase
async function initSupabase() {
    // Check if Supabase is already loaded
    if (window.supabase && !supabaseClient) {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        console.log('Supabase client initialized');
        return supabaseClient;
    }
    
    // If not loaded, wait for script
    return new Promise((resolve) => {
        if (window.supabase) {
            supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            console.log('Supabase client initialized');
            resolve(supabaseClient);
        } else {
            // Wait for supabase script to load
            const checkInterval = setInterval(() => {
                if (window.supabase) {
                    clearInterval(checkInterval);
                    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
                    console.log('Supabase client initialized');
                    resolve(supabaseClient);
                }
            }, 100);
        }
    });
}

// Load Supabase JS library dynamically
function loadSupabase() {
    return new Promise((resolve, reject) => {
        if (window.supabase) {
            resolve();
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Supabase JS'));
        document.head.appendChild(script);
    });
}

// Export for use in other files (global)
window.GymingleConfig = {
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    initSupabase,
    loadSupabase,
    getClient: () => supabaseClient
};

console.log('Config loaded');



