// Placeholder for the admin dashboard.
// TODO: enforce admin role on the server (Supabase RLS / Edge Function) before loading real data.
document.addEventListener('DOMContentLoaded', () => {
  const summary = document.getElementById('admin-summary');
  if (summary) summary.insertAdjacentHTML('beforeend', '<p><em>Admin data is not connected yet.</em></p>');
});
