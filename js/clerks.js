// ==========================================
// PANJRAPOLE - Clerks / Users Management (admin only)
// ==========================================

async function renderClerks() {
  const content = document.getElementById('page-content');

  if (!isAdmin()) {
    content.innerHTML = `<div class="card" style="text-align:center;padding:40px;"><div style="font-size:48px;margin-bottom:12px;">🔒</div><p style="color:var(--danger);font-weight:600;">Admin access only.</p></div>`;
    return;
  }

  content.innerHTML = `
    <div class="card">
      <div class="card-title">👤 Users</div>
      <p style="font-size:12px;color:var(--text-muted);">New sign-ups (signup.html) appear here as pending — activate them to let them log in.</p>
      <div id="clerks-list">Loading...</div>
    </div>
  `;
  await loadClerksList();
}

function roleBadge(role) {
  if (role === 'master_admin') return { cls: 'badge-online', label: '👑 Master Admin' };
  if (role === 'admin') return { cls: 'badge-online', label: '🔑 Admin' };
  return { cls: 'badge-cash', label: '✏️ Accountant' };
}

async function loadClerksList() {
  const el = document.getElementById('clerks-list');
  if (!el) return;
  const { data, error } = await db.from('pj_profiles').select('*').order('created_at', { ascending: false });
  if (error) { el.innerHTML = `<p class="error-msg">${error.message}</p>`; return; }
  if (!data || data.length === 0) {
    el.innerHTML = `<div class="empty-state"><p>No accounts yet.</p></div>`;
    return;
  }

  el.innerHTML = data.map(p => {
    const badge = roleBadge(p.role);
    // Only the Master Admin can create or change an Admin account; the
    // Master Admin's own account can't be changed from here at all (same
    // reasoning as derasar-boli - this app has exactly one, ever, and it
    // must never be accidentally deactivated or demoted).
    const isTargetMasterAdmin = p.role === 'master_admin';
    const isTargetAdmin = p.role === 'admin';
    const canManage = !isTargetMasterAdmin && (!isTargetAdmin || isMasterAdmin());

    return `
    <div class="list-item">
      <div>
        <span class="list-item-name">${p.name}</span>
        <span class="badge ${badge.cls}" style="margin-left:6px;">${badge.label}</span>
        <span class="badge ${p.active ? 'badge-open' : 'badge-locked'}" style="margin-left:4px;">${p.active ? 'Active' : 'Pending'}</span>
      </div>
      <div class="list-item-actions">
        ${isTargetMasterAdmin ? '' : canManage ? `
          ${!p.active ? `<button class="btn-sm btn-accent" onclick="setProfile('${p.id}','${p.role}',true,true)">Activate</button>` : ''}
          ${p.active && p.id !== currentUser.id ? `<button class="btn-sm btn-danger" onclick="setProfile('${p.id}','${p.role}',false)">Deactivate</button>` : ''}
          ${p.role === 'clerk' && isMasterAdmin() ? `<button class="btn-sm btn-secondary" onclick="setProfile('${p.id}','admin',${p.active})">Make Admin</button>` : ''}
          ${p.role === 'admin' && p.id !== currentUser.id ? `<button class="btn-sm btn-secondary" onclick="setProfile('${p.id}','clerk',${p.active})">Make Accountant</button>` : ''}
        ` : '<span style="font-size:12px;color:var(--text-muted);">Only Master Admin can manage</span>'}
      </div>
    </div>
  `; }).join('');
}

async function setProfile(id, role, active, notifyActivation) {
  const { error } = await db.rpc('pj_admin_set_profile', { p_id: id, p_role: role, p_active: active });
  if (error) { showToast('Error: ' + error.message, 'error'); return; }
  showToast('Updated!', 'success');
  if (notifyActivation) {
    const { data: prof } = await db.from('pj_profiles').select('name,email').eq('id', id).single();
    if (prof && prof.email) notifyUserActivated(prof.name, prof.email);
  }
  await loadClerksList();
}

// Best-effort email to the clerk/admin letting them know their account is
// now active — mirrors signup.html's notifyAdminNewSignup, same relay
// worker, never blocks the activation if it fails.
function notifyUserActivated(name, email) {
  try {
    fetch('https://telegram-notify.unigoods2026.workers.dev/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'sendEmail',
        to: email,
        subject: 'Your Panjrapole account is now active',
        html: 'Hi ' + name + ',<br><br>Your Panjrapole donation-entry account has been activated. You can now log in and start recording donations.<br><br>— Shree Vadodara Panjrapole'
      })
    }).catch(() => {});
  } catch (e) {}
}
