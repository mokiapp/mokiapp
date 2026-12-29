/** Admin panel for Telegram WebApp (uses signed initData via api()) */

// ─── Safe HTML Escaping Helper ──────────────────────────────────────────────
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Toast Notification System ───────────────────────────────────────────────
function adminToast(message, type = 'success', duration = 3000) {
  let container = document.getElementById('adminToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'adminToastContainer';
    container.style.cssText = `
      position: fixed; top: 16px; left: 50%; transform: translateX(-50%);
      z-index: 99999; display: flex; flex-direction: column; gap: 8px;
      pointer-events: none; width: 90%; max-width: 360px;
    `;
    document.body.appendChild(container);
  }

  const colors = {
    success: { bg: 'linear-gradient(135deg,#10b981,#059669)', icon: '✓' },
    error:   { bg: 'linear-gradient(135deg,#ef4444,#dc2626)', icon: '✕' },
    info:    { bg: 'linear-gradient(135deg,#6A5CFF,#4B3DFF)', icon: 'ℹ' },
    warning: { bg: 'linear-gradient(135deg,#f59e0b,#d97706)', icon: '⚠' },
  };
  const c = colors[type] || colors.info;

  const toast = document.createElement('div');
  toast.style.cssText = `
    background: ${c.bg}; color: #fff; padding: 12px 16px;
    border-radius: 12px; display: flex; align-items: center; gap: 10px;
    font-size: 14px; font-weight: 600; pointer-events: all;
    box-shadow: 0 8px 24px rgba(0,0,0,0.4);
    animation: adminToastIn 0.3s ease;
  `;
  toast.innerHTML = `<span style="font-size:16px;">${c.icon}</span><span>${message}</span>`;
  container.appendChild(toast);

  // Add animation if not exists
  if (!document.getElementById('adminToastStyle')) {
    const style = document.createElement('style');
    style.id = 'adminToastStyle';
    style.textContent = `
      @keyframes adminToastIn { from { opacity:0; transform:translateY(-12px) scale(0.95); } to { opacity:1; transform:translateY(0) scale(1); } }
      @keyframes adminToastOut { from { opacity:1; transform:translateY(0) scale(1); } to { opacity:0; transform:translateY(-8px) scale(0.95); } }
    `;
    document.head.appendChild(style);
  }

  setTimeout(() => {
    toast.style.animation = 'adminToastOut 0.25s ease forwards';
    setTimeout(() => toast.remove(), 250);
  }, duration);
}

// ─── Modal Dialog System ──────────────────────────────────────────────────────
function adminModal({ title, body, onConfirm, confirmText = 'Tasdiqlash', cancelText = 'Bekor qilish', danger = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; background: rgba(0,0,0,0.7);
      z-index: 99998; display: flex; align-items: center; justify-content: center;
      padding: 16px; backdrop-filter: blur(4px);
    `;
    overlay.innerHTML = `
      <div style="
        background: linear-gradient(145deg,#0E1B35,#15203F);
        border: 1px solid rgba(106,92,255,0.25); border-radius: 20px;
        padding: 24px; width: 100%; max-width: 360px;
        box-shadow: 0 24px 64px rgba(0,0,0,0.6);
        animation: adminToastIn 0.25s ease;
      ">
        <h3 style="margin:0 0 12px; font-size:17px; color:#fff;">${title}</h3>
        <div style="margin-bottom:20px; color:rgba(255,255,255,0.75); font-size:14px; line-height:1.5;">${body}</div>
        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button id="adminModalCancel" style="
            background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.12);
            color:rgba(255,255,255,0.7); padding:10px 18px; border-radius:10px;
            cursor:pointer; font-size:14px; font-weight:600;
          ">${cancelText}</button>
          <button id="adminModalConfirm" style="
            background: ${danger ? 'linear-gradient(135deg,#ef4444,#dc2626)' : 'linear-gradient(135deg,#6A5CFF,#4B3DFF)'};
            border:none; color:#fff; padding:10px 18px; border-radius:10px;
            cursor:pointer; font-size:14px; font-weight:600;
          ">${confirmText}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    overlay.querySelector('#adminModalCancel').addEventListener('click', () => {
      overlay.remove();
      resolve(false);
    });
    overlay.querySelector('#adminModalConfirm').addEventListener('click', async () => {
      overlay.remove();
      if (onConfirm) await onConfirm();
      resolve(true);
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) { overlay.remove(); resolve(false); }
    });
  });
}

// ─── Prompt Dialog System ─────────────────────────────────────────────────────
function adminPrompt({ title, fields = [], confirmText = 'Saqlash' }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; background: rgba(0,0,0,0.7);
      z-index: 99998; display: flex; align-items: center; justify-content: center;
      padding: 16px; backdrop-filter: blur(4px);
    `;

    const fieldsHtml = fields.map((f, i) => `
      <div style="margin-bottom: 14px;">
        <label style="display:block; font-size:12px; font-weight:600; color:rgba(255,255,255,0.5); text-transform:uppercase; margin-bottom:6px; letter-spacing:.5px;">${f.label}</label>
        ${f.type === 'textarea'
          ? `<textarea id="apf_${i}" rows="3" placeholder="${escapeHtml(f.placeholder || '')}" style="width:100%; background:rgba(255,255,255,0.07); border:1px solid rgba(255,255,255,0.12); border-radius:10px; padding:10px 12px; color:#fff; font-size:14px; resize:vertical; box-sizing:border-box;">${escapeHtml(f.value || '')}</textarea>`
          : `<input id="apf_${i}" type="${escapeHtml(f.type || 'text')}" placeholder="${escapeHtml(f.placeholder || '')}" value="${f.value !== undefined ? escapeHtml(f.value) : ''}" style="width:100%; background:rgba(255,255,255,0.07); border:1px solid rgba(255,255,255,0.12); border-radius:10px; padding:10px 12px; color:#fff; font-size:14px; box-sizing:border-box;">`
        }
      </div>
    `).join('');

    overlay.innerHTML = `
      <div style="
        background: linear-gradient(145deg,#0E1B35,#15203F);
        border: 1px solid rgba(106,92,255,0.25); border-radius: 20px;
        padding: 24px; width: 100%; max-width: 380px;
        box-shadow: 0 24px 64px rgba(0,0,0,0.6);
        animation: adminToastIn 0.25s ease; max-height:90vh; overflow-y:auto;
      ">
        <h3 style="margin:0 0 18px; font-size:17px; color:#fff;">${title}</h3>
        ${fieldsHtml}
        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:8px;">
          <button id="apCancel" style="
            background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.12);
            color:rgba(255,255,255,0.7); padding:10px 18px; border-radius:10px;
            cursor:pointer; font-size:14px; font-weight:600;
          ">Bekor qilish</button>
          <button id="apConfirm" style="
            background: linear-gradient(135deg,#6A5CFF,#4B3DFF);
            border:none; color:#fff; padding:10px 18px; border-radius:10px;
            cursor:pointer; font-size:14px; font-weight:600;
          ">${confirmText}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    overlay.querySelector('#apCancel').addEventListener('click', () => {
      overlay.remove();
      resolve(null);
    });
    overlay.querySelector('#apConfirm').addEventListener('click', () => {
      const values = fields.map((_, i) => overlay.querySelector(`#apf_${i}`).value);
      overlay.remove();
      resolve(values);
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) { overlay.remove(); resolve(null); }
    });

    // Focus first input
    setTimeout(() => overlay.querySelector('input, textarea')?.focus(), 100);
  });
}

// ─── Main Admin Panel ─────────────────────────────────────────────────────────
export function initAdminPanel({ api, t, $, money }) {
  const view = $('#adminView');
  const content = $('#adminContent');
  let activeTab = 'analytics';
  let adminPermissions = [];

  // ─── Fetch Permissions ───────────────────────────────────────────────────────
  async function loadPermissions() {
    try {
      const res = await api('/admin/me');
      adminPermissions = res.permissions || [];
      
      // Hide tabs based on permissions
      document.querySelectorAll('.admin-tab-btn').forEach(btn => {
        const tab = btn.dataset.tab;
        let hasAccess = true;
        
        if (!adminPermissions.includes('*')) {
          if (['settings', 'start-config', 'payment-methods', 'export', 'logs', 'admins'].includes(tab)) {
            hasAccess = adminPermissions.includes('settings.view') || adminPermissions.includes('settings.*');
          } else if (['users', 'broadcast'].includes(tab)) {
            hasAccess = adminPermissions.includes('users.view') || adminPermissions.includes('users.*');
          }
        }
        
        if (!hasAccess) {
          btn.style.display = 'none';
        }
      });
    } catch (e) {
      console.error('Failed to load admin permissions', e);
    }
  }

  // ─── WebSocket Connection for Real-time Notifications ────────────────────────
  let ws = null;
  let wsShouldConnect = false;
  let wsReconnectTimer = null;
  let revenueChartInstance = null;

  function disconnectWebSocket() {
    wsShouldConnect = false;
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (ws) {
      try { ws.close(); } catch (_) {}
      ws = null;
    }
  }

  function connectWebSocket() {
    if (!wsShouldConnect) return;
    if (ws && ws.readyState <= 1) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const tgInitData = window.Telegram?.WebApp?.initData || '';
    const wsQuery = tgInitData ? `?initData=${encodeURIComponent(tgInitData)}` : '';
    const wsUrl = `${protocol}//${window.location.host}/ws/admin${wsQuery}`;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      console.error('WS init error', e);
      return;
    }

    ws.onmessage = (event) => {
      try {
        const { event: type, data } = JSON.parse(event.data);
        if (type === 'new_order') {
          adminToast(`🔔 Yangi buyurtma tushdi!<br>💳 ${money(data.amount, 'UZS')}`, 'info', 5000);
          if (activeTab === 'orders' || activeTab === 'analytics') loadTab();
        } else if (type === 'new_deposit') {
          adminToast(`💰 Yangi depozit!<br>👤 ${escapeHtml(data.username)}<br>💳 ${money(data.amount, 'UZS')}`, 'success', 5000);
          if (activeTab === 'deposits' || activeTab === 'analytics') loadTab();
        }
      } catch (e) {
        console.error('WS parse error', e);
      }
    };

    ws.onclose = (event) => {
      ws = null;
      if (!wsShouldConnect) return;
      if (event.code === 4401 || event.code === 4403) {
        wsShouldConnect = false;
        return;
      }
      if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
      wsReconnectTimer = setTimeout(connectWebSocket, 5000);
    };
  }
  
  // WebSocket connects when admin opens the panel

  // ─── Tab Button Navigation ──────────────────────────────────────────────────
  // Start fetching permissions and websocket when panel opens
  let isInitialized = false;

  function setActiveTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    loadTab();
  }

  document.querySelectorAll('.admin-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  $('#adminBack').addEventListener('click', () => {
    disconnectWebSocket();
    document.body.classList.remove('admin-open');
    view.classList.remove('active');
    document.querySelector('#profileView')?.classList.add('active');
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === 'profile'));
    document.querySelector('.bottom-nav')?.classList.remove('hidden');
    if (window.location.hash === '#admin') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  });

  $('#adminRefreshBtn')?.addEventListener('click', async () => {
    const btn = $('#adminRefreshBtn');
    if (btn) btn.classList.add('is-spinning');
    try {
      await loadTab();
    } finally {
      setTimeout(() => btn?.classList.remove('is-spinning'), 350);
    }
  });

  async function loadTab() {
    content.innerHTML = `<p class="empty">${t('loading')}</p>`;
    try {
      if (activeTab === 'analytics') await renderAnalytics();
      else if (activeTab === 'deposits') await renderDeposits();
      else if (activeTab === 'orders') await renderOrders();
      else if (activeTab === 'products') await renderProducts();
      else if (activeTab === 'categories') await renderCategories();
      else if (activeTab === 'promos') await renderPromos();
      else if (activeTab === 'broadcast') await renderBroadcast();
      else if (activeTab === 'users') await renderUsers();
      else if (activeTab === 'admins') await renderAdmins();
      else if (activeTab === 'payment-methods') await renderPaymentMethods();
      else if (activeTab === 'settings') await renderSettings();
      else if (activeTab === 'export') await renderExport();
      else if (activeTab === 'logs') await renderLogs();
      else if (activeTab === 'stats') await renderStats();
      else if (activeTab === 'start-config') await renderStartConfig();
    } catch (error) {
      content.innerHTML = `<p class="check-result error">${escapeHtml(error?.message || 'Xatolik yuz berdi')}</p>`;
    }
  }

  // ─── Deposits ───────────────────────────────────────────────────────────────
  async function renderDeposits() {
    const { status, paymentMethod } = getDepositFilters();
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (paymentMethod) params.append('paymentMethod', paymentMethod);

    const data = await api(`/admin/deposits?${params}`);
    const deposits = data.deposits || [];

    content.innerHTML = `
      <h3 class="admin-section-title">Depozitlar (${deposits.length})</h3>
      <div class="admin-filters">
        <select id="depositStatusFilter" class="filter-select">
          <option value="">Barcha statuslar</option>
          <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
          <option value="paid" ${status === 'paid' ? 'selected' : ''}>Paid</option>
          <option value="cancelled" ${status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
          <option value="expired" ${status === 'expired' ? 'selected' : ''}>Expired</option>
          <option value="failed" ${status === 'failed' ? 'selected' : ''}>Failed</option>
        </select>
        <select id="depositMethodFilter" class="filter-select">
          <option value="">Barcha usullar</option>
          <option value="manual" ${paymentMethod === 'manual' ? 'selected' : ''}>Manual</option>
          <option value="auto" ${paymentMethod === 'auto' ? 'selected' : ''}>Auto</option>
        </select>
      </div>
      <div class="admin-list">
        ${deposits.map((d) => `
          <article class="admin-row">
            <div>
              <strong>#${d.id}</strong>
              <p>@${escapeHtml(d.username || d.telegram_id)} · ${money(d.amount, 'UZS')}</p>
              <p style="font-size: 12px; color: var(--muted);">
                ${escapeHtml((d.payment_method || 'manual').toUpperCase())} · <span class="deposit-status ${escapeHtml(d.status)}">${escapeHtml(d.status)}</span>
              </p>
              ${d.order_id ? `<p style="font-size:12px;color:var(--accent);">Order ID: ${d.order_id}</p>` : ''}
              ${d.unique_amount ? `<p style="font-size:12px;color:var(--accent);">Unikal summa: ${Number(d.unique_amount).toLocaleString('en-US')}</p>` : ''}
              ${d.receipt_image ? `<a href="${escapeHtml(d.receipt_image)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);font-size:12px;">🧾 Chekni ko'rish</a>` : ''}
              ${d.card_info ? `<p style="font-size:11px;color:var(--muted);">${(() => { try { const p = JSON.parse(d.card_info); return p.cardNumber || d.card_info; } catch(e) { return String(d.card_info).replace(/<\/?[^>]+(>|$)/g, ''); } })()}</p>` : ''}
              <p style="font-size:11px;color:var(--muted);">${new Date(d.created_at).toLocaleString()}</p>
              ${d.expires_at ? `<p style="font-size:11px;color:var(--muted);">Tugash: ${new Date(d.expires_at).toLocaleString()}</p>` : ''}
              ${d.cancel_reason ? `<p style="font-size:11px;color:#ef4444;">Sabab: ${escapeHtml(d.cancel_reason)}</p>` : ''}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${d.status === 'pending' && d.payment_method === 'manual' ? `
                <button class="primary small" data-approve-deposit="${d.id}">✓ Tasdiqlash</button>
                <button class="ghost small" data-reject-deposit="${d.id}">✕ Rad etish</button>
              ` : ''}
              ${d.status === 'pending' && d.payment_method === 'auto' ? `<span style="color:var(--accent);font-size:12px;">⏳ AutoPayCard kutmoqda</span>` : ''}
              ${d.status === 'paid' ? `<span style="color:#22c55e;font-size:12px;">✓ Tasdiqlangan</span>` : ''}
              ${d.status === 'cancelled' ? `<span style="color:#ef4444;font-size:12px;">✕ Rad etilgan</span>` : ''}
              ${d.status === 'expired' ? `<span style="color:#fbbf24;font-size:12px;">⏰ Muddati tugagan</span>` : ''}
            </div>
          </article>
        `).join('') || `<p class="empty">Depozitlar yo'q</p>`}
      </div>
    `;

    const statusFilter = content.querySelector('#depositStatusFilter');
    const methodFilter = content.querySelector('#depositMethodFilter');
    if (statusFilter) statusFilter.addEventListener('change', () => { setDepositFilters(statusFilter.value, methodFilter.value); loadTab(); });
    if (methodFilter) methodFilter.addEventListener('change', () => { setDepositFilters(statusFilter.value, methodFilter.value); loadTab(); });

    content.querySelectorAll('[data-approve-deposit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await adminModal({
          title: '✓ Depozitni tasdiqlash',
          body: `#${btn.dataset.approveDeposit} raqamli depozitni tasdiqlaysizmi?`,
          confirmText: 'Tasdiqlash',
          onConfirm: async () => {
            btn.disabled = true;
            try {
              await api(`/admin/deposits/${btn.dataset.approveDeposit}/approve`, { method: 'POST', body: '{}' });
              adminToast('Depozit muvaffaqiyatli tasdiqlandi!', 'success');
              await loadTab();
            } catch (e) {
              adminToast(e.message || 'Tasdiqlashda xatolik', 'error');
              btn.disabled = false;
            }
          }
        });
      });
    });

    content.querySelectorAll('[data-reject-deposit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const result = await adminPrompt({
          title: '✕ Depozitni rad etish',
          fields: [{ label: 'Rad etish sababi', placeholder: 'Sabab kiriting...' }],
          confirmText: 'Rad etish'
        });
        if (!result || !result[0]) return;

        btn.disabled = true;
        try {
          await api(`/admin/deposits/${btn.dataset.rejectDeposit}/reject`, {
            method: 'POST',
            body: JSON.stringify({ reason: result[0] })
          });
          adminToast('Depozit rad etildi', 'warning');
          await loadTab();
        } catch (e) {
          adminToast(e.message, 'error');
          btn.disabled = false;
        }
      });
    });
  }

  function getDepositFilters() {
    return {
      status: localStorage.getItem('adminDepositStatusFilter') || '',
      paymentMethod: localStorage.getItem('adminDepositMethodFilter') || ''
    };
  }

  function setDepositFilters(status, paymentMethod) {
    localStorage.setItem('adminDepositStatusFilter', status);
    localStorage.setItem('adminDepositMethodFilter', paymentMethod);
  }

  // ─── Payment Methods (Card Settings) ───────────────────────────────────────
  async function renderCardSettings() {
    const response = await api('/admin/payment-methods');
    const methods = response.methods || [];

    content.innerHTML = `
      <h3 class="admin-section-title">Kartalar Boshqaruvi</h3>
      <button class="primary" data-create-card>Yangi Karta Qo'shish</button>
      <div class="admin-list">
        ${methods.map((m) => `
          <article class="admin-row">
            <div>
              <strong>${m.name}</strong>
              <p>💳 ${m.card_number}</p>
              <p>👤 ${m.card_holder} · 🏦 ${m.bank_name}</p>
              <p>📊 Tartib: ${m.sort_order}</p>
              <span class="status ${m.active ? 'active' : 'inactive'}">${m.active ? 'Faol' : 'Nofaol'}</span>
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-card="${m.id}">Tahrirlash</button>
              <button class="ghost small" data-sort-card="${m.id}">Tartib</button>
              <button class="ghost small" data-toggle-card="${m.id}" data-active="${m.active ? '0' : '1'}">
                ${m.active ? "O'chirish" : 'Yoqish'}
              </button>
              <button class="ghost small danger" data-delete-card="${m.id}">O'chirish</button>
            </div>
          </article>
        `).join('') || "<p class=\"empty\">Kartalar yo'q</p>"}
      </div>
    `;

    content.querySelector('[data-create-card]')?.addEventListener('click', async () => {
      const result = await adminPrompt({
        title: "Yangi Karta Qo'shish",
        fields: [
          { label: 'Karta nomi (Uzcard 1, Humo 2)', placeholder: 'Uzcard 1' },
          { label: 'Karta raqami', placeholder: '8600 **** **** ****' },
          { label: 'Karta egasi', placeholder: 'MOKI', value: 'MOKI' },
          { label: 'Bank nomi', placeholder: 'Uzcard', value: 'Uzcard' },
          { label: 'Tartib raqami', type: 'number', placeholder: '0', value: '0' },
        ],
        confirmText: "Qo'shish"
      });
      if (!result || !result[0]) return;
      try {
        await api('/admin/payment-methods', {
          method: 'POST',
          body: JSON.stringify({ name: result[0], cardNumber: result[1], cardHolder: result[2] || 'MOKI', bankName: result[3] || 'Uzcard', sortOrder: Number(result[4]) || 0 })
        });
        adminToast('Karta muvaffaqiyatli qo\'shildi!', 'success');
        await loadTab();
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    content.querySelectorAll('[data-edit-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const card = methods.find(m => m.id === Number(btn.dataset.editCard));
        const result = await adminPrompt({
          title: 'Kartani Tahrirlash',
          fields: [
            { label: 'Karta nomi', value: card.name },
            { label: 'Karta raqami', value: card.card_number },
            { label: 'Karta egasi', value: card.card_holder },
            { label: 'Bank nomi', value: card.bank_name },
            { label: 'Tartib raqami', type: 'number', value: card.sort_order },
          ],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/payment-methods/${btn.dataset.editCard}`, {
            method: 'PUT',
            body: JSON.stringify({ name: result[0], cardNumber: result[1], cardHolder: result[2], bankName: result[3], sortOrder: Number(result[4]) })
          });
          adminToast('Karta yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-sort-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const card = methods.find(m => m.id === Number(btn.dataset.sortCard));
        const result = await adminPrompt({
          title: 'Tartib raqamini o\'zgartirish',
          fields: [{ label: 'Tartib raqami', type: 'number', value: card.sort_order }],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/payment-methods/${btn.dataset.sortCard}`, {
            method: 'PUT',
            body: JSON.stringify({ sortOrder: Number(result[0]) })
          });
          adminToast('Tartib yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-toggle-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/admin/payment-methods/${btn.dataset.toggleCard}/active`, {
          method: 'PATCH',
          body: JSON.stringify({ active: btn.dataset.active === '1' })
        });
        await loadTab();
      });
    });

    content.querySelectorAll('[data-delete-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const card = methods.find(m => m.id === Number(btn.dataset.deleteCard));
        await adminModal({
          title: "Kartani o'chirish",
          body: `"${card.name}" kartasini o'chirmoqchimisiz? Bu amal qaytarilmaydi!`,
          confirmText: "O'chirish",
          danger: true,
          onConfirm: async () => {
            try {
              await api(`/admin/payment-methods/${btn.dataset.deleteCard}`, { method: 'DELETE' });
              adminToast('Karta o\'chirildi', 'warning');
              await loadTab();
            } catch (err) {
              adminToast(err.message, 'error');
            }
          }
        });
      });
    });
  }

  // ─── Orders ─────────────────────────────────────────────────────────────────
  async function renderOrders() {
    const rows = await api('/admin/orders');
    content.innerHTML = `
      <h3 class="admin-section-title">${t('adminOrders')}</h3>
      <div class="admin-filters">
        <select id="orderStatusFilter" class="admin-filter-select">
          <option value="">Barcha statuslar</option>
          <option value="pending">Kutilmoqda</option>
          <option value="processing">Ishlanmoqda</option>
          <option value="success">Muvaffaqiyatli</option>
          <option value="failed">Xatolik</option>
          <option value="refunded">Qaytarilgan</option>
        </select>
      </div>
      <div class="admin-list">
        ${rows.slice(0, 50).map((o) => `
          <article class="admin-row">
            <div>
              <strong>${escapeHtml(o.public_id)}</strong>
              <p>👤 @${escapeHtml(o.username || o.telegram_id)}</p>
              <p>🎮 ${escapeHtml(o.product_name)} (${escapeHtml(o.category)})</p>
              <p>💵 ${money(o.amount, o.currency)} · 📊 ${escapeHtml(o.status)}</p>
              <p>📅 ${new Date(o.created_at).toLocaleString('uz-UZ')}</p>
            </div>
            <div class="button-group">
              <button class="ghost small" data-set-status="${o.id}">Status</button>
              ${o.status === 'success' ? `<button class="ghost small danger" data-refund="${o.id}">Refund</button>` : ''}
            </div>
          </article>
        `).join('')}
      </div>
    `;

    content.querySelector('#orderStatusFilter')?.addEventListener('change', async (e) => {
      const status = e.target.value;
      const url = status ? `/admin/orders?status=${encodeURIComponent(status)}` : '/admin/orders';
      try {
        const filteredRows = await api(url);
        content.querySelector('.admin-list').innerHTML = filteredRows.slice(0, 50).map((o) => `
          <article class="admin-row">
            <div>
              <strong>${escapeHtml(o.public_id)}</strong>
              <p>👤 @${escapeHtml(o.username || o.telegram_id)}</p>
              <p>🎮 ${escapeHtml(o.product_name)} (${escapeHtml(o.category)})</p>
              <p>💵 ${money(o.amount, o.currency)} · 📊 ${escapeHtml(o.status)}</p>
              <p>📅 ${new Date(o.created_at).toLocaleString('uz-UZ')}</p>
            </div>
            <div class="button-group">
              <button class="ghost small" data-set-status="${o.id}">Status</button>
              ${o.status === 'success' ? `<button class="ghost small danger" data-refund="${o.id}">Refund</button>` : ''}
            </div>
          </article>
        `).join('') || `<p class="empty">Buyurtmalar yo'q</p>`;
        attachOrderEventListeners(filteredRows);
      } catch (err) {
        adminToast(err?.message || 'Buyurtmalarni yuklashda xatolik', 'error');
      }
    });

    attachOrderEventListeners(rows);
  }

  function attachOrderEventListeners(rows) {
    content.querySelectorAll('[data-set-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const result = await adminPrompt({
          title: 'Buyurtma statusini o\'zgartirish',
          fields: [{ label: 'Yangi status (pending, processing, success, failed)', placeholder: 'success' }],
          confirmText: 'O\'zgartirish'
        });
        if (!result || !result[0]) return;
        try {
          await api(`/admin/orders/${btn.dataset.setStatus}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: result[0] })
          });
          adminToast(`Status "${result[0]}" ga o'zgartirildi`, 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-refund]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const result = await adminPrompt({
          title: 'Refund qilish',
          fields: [{ label: 'Refund sababi', placeholder: 'Sabab kiriting...' }],
          confirmText: 'Refund'
        });
        if (!result) return;
        try {
          await api(`/admin/orders/${btn.dataset.refund}/refund`, {
            method: 'POST',
            body: JSON.stringify({ reason: result[0] })
          });
          adminToast('Refund muvaffaqiyatli amalga oshirildi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });
  }

  // ─── Products ────────────────────────────────────────────────────────────────
  async function renderProducts() {
    const rows = await api('/admin/products');
    const categoriesList = [...new Set(rows.map(p => p.category))];
    ['mlbb', 'pubg', 'freefire', 'standoff2', 'stars', 'premium'].forEach(c => {
      if (!categoriesList.includes(c)) categoriesList.push(c);
    });

    let currentCategory = categoriesList[0];

    const renderUI = () => {
      const filteredRows = rows.filter(p => p.category === currentCategory);
      const faolCount = filteredRows.filter(p => p.active).length;

      content.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
          <h3 class="admin-section-title" style="margin:0;">Mahsulotlar</h3>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="syncPricesBtn" class="ghost small">🔄 Sinxronlash</button>
            <button id="importFromApiBtn" class="ghost small">📥 API dan import</button>
            <button id="showManualAddBtn" class="primary small">+ Qo'lda qo'shish</button>
          </div>
        </div>

        <div class="history-tabs" style="margin-bottom:12px; overflow-x:auto; white-space:nowrap; padding-bottom:4px;">
          ${categoriesList.map(c => {
            const count = rows.filter(p => p.category === c).length;
            return `<button class="history-tab ${c === currentCategory ? 'active' : ''}" data-cat="${c}">
              ${c.toUpperCase()} <span style="font-size:11px; opacity:0.7;">(${count})</span>
            </button>`;
          }).join('')}
        </div>

        <div style="display:flex; gap:12px; margin-bottom:16px; font-size:13px; color:var(--muted);">
          <span>Jami: <strong>${filteredRows.length}</strong></span>
          <span>Faol: <strong style="color:#22c55e;">${faolCount}</strong></span>
          <span>Nofaol: <strong style="color:#ef4444;">${filteredRows.length - faolCount}</strong></span>
        </div>

        <div class="admin-list">
          ${filteredRows.length === 0 ? '<p style="text-align:center; color:var(--muted); padding:32px 20px;">Bu kategoriyada hali mahsulotlar yoq.<br><small>📥 API dan import qilish yoki + Qolda qoshish tugmasini bosing</small></p>' : ''}
          ${filteredRows.map((p) => `
            <article class="admin-row" style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
              <div style="flex:1; min-width:0;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <strong>${p.is_popular ? '🔥 ' : ''}${p.name}</strong>
                  <span class="status ${p.active ? 'active' : 'inactive'}" style="font-size:11px;">${p.active ? 'Faol' : 'Nofaol'}</span>
                </div>
                <p style="font-size:12px; margin-top:2px; color:var(--muted);">
                  ${money(p.price, p.currency)} · SKU: ${p.sku} · ${p.market || 'default'} · #${p.sort_order}
                </p>
              </div>
              <div class="button-group" style="flex-shrink:0;">
                <button class="ghost small" data-edit-product="${p.id}" title="Tahrirlash">✏️</button>
                <button class="ghost small" data-toggle-product="${p.id}" data-active="${p.active ? '0' : '1'}" title="${p.active ? 'Ochirish' : 'Yoqish'}">
                  ${p.active ? '⏸️' : '▶️'}
                </button>
                <button class="ghost small danger" data-delete-product="${p.id}" title="Ochirish">🗑️</button>
              </div>
            </article>
          `).join('')}
        </div>
      `;

      // ── Tab switching ──
      content.querySelectorAll('.history-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          currentCategory = tab.dataset.cat;
          renderUI();
        });
      });

      // ── Sync prices ──
      content.querySelector('#syncPricesBtn')?.addEventListener('click', async () => {
        const confirmResult = await adminPrompt({
          title: '🔄 Narxlarni API bilan sinxronlash',
          fields: [],
          confirmText: 'Sinxronlash'
        });
        if (confirmResult === null || confirmResult === undefined) return;

        const syncBtn = content.querySelector('#syncPricesBtn');
        syncBtn.textContent = '⏳ Sinxronlanmoqda...';
        syncBtn.disabled = true;

        try {
          const result = await api('/admin/products/sync-prices', {
            method: 'POST',
            body: JSON.stringify({ category: currentCategory })
          });

          if (result.details && result.details.length > 0) {
            const changesText = result.details.map(d =>
              d.name + ': ' + money(d.old_price) + ' → ' + money(d.new_price)
            ).join(', ');
            adminToast(result.updated + ' ta narx yangilandi! ' + changesText, 'success');
          } else {
            adminToast('Barcha narxlar allaqachon togri.', 'info');
          }
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
          syncBtn.textContent = '🔄 Sinxronlash';
          syncBtn.disabled = false;
        }
      });

      // ── Import from API ──
      content.querySelector('#importFromApiBtn')?.addEventListener('click', async () => {
        const importBtn = content.querySelector('#importFromApiBtn');
        importBtn.textContent = '⏳ Yuklanmoqda...';
        importBtn.disabled = true;

        try {
          const apiProducts = await api('/admin/api-products?category=' + currentCategory);

          if (!apiProducts || apiProducts.length === 0) {
            adminToast('Bu kategoriyada API mahsulotlari topilmadi', 'info');
            importBtn.textContent = '📥 API dan import';
            importBtn.disabled = false;
            return;
          }

          const notAdded = apiProducts.filter(p => !p.already_added);
          const alreadyAdded = apiProducts.filter(p => p.already_added);

          let modalHtml = '<div style="max-height:400px; overflow-y:auto;">';
          modalHtml += '<p style="font-size:13px; color:var(--muted); margin-bottom:12px;">';
          modalHtml += 'Jami: ' + apiProducts.length + ' ta | Yangi: <strong style="color:#22c55e;">' + notAdded.length + '</strong> | Mavjud: ' + alreadyAdded.length;
          modalHtml += '</p>';

          if (notAdded.length === 0) {
            modalHtml += '<p style="text-align:center; padding:20px; color:var(--muted);">Barcha mahsulotlar allaqachon qoshilgan ✅</p>';
          }

          notAdded.forEach(p => {
            modalHtml += '<div class="admin-row" style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; margin-bottom:6px;">';
            modalHtml += '<div><strong>' + p.name + '</strong>';
            modalHtml += '<p style="font-size:12px; color:var(--muted);">ID: ' + p.external_id + ' · ' + money(p.price) + '</p></div>';
            modalHtml += '<button class="primary small api-import-btn" data-ext-id="' + p.external_id + '" data-name="' + p.name + '" data-price="' + p.price + '" data-market="' + (p.market || 'default') + '">+ Qoshish</button>';
            modalHtml += '</div>';
          });

          if (alreadyAdded.length > 0) {
            modalHtml += '<details style="margin-top:12px;"><summary style="cursor:pointer; font-size:13px; color:var(--muted);">Allaqachon qoshilganlar (' + alreadyAdded.length + ')</summary>';
            alreadyAdded.forEach(p => {
              modalHtml += '<div style="padding:6px 12px; font-size:12px; color:var(--muted);">✅ ' + p.name + ' — ' + money(p.price) + '</div>';
            });
            modalHtml += '</details>';
          }

          modalHtml += '</div>';

          await adminModal({
            title: '📥 API Mahsulotlari — ' + currentCategory.toUpperCase(),
            body: modalHtml,
            confirmText: 'Yopish',
            html: true
          });

          // Attach click handlers for import buttons
          document.querySelectorAll('.api-import-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
              e.stopPropagation();
              const extId = btn.dataset.extId;
              const name = btn.dataset.name;
              const price = btn.dataset.price;
              const market = btn.dataset.market;
              btn.disabled = true;
              btn.textContent = '⏳...';
              try {
                await api('/admin/products', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: name,
                    sku: extId,
                    category: currentCategory,
                    market: market,
                    price: Number(price),
                    external_product_id: extId,
                    fields: currentCategory === 'mlbb' ? ['playerId', 'serverId'] : ['playerId'],
                    sort_order: 0
                  })
                });
                btn.textContent = '✅ Qoshildi';
                btn.classList.remove('primary');
                btn.classList.add('ghost');
                adminToast('"' + name + '" qoshildi!', 'success');
              } catch (err) {
                btn.disabled = false;
                btn.textContent = '+ Qoshish';
                adminToast(err.message, 'error');
              }
            });
          });
        } catch (err) {
          adminToast(err.message, 'error');
        } finally {
          importBtn.textContent = '📥 API dan import';
          importBtn.disabled = false;
        }
      });

      // ── Manual Add ──
      content.querySelector('#showManualAddBtn')?.addEventListener('click', async () => {
        const result = await adminPrompt({
          title: 'Yangi mahsulotni qolda qoshish',
          fields: [
            { label: 'Mahsulot nomi', value: '' },
            { label: 'SKU', value: '' },
            { label: 'Narx', type: 'number', value: 0 },
            { label: 'External ID (ixtiyoriy)', value: '' },
            { label: 'Tartib raqami', type: 'number', value: 0 }
          ],
          confirmText: 'Qoshish'
        });
        if (!result) return;
        try {
          await api('/admin/products', {
            method: 'POST',
            body: JSON.stringify({
              name: result[0],
              sku: result[1],
              category: currentCategory,
              market: 'default',
              price: Number(result[2]),
              external_product_id: result[3] || result[1],
              fields: currentCategory === 'mlbb' ? ['playerId', 'serverId'] : ['playerId'],
              sort_order: Number(result[4]) || 0
            })
          });
          adminToast('Mahsulot qoshildi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });

      // ── Toggle active ──
      content.querySelectorAll('[data-toggle-product]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await api('/admin/products/' + btn.dataset.toggleProduct + '/active', {
            method: 'PATCH',
            body: JSON.stringify({ active: btn.dataset.active === '1' })
          });
          adminToast('Mahsulot holati ozgartirildi', 'info');
          await loadTab();
        });
      });

      // ── Delete ──
      content.querySelectorAll('[data-delete-product]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await adminModal({
            title: "Mahsulotni o'chirish",
            body: "Bu mahsulotni o'chirmoqchimisiz? Bu amal qaytarilmaydi!",
            confirmText: "O'chirish",
            danger: true,
            onConfirm: async () => {
              try {
                await api('/admin/products/' + btn.dataset.deleteProduct, { method: 'DELETE' });
                adminToast('Mahsulot ochirildi', 'warning');
                await loadTab();
              } catch (err) {
                adminToast(err.message, 'error');
              }
            }
          });
        });
      });

      // ── Edit ──
      content.querySelectorAll('[data-edit-product]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const product = rows.find(p => p.id === Number(btn.dataset.editProduct));
          const result = await adminPrompt({
            title: '✏️ Mahsulotni tahrirlash',
            fields: [
              { label: 'Mahsulot nomi', value: product.name },
              { label: 'Narx', type: 'number', value: product.price },
              { label: 'SKU', value: product.sku },
              { label: 'Tartib raqami', type: 'number', value: product.sort_order }
            ],
            confirmText: 'Saqlash'
          });
          if (!result) return;
          try {
            await api('/admin/products/' + btn.dataset.editProduct, {
              method: 'PUT',
              body: JSON.stringify({
                name: result[0],
                price: Number(result[1]),
                sku: result[2],
                sort_order: Number(result[3])
              })
            });
            adminToast('Mahsulot yangilandi!', 'success');
            await loadTab();
          } catch (err) {
            adminToast(err.message, 'error');
          }
        });
      });
    };

    renderUI();
  }

  // ─── Categories ──────────────────────────────────────────────────────────────
  async function renderCategories() {
    const rows = await api('/admin/categories');
    content.innerHTML = `
      <h3 class="admin-section-title">Kategoriyalar Boshqaruvi</h3>
      <button class="primary" data-create-category>Yangi Kategoriya Qo'shish</button>
      <div class="admin-list">
        ${rows.map((c) => `
          <article class="admin-row">
            <div>
              <strong>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</strong>
              <p>ID: ${c.id} · Tartib: ${c.sort_order}</p>
              <p style="color:var(--accent);">Ustama: +${c.markup_percent || 0}%</p>
              <span class="status ${c.active ? 'active' : 'inactive'}">${c.active ? 'Faol' : 'Nofaol'}</span>
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-category="${c.id}">Tahrirlash</button>
              <button class="ghost small" data-markup-category="${c.id}">Ustama %</button>
              <button class="ghost small" data-upload-category="${c.id}">Rasm Yuklash</button>
              <button class="ghost small" data-sort-category="${c.id}">Tartib</button>
              <button class="ghost small" data-toggle-category="${c.id}" data-active="${c.active ? '0' : '1'}">
                ${c.active ? 'Nofaol' : 'Yoqish'}
              </button>
              <button class="ghost small danger" data-delete-category="${c.id}">O'chirish</button>
            </div>
          </article>
        `).join('')}
      </div>
    `;

    content.querySelectorAll('[data-toggle-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/admin/categories/${btn.dataset.toggleCategory}/active`, {
            method: 'PATCH',
            body: JSON.stringify({ active: btn.dataset.active === '1' })
          });
          if (window.refreshCategories) await window.refreshCategories();
          adminToast("Kategoriya holati o'zgartirildi", 'info');
          await loadTab();
        } catch (err) {
          adminToast(err?.message || 'Xatolik yuz berdi', 'error');
        }
      });
    });

    content.querySelectorAll('[data-upload-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const categoryId = btn.dataset.uploadCategory;
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.style.display = 'none';
        fileInput.addEventListener('change', async (e) => {
          const file = e.target.files[0];
          fileInput.remove();
          if (!file) return;
          const reader = new FileReader();
          reader.onload = async (event) => {
            try {
              await api(`/admin/categories/${categoryId}/upload-image`, {
                method: 'POST',
                body: JSON.stringify({ image_url: event.target.result })
              });
              if (window.refreshCategories) await window.refreshCategories();
              adminToast('Rasm muvaffaqiyatli yuklandi!', 'success');
              await loadTab();
            } catch (error) {
              adminToast('Rasm yuklashda xatolik: ' + error.message, 'error');
            }
          };
          reader.readAsDataURL(file);
        });
        document.body.appendChild(fileInput);
        fileInput.click();
      });
    });

    content.querySelectorAll('[data-sort-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const category = rows.find(c => c.id === btn.dataset.sortCategory);
        const result = await adminPrompt({
          title: 'Tartib raqamini o\'zgartirish',
          fields: [{ label: 'Tartib raqami', type: 'number', value: category?.sort_order || 0 }],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/categories/${btn.dataset.sortCategory}/sort-order`, {
            method: 'PATCH',
            body: JSON.stringify({ sort_order: Number(result[0]) })
          });
          adminToast('Tartib yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-markup-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const category = rows.find(c => c.id === btn.dataset.markupCategory);
        const result = await adminPrompt({
          title: 'Ustama foizini belgilash',
          fields: [{ label: 'Foiz (%)', type: 'number', value: category?.markup_percent || 0 }],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/categories/${btn.dataset.markupCategory}/markup`, {
            method: 'PATCH',
            body: JSON.stringify({ markup_percent: Number(result[0]) })
          });
          adminToast('Ustama yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelector('[data-create-category]')?.addEventListener('click', async () => {
      const result = await adminPrompt({
        title: "Yangi Kategoriya Qo'shish",
        fields: [
          { label: 'Kategoriya ID (mlbb, pubg)', placeholder: 'mlbb' },
          { label: 'Kategoriya nomi', placeholder: 'Mobile Legends' },
          { label: 'Icon emoji', placeholder: '🎮', value: '🎮' },
          { label: 'Tartib raqami', type: 'number', placeholder: '99', value: '99' },
        ],
        confirmText: "Qo'shish"
      });
      if (!result || !result[0]) return;
      try {
        await api('/admin/categories', {
          method: 'POST',
          body: JSON.stringify({ id: result[0], name: result[1], icon: result[2] || '🎮', sort_order: Number(result[3]) || 99 })
        });
        if (window.refreshCategories) await window.refreshCategories();
        adminToast('Kategoriya muvaffaqiyatli qo\'shildi!', 'success');
        await loadTab();
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    content.querySelectorAll('[data-edit-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const category = rows.find(c => c.id === btn.dataset.editCategory);
        const result = await adminPrompt({
          title: 'Kategoriyani tahrirlash',
          fields: [
            { label: 'Kategoriya nomi', value: category?.name || '' },
            { label: 'Icon emoji', value: category?.icon || '🎮' },
            { label: 'Tartib raqami', type: 'number', value: category?.sort_order || 0 },
          ],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/categories/${btn.dataset.editCategory}`, {
            method: 'PUT',
            body: JSON.stringify({ name: result[0], icon: result[1], sort_order: Number(result[2]) })
          });
          if (window.refreshCategories) await window.refreshCategories();
          adminToast('Kategoriya yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-delete-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const category = rows.find(c => c.id === btn.dataset.deleteCategory);
        await adminModal({
          title: "Kategoriyani o'chirish",
          body: `"${category?.name}" kategoriyasini o'chirmoqchimisiz? Bu amal qaytarilmaydi!`,
          confirmText: "O'chirish",
          danger: true,
          onConfirm: async () => {
            try {
              await api(`/admin/categories/${btn.dataset.deleteCategory}`, { method: 'DELETE' });
              if (window.refreshCategories) await window.refreshCategories();
              adminToast('Kategoriya o\'chirildi', 'warning');
              await loadTab();
            } catch (err) {
              adminToast(err.message, 'error');
            }
          }
        });
      });
    });
  }

  // ─── Analytics ───────────────────────────────────────────────────────────────
  async function renderAnalytics() {
    const stats = await api('/admin/analytics/dashboard');
    content.innerHTML = `
      <h3 class="admin-section-title">Analytics Dashboard</h3>
      <div class="admin-stats-grid">
        <div class="stat-card"><h4>Foydalanuvchilar</h4><p class="stat-value">${stats.users?.total || 0}</p><p class="stat-label">Jami</p></div>
        <div class="stat-card"><h4>Buyurtmalar</h4><p class="stat-value">${stats.orders?.total || 0}</p><p class="stat-label">Jami · Bugun: ${stats.orders?.today || 0}</p></div>
        <div class="stat-card"><h4>Daromad</h4><p class="stat-value">${money(stats.revenue?.total || 0)}</p><p class="stat-label">Jami · Bugun: ${money(stats.revenue?.today || 0)}</p></div>
        <div class="stat-card"><h4>Depozitlar</h4><p class="stat-value">${stats.deposits?.total || 0}</p><p class="stat-label">Jami · Kutilmoqda: ${stats.deposits?.pending || 0}</p></div>
      </div>
      <div class="admin-list">
        <h4>Top Mahsulotlar</h4>
        ${stats.topProducts?.map(p => `
          <article class="admin-row">
            <div><strong>${p.name}</strong><p>${p.category} · Sotilgan: ${p.sales || 0} · Daromad: ${money(p.revenue || 0)}</p></div>
          </article>
        `).join('') || "<p class=\"empty\">Ma'lumot yo'q</p>"}
      </div>
    `;
  }

  // ─── Promos ──────────────────────────────────────────────────────────────────
  async function renderPromos() {
    const rows = await api('/admin/promos');
    content.innerHTML = `
      <h3 class="admin-section-title">${t('adminPromos')}</h3>
      <form id="adminPromoForm" class="admin-form">
        <input name="code" placeholder="PROMO2026 (Maxsus kod)" required />
        <select name="type" class="admin-filter-select" id="promoTypeSelect">
          <option value="balance">Balans to'ldirish (so'm)</option>
          <option value="discount">Buyurtmaga chegirma (%)</option>
        </select>
        
        <div id="promoAmountGroup" style="display:flex; flex-direction:column; gap:8px;">
          <input name="amount" type="number" placeholder="Summa (so'm)" />
        </div>
        
        <div id="promoDiscountGroup" style="display:none; flex-direction:column; gap:8px;">
          <input name="discount_percent" type="number" placeholder="Chegirma foizi (%)" max="100" />
          <input name="min_order_amount" type="number" placeholder="Min. buyurtma summasi" />
        </div>

        <input name="max_redemptions" type="number" placeholder="Maks. foydalanish soni (ixtiyoriy)" />
        <button type="submit" class="primary">${t('adminAddPromo')}</button>
      </form>
      <div class="admin-list">
        ${rows.map((p) => `
          <article class="admin-row">
            <div>
              <strong>${escapeHtml(p.code)}</strong> <span style="font-size:11px; padding:2px 6px; background:var(--bg-secondary); border-radius:4px;">${p.type === 'discount' ? 'Chegirma %' : 'Balans'}</span>
              <p>${p.type === 'discount' ? `${p.discount_percent}% chegirma (Min: ${money(p.min_order_amount)})` : money(p.amount)}</p>
              <p style="font-size:12px; color:var(--muted);">Ishlatildi: ${p.redeemed_count}/${p.max_redemptions || '∞'}</p>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="ghost small" data-toggle-promo="${p.id}" data-active="${p.active ? '0' : '1'}" style="min-width:80px;">
                ${p.active ? t('adminDeactivate') : t('adminActivate')}
              </button>
              <button class="ghost small" data-delete-promo="${p.id}" style="color:#e74c3c;border-color:#e74c3c;min-width:36px;" title="O'chirish">&#x1F5D1;</button>
            </div>
          </article>
        `).join('')}
      </div>
    `;

    const typeSelect = content.querySelector('#promoTypeSelect');
    const amountGroup = content.querySelector('#promoAmountGroup');
    const discountGroup = content.querySelector('#promoDiscountGroup');

    typeSelect.addEventListener('change', (e) => {
      if (e.target.value === 'discount') {
        amountGroup.style.display = 'none';
        discountGroup.style.display = 'flex';
      } else {
        amountGroup.style.display = 'flex';
        discountGroup.style.display = 'none';
      }
    });

    content.querySelector('#adminPromoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const type = fd.get('type');
      const body = {
        code: fd.get('code'),
        type: type,
        max_redemptions: fd.get('max_redemptions') ? Number(fd.get('max_redemptions')) : null
      };

      if (type === 'discount') {
        body.discount_percent = Number(fd.get('discount_percent') || 0);
        body.min_order_amount = Number(fd.get('min_order_amount') || 0);
        body.amount = 0;
      } else {
        body.amount = Number(fd.get('amount') || 0);
      }

      try {
        await api('/admin/promos', {
          method: 'POST',
          body: JSON.stringify(body)
        });
        e.target.reset();
        adminToast('Promo kod qo\'shildi!', 'success');
        await loadTab();
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    content.querySelectorAll('[data-toggle-promo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api('/admin/promos/' + btn.dataset.togglePromo + '/active', {
            method: 'PUT',
            body: JSON.stringify({ active: btn.dataset.active === '1' })
          });
          adminToast("Promo kod holati o'zgartirildi", 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message || 'Xatolik', 'error');
        }
      });
    });

    content.querySelectorAll('[data-delete-promo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm("Bu promo kodni o'chirishni tasdiqlaysizmi?")) return;
        try {
          await api('/admin/promos/' + btn.dataset.deletePromo, { method: 'DELETE' });
          adminToast("Promo kod o'chirildi", 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message || 'Xatolik', 'error');
        }
      });
    });
  }

  // ─── Broadcast ───────────────────────────────────────────────────────────────
  async function renderBroadcast() {
    content.innerHTML = `
      <h3 class="admin-section-title">📢 Segmentlangan Xabar Yuborish</h3>
      <div class="admin-form">
        <label style="font-size:14px; font-weight:500;">Qabul qiluvchilar (Segment):</label>
        <select id="adminBroadcastSegment" class="admin-filter-select">
          <option value="all">Barcha foydalanuvchilar</option>
          <option value="active_buyers">Faol xaridorlar (Oxirgi 30 kunda xarid qilganlar)</option>
          <option value="has_balance">Balansi borlar (Lekin 30 kunda xarid qilmaganlar)</option>
          <option value="inactive">Nofaollar (60 kundan beri xarid qilmaganlar)</option>
        </select>
        <p id="adminBroadcastCount" style="font-size:13px; color:var(--accent);">Hisoblanmoqda...</p>

        <textarea id="adminBroadcastText" rows="6" placeholder="Xabar matni (HTML format qo'llab-quvvatlanadi)..." style="margin-top:12px;"></textarea>
        <button id="adminBroadcastSend" class="primary" style="margin-top:8px;">📤 Xabarni yuborish</button>
      </div>
      <p id="adminBroadcastResult" class="check-result"></p>
    `;

    const segmentSelect = $('#adminBroadcastSegment');
    const countEl = $('#adminBroadcastCount');
    const sendBtn = $('#adminBroadcastSend');

    const updateCount = async () => {
      countEl.textContent = 'Hisoblanmoqda...';
      try {
        const data = await api(`/admin/broadcast/count?segment=${segmentSelect.value}`);
        countEl.textContent = `Taxminiy qabul qiluvchilar soni: ${data.count} ta foydalanuvchi`;
      } catch (e) {
        countEl.textContent = 'Hisoblashda xatolik: ' + e.message;
      }
    };

    segmentSelect.addEventListener('change', updateCount);
    updateCount();

    sendBtn.addEventListener('click', async () => {
      const message = $('#adminBroadcastText').value.trim();
      if (!message) return adminToast('Xabar matni bo\'sh bo\'lishi mumkin emas', 'error');
      
      const confirm = await adminPrompt({
        title: 'Tasdiqlash',
        body: 'Haqiqatan ham ushbu xabarni yubormoqchimisiz? Bu jarayon biroz vaqt olishi mumkin.',
        confirmText: 'Yuborish'
      });
      if (!confirm) return;

      sendBtn.disabled = true;
      sendBtn.textContent = 'Yuborilmoqda...';
      $('#adminBroadcastResult').textContent = 'Yuborilmoqda, iltimos kuting...';

      try {
        const data = await api('/admin/broadcast', { 
          method: 'POST', 
          body: JSON.stringify({ message, segment: segmentSelect.value }) 
        });
        adminToast(`Muvaffaqiyatli: ${data.sent} ta yuborildi, ${data.failed} ta xato`, 'success');
        $('#adminBroadcastResult').textContent = `Yuborildi: ${data.sent} ta. Bloklaganlar/Xato: ${data.failed} ta.`;
      } catch (e) {
        adminToast(e.message, 'error');
        $('#adminBroadcastResult').textContent = e.message;
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = '📤 Xabarni yuborish';
      }
    });
  }

  // ─── Users ───────────────────────────────────────────────────────────────────
  async function renderUsers() {
    const rows = await api('/admin/users');
    content.innerHTML = `
      <h3 class="admin-section-title">${t('adminUsers')} (${rows.length})</h3>
      <div class="admin-filters">
        <input type="text" id="userSearchInput" placeholder="Qidirish (username, telegram_id)..." class="admin-filter-input" />
        <select id="userStatusFilter" class="admin-filter-select">
          <option value="">Barcha holatlar</option>
          <option value="active">Faol</option>
          <option value="banned">Banned</option>
        </select>
        <input type="number" id="userMinBalance" placeholder="Min balans" class="admin-filter-input" />
        <input type="number" id="userMaxBalance" placeholder="Max balans" class="admin-filter-input" />
        <input type="date" id="userStartDate" class="admin-filter-input" />
        <input type="date" id="userEndDate" class="admin-filter-input" />
        <button id="userSearchBtn" class="ghost small">Qidirish</button>
        <button id="userResetBtn" class="ghost small">Qaytarish</button>
        <button id="exportUsersBtn" class="ghost small primary">Export CSV</button>
      </div>
      <div class="bulk-actions">
        <label class="bulk-select-all">
          <input type="checkbox" id="selectAllUsers" />
          <span>Barchasini tanlash</span>
        </label>
        <div class="bulk-buttons">
          <button id="bulkBanUsers" class="ghost small danger" disabled>Bulk Ban</button>
          <button id="bulkUnbanUsers" class="ghost small" disabled>Bulk Unban</button>
          <button id="bulkDeleteUsers" class="ghost small danger" disabled>Bulk Delete</button>
        </div>
      </div>
      <div class="admin-list">
        ${rows.slice(0, 80).map((u) => `
          <article class="admin-row">
            <div class="row-checkbox"><input type="checkbox" class="user-checkbox" data-user-id="${u.id}" /></div>
            <div class="row-content">
              <strong>@${escapeHtml(u.username || u.telegram_id)}</strong>
              <p>💰 ${money(u.balance)} · 📋 ${escapeHtml(u.referral_code || 'N/A')}</p>
              <p>📅 ${new Date(u.created_at).toLocaleString('uz-UZ')}</p>
              ${u.banned ? `<p class="status inactive">🚫 BANNED: ${escapeHtml(u.ban_reason || "Sabab ko'rsatilmagan")}</p>` : ''}
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-balance="${u.id}">Balans</button>
              ${u.banned
                ? `<button class="ghost small" data-unban-user="${u.id}">Unban</button>`
                : `<button class="ghost small danger" data-ban-user="${u.id}">Ban</button>`}
            </div>
          </article>
        `).join('')}
      </div>
    `;

    content.querySelector('#userSearchBtn')?.addEventListener('click', async () => {
      const query = content.querySelector('#userSearchInput').value;
      const status = content.querySelector('#userStatusFilter').value;
      const minBalance = content.querySelector('#userMinBalance').value;
      const maxBalance = content.querySelector('#userMaxBalance').value;
      const startDate = content.querySelector('#userStartDate').value;
      const endDate = content.querySelector('#userEndDate').value;
      const params = new URLSearchParams();
      if (query) params.append('q', query);
      if (status) params.append('status', status);
      if (minBalance) params.append('minBalance', minBalance);
      if (maxBalance) params.append('maxBalance', maxBalance);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      try {
        const searchResults = await api(`/admin/users/search?${params.toString()}`);
        content.querySelector('.admin-list').innerHTML = searchResults.map((u) => `
          <article class="admin-row">
            <div class="row-checkbox"><input type="checkbox" class="user-checkbox" data-user-id="${u.id}" /></div>
            <div class="row-content">
              <strong>@${escapeHtml(u.username || u.telegram_id)}</strong>
              <p>💰 ${money(u.balance)} · 📋 ${escapeHtml(u.referral_code || 'N/A')}</p>
              <p>📅 ${new Date(u.created_at).toLocaleString('uz-UZ')}</p>
              ${u.banned ? `<p class="status inactive">🚫 BANNED: ${escapeHtml(u.ban_reason || "Sabab ko'rsatilmagan")}</p>` : ''}
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-balance="${u.id}">Balans</button>
              ${u.banned
                ? `<button class="ghost small" data-unban-user="${u.id}">Unban</button>`
                : `<button class="ghost small danger" data-ban-user="${u.id}">Ban</button>`}
            </div>
          </article>
        `).join('');
        if (selectAllCheckbox) selectAllCheckbox.checked = false;
        content.querySelectorAll('.user-checkbox').forEach(cb => cb.addEventListener('change', updateBulkButtons));
        updateBulkButtons();
        attachUserEventListeners(searchResults);
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    content.querySelector('#userResetBtn')?.addEventListener('click', async () => {
      content.querySelector('#userSearchInput').value = '';
      await loadTab();
    });

    content.querySelector('#exportUsersBtn')?.addEventListener('click', async () => {
      try {
        const status = content.querySelector('#userStatusFilter').value;
        const startDate = content.querySelector('#userStartDate').value;
        const endDate = content.querySelector('#userEndDate').value;
        const params = new URLSearchParams();
        if (status === 'banned') params.append('bannedOnly', 'true');
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);
        const headers = {};
        const tgInitData = window.Telegram?.WebApp?.initData || '';
        if (tgInitData) headers['x-telegram-init-data'] = tgInitData;
        const response = await fetch(`/api/admin/export/users?${params.toString()}`, { credentials: 'same-origin', headers });
        if (!response.ok) throw new Error('Eksport qilishda xatolik');
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'users.csv';
        document.body.appendChild(a); a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        adminToast('CSV fayli yuklab olindi!', 'success');
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    const selectAllCheckbox = content.querySelector('#selectAllUsers');
    const userCheckboxes = content.querySelectorAll('.user-checkbox');
    const bulkButtons = {
      ban: content.querySelector('#bulkBanUsers'),
      unban: content.querySelector('#bulkUnbanUsers'),
      delete: content.querySelector('#bulkDeleteUsers')
    };

    function updateBulkButtons() {
      const selectedCount = content.querySelectorAll('.user-checkbox:checked').length;
      if (bulkButtons.ban) bulkButtons.ban.disabled = selectedCount === 0;
      if (bulkButtons.unban) bulkButtons.unban.disabled = selectedCount === 0;
      if (bulkButtons.delete) bulkButtons.delete.disabled = selectedCount === 0;
    }

    selectAllCheckbox?.addEventListener('change', (e) => {
      content.querySelectorAll('.user-checkbox').forEach(cb => { cb.checked = e.target.checked; });
      updateBulkButtons();
    });
    userCheckboxes.forEach(cb => cb.addEventListener('change', updateBulkButtons));

    bulkButtons.ban?.addEventListener('click', async () => {
      const selectedIds = Array.from(content.querySelectorAll('.user-checkbox:checked')).map(cb => cb.dataset.userId);
      if (!selectedIds.length) return;
      const result = await adminPrompt({
        title: `${selectedIds.length} ta foydalanuvchini ban qilish`,
        fields: [{ label: 'Ban sababi', value: 'Admin qarori' }],
        confirmText: 'Ban qilish'
      });
      if (!result) return;
      try {
        await api('/admin/users/bulk-ban', { method: 'POST', body: JSON.stringify({ userIds: selectedIds, reason: result[0] }) });
        adminToast(`${selectedIds.length} ta foydalanuvchi ban qilindi`, 'warning');
        await loadTab();
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    bulkButtons.unban?.addEventListener('click', async () => {
      const selectedIds = Array.from(content.querySelectorAll('.user-checkbox:checked')).map(cb => cb.dataset.userId);
      if (!selectedIds.length) return;
      await adminModal({
        title: 'Bulk Unban',
        body: `${selectedIds.length} ta foydalanuvchini unban qilmoqchimisiz?`,
        confirmText: 'Unban',
        onConfirm: async () => {
          try {
            await api('/admin/users/bulk-unban', { method: 'POST', body: JSON.stringify({ userIds: selectedIds }) });
            adminToast(`${selectedIds.length} ta foydalanuvchi unban qilindi`, 'success');
            await loadTab();
          } catch (err) {
            adminToast(err.message, 'error');
          }
        }
      });
    });

    bulkButtons.delete?.addEventListener('click', async () => {
      const selectedIds = Array.from(content.querySelectorAll('.user-checkbox:checked')).map(cb => cb.dataset.userId);
      if (!selectedIds.length) return;
      await adminModal({
        title: "Bulk O'chirish",
        body: `${selectedIds.length} ta foydalanuvchini o'chirmoqchimisiz? Bu amal ortga qaytarilmaydi!`,
        confirmText: "O'chirish",
        danger: true,
        onConfirm: async () => {
          try {
            await api('/admin/users/bulk-delete', { method: 'POST', body: JSON.stringify({ userIds: selectedIds }) });
            adminToast(`${selectedIds.length} ta foydalanuvchi o'chirildi`, 'warning');
            await loadTab();
          } catch (err) {
            adminToast(err.message, 'error');
          }
        }
      });
    });

    attachUserEventListeners(rows);
  }

  function attachUserEventListeners(users) {
    content.querySelectorAll('[data-edit-balance]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const user = users.find(u => u.id === Number(btn.dataset.editBalance));
        const result = await adminPrompt({
          title: 'Balansni tahrirlash',
          fields: [{ label: `@${user?.username || user?.id} yangi balansi`, type: 'number', value: user?.balance || 0 }],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/users/${btn.dataset.editBalance}/balance`, {
            method: 'PATCH',
            body: JSON.stringify({ amount: Number(result[0]), reason: "Admin to'g'irladi" })
          });
          adminToast('Balans yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-ban-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const user = users.find(u => u.id === Number(btn.dataset.banUser));
        const result = await adminPrompt({
          title: `@${user?.username || user?.id} ni ban qilish`,
          fields: [{ label: 'Ban sababi', placeholder: 'Sabab kiriting...' }],
          confirmText: 'Ban qilish'
        });
        if (!result) return;
        try {
          await api(`/admin/users/${btn.dataset.banUser}/ban`, {
            method: 'POST',
            body: JSON.stringify({ reason: result[0] })
          });
          adminToast('Foydalanuvchi ban qilindi', 'warning');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });

    content.querySelectorAll('[data-unban-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/admin/users/${btn.dataset.unbanUser}/unban`, { method: 'POST' });
          adminToast('Foydalanuvchi unban qilindi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });
  }

  // ─── Admins ──────────────────────────────────────────────────────────────────
  async function renderAdmins() {
    const rows = await api('/admin/admins');
    const mainAdminId = '5994390459';
    content.innerHTML = `
      <h3 class="admin-section-title">Adminlar (${rows.length})</h3>
      <form id="adminAddAdminForm" class="admin-form">
        <label>
          <span>Username yoki Telegram ID</span>
          <input name="identifier" type="text" placeholder="@username yoki 123456789" required />
        </label>
        <button type="submit" class="primary">Admin qo'shish</button>
      </form>
      <div class="admin-list">
        ${rows.map((a) => `
          <article class="admin-row">
            <div><strong>@${a.username || a.telegram_id}</strong><p>ID: ${a.telegram_id}</p></div>
            ${String(a.telegram_id) !== mainAdminId
              ? `<button class="ghost small" data-remove-admin="${a.telegram_id}">O'chirish</button>`
              : `<span class="badge">Asosiy Admin</span>`}
          </article>
        `).join('')}
      </div>
    `;

    content.querySelector('#adminAddAdminForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/admin/admins', { method: 'POST', body: JSON.stringify({ identifier: fd.get('identifier').trim() }) });
        e.target.reset();
        adminToast('Admin muvaffaqiyatli qo\'shildi!', 'success');
        await loadTab();
      } catch (err) {
        adminToast(err.message, 'error');
      }
    });

    content.querySelectorAll('[data-remove-admin]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await adminModal({
          title: "Adminni o'chirish",
          body: "Bu adminni o'chirmoqchimisiz?",
          confirmText: "O'chirish",
          danger: true,
          onConfirm: async () => {
            try {
              await api(`/admin/admins/${btn.dataset.removeAdmin}`, { method: 'DELETE' });
              adminToast('Admin o\'chirildi', 'warning');
              await loadTab();
            } catch (err) {
              adminToast(err.message, 'error');
            }
          }
        });
      });
    });
  }

  // ─── Start Config ────────────────────────────────────────────────────────────
  async function renderStartConfig() {
    const config = await api('/admin/start-config');
    content.innerHTML = `
      <h3 class="admin-section-title">Start Flow Configuration</h3>
      <form id="adminStartConfigForm" class="admin-form">
        <label>
          <span>Upload Image</span>
          <input type="file" id="startImageUpload" accept="image/jpeg,image/jpg,image/png,image/gif,image/webp" />
          <button type="button" id="uploadImageButton" class="secondary">Upload Image</button>
        </label>
        ${config.image_url ? `<div style="margin:16px 0;"><img src="${config.image_url}" alt="Current image" style="max-width:100%;border-radius:8px;" /></div>` : ''}
        <label><span>Welcome Text</span><textarea name="welcome_text" rows="4" placeholder="Welcome message...">${config.welcome_text || ''}</textarea></label>
        <label><span>Channel URL</span><input name="channel_url" type="url" placeholder="https://t.me/your_channel" value="${config.channel_url || ''}" /></label>
        <label><span>Channel Button Text</span><input name="channel_button_text" placeholder="📢 Yangiliklar kanali" value="${config.channel_button_text || ''}" /></label>
        <label><span>Primary Button Text</span><input name="primary_button_text" placeholder="🛍 Xaridni boshlash" value="${config.primary_button_text || ''}" /></label>
        <button type="submit" class="primary">Save Configuration</button>
      </form>
      <p id="adminStartConfigResult" class="check-result"></p>
      `;
    const form = content.querySelector('#adminStartConfigForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('/admin/start-config', {
            method: 'PUT',
            body: JSON.stringify({
              welcome_text: fd.get('welcome_text'),
              channel_url: fd.get('channel_url'),
              channel_button_text: fd.get('channel_button_text'),
              primary_button_text: fd.get('primary_button_text')
            })
          });
          adminToast('Sozlamalar saqlandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });

      const uploadBtn = content.querySelector('#uploadImageButton');
      const fileInput = content.querySelector('#startImageUpload');
      if (uploadBtn && fileInput) {
        uploadBtn.addEventListener('click', () => fileInput.click());
        
        fileInput.addEventListener('change', async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = async (event) => {
            try {
              await api('/admin/start-config', {
                method: 'PUT',
                body: JSON.stringify({ image_url: event.target.result })
              });
              adminToast('Rasm muvaffaqiyatli yuklandi!', 'success');
              await loadTab();
            } catch (err) {
              adminToast('Rasm yuklashda xatolik: ' + err.message, 'error');
            }
          };
          reader.readAsDataURL(file);
        });
      }
    }
  }

  // ─── Payment Methods ─────────────────────────────────────────────────────────
  async function renderPaymentMethods() {
    const response = await api('/admin/payment-methods');
    const methods = response.methods || [];
    const manualMethods = methods.filter(m => m.payment_type === 'manual');
    const autoMethods = methods.filter(m => m.payment_type === 'auto');

    content.innerHTML = `
      <h3 class="admin-section-title">To'lov usullari (${methods.length})</h3>
      <div class="payment-methods-section">
        <h4 class="subsection-title">📋 Manual To'lov Kartalari (${manualMethods.length})</h4>
        <form id="adminAddManualPaymentForm" class="admin-form">
          <label><span>To'lov nomi</span><input name="name" type="text" placeholder="Uzcard, Humo" required /></label>
          <label><span>Karta raqami</span><input name="card_number" type="text" placeholder="8600 **** **** ****" required /></label>
          <label><span>Karta egasi</span><input name="card_holder" type="text" placeholder="ISMI FAMILYA" /></label>
          <label><span>Bank nomi</span><input name="bank_name" type="text" placeholder="TBC Bank" /></label>
          <button type="submit" class="primary">Manual Karta Qo'shish</button>
        </form>
        <div class="admin-list">
          ${manualMethods.map(m => `
            <article class="admin-row">
              <div><strong>${m.name}</strong><p>${m.card_number || 'No card'} · ${m.bank_name || '-'}</p></div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="status ${m.active ? 'completed' : 'rejected'}">${m.active ? 'Active' : 'Inactive'}</span>
                <button class="ghost small" data-toggle-payment="${m.id}">${m.active ? "O'chirish" : 'Yoqish'}</button>
                <button class="ghost small" data-delete-payment="${m.id}">O'chirish</button>
              </div>
            </article>
          `).join('') || "<p class=\"empty\">Manual to'lov kartalari yo'q</p>"}
        </div>
      </div>
      <div class="payment-methods-section" style="margin-top:32px;">
        <h4 class="subsection-title">🤖 Auto To'lov Kartalari (${autoMethods.length})</h4>
        <form id="adminAddAutoPaymentForm" class="admin-form">
          <label><span>To'lov nomi</span><input name="name" type="text" placeholder="Click, Payme" required /></label>
          <label><span>Karta raqami</span><input name="card_number" type="text" placeholder="8600 **** **** ****" required /></label>
          <label><span>Karta egasi</span><input name="card_holder" type="text" placeholder="ISMI FAMILYA" /></label>
          <label><span>Bank nomi</span><input name="bank_name" type="text" placeholder="TBC Bank" /></label>
          <button type="submit" class="primary">Auto Karta Qo'shish</button>
        </form>
        <div class="admin-list">
          ${autoMethods.map(m => `
            <article class="admin-row">
              <div><strong>${m.name}</strong><p>${m.card_number || 'No card'} · ${m.bank_name || '-'}</p></div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="status ${m.active ? 'completed' : 'rejected'}">${m.active ? 'Active' : 'Inactive'}</span>
                <button class="ghost small" data-toggle-payment="${m.id}">${m.active ? "O'chirish" : 'Yoqish'}</button>
                <button class="ghost small" data-delete-payment="${m.id}">O'chirish</button>
              </div>
            </article>
          `).join('') || "<p class=\"empty\">Auto to'lov kartalari yo'q</p>"}
        </div>
      </div>
    `;

    const manualForm = content.querySelector('#adminAddManualPaymentForm');
    if (manualForm) {
      manualForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('/admin/payment-methods', {
            method: 'POST',
            body: JSON.stringify({ name: fd.get('name'), cardNumber: fd.get('card_number'), cardHolder: fd.get('card_holder'), bankName: fd.get('bank_name'), paymentType: 'manual' })
          });
          e.target.reset();
          adminToast('Manual karta qo\'shildi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    }

    const autoForm = content.querySelector('#adminAddAutoPaymentForm');
    if (autoForm) {
      autoForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('/admin/payment-methods', {
            method: 'POST',
            body: JSON.stringify({ name: fd.get('name'), cardNumber: fd.get('card_number'), cardHolder: fd.get('card_holder'), bankName: fd.get('bank_name'), paymentType: 'auto' })
          });
          e.target.reset();
          adminToast('Auto karta qo\'shildi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    }

    content.querySelectorAll('[data-delete-payment]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await adminModal({
          title: "To'lov usulini o'chirish",
          body: "Bu to'lov usulini o'chirmoqchimisiz?",
          confirmText: "O'chirish",
          danger: true,
          onConfirm: async () => {
            try {
              await api(`/admin/payment-methods/${btn.dataset.deletePayment}`, { method: 'DELETE' });
              adminToast("To'lov usuli o'chirildi", 'warning');
              await loadTab();
            } catch (err) {
              adminToast(err.message, 'error');
            }
          }
        });
      });
    });

    content.querySelectorAll('[data-toggle-payment]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const method = methods.find(m => m.id === Number(btn.dataset.togglePayment));
          await api(`/admin/payment-methods/${btn.dataset.togglePayment}/active`, {
            method: 'PATCH',
            body: JSON.stringify({ active: !method.active })
          });
          adminToast("To'lov usuli holati o'zgartirildi", 'info');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });
  }

  // ─── Settings ────────────────────────────────────────────────────────────────
  async function renderSettings() {
    const settings = await api('/admin/settings');
    content.innerHTML = `
      <h3 class="admin-section-title">Sozlamalar</h3>
      <div class="admin-list">
        ${Object.entries(settings).map(([key, value]) => `
          <article class="admin-row">
            <div><strong>${escapeHtml(key)}</strong><p>${escapeHtml(value)}</p></div>
            <button class="ghost small" data-edit-setting="${escapeHtml(key)}">Tahrirlash</button>
          </article>
        `).join('')}
      </div>
    `;

    content.querySelectorAll('[data-edit-setting]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.editSetting;
        const result = await adminPrompt({
          title: `"${key}" ni tahrirlash`,
          fields: [{ label: 'Yangi qiymat', value: settings[key] }],
          confirmText: 'Saqlash'
        });
        if (!result) return;
        try {
          await api(`/admin/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value: result[0] }) });
          adminToast('Sozlama yangilandi!', 'success');
          await loadTab();
        } catch (err) {
          adminToast(err.message, 'error');
        }
      });
    });
  }

  // ─── Export ──────────────────────────────────────────────────────────────────
  async function renderExport() {
    content.innerHTML = `
      <h3 class="admin-section-title">Ma'lumotlarni eksport qilish</h3>
      <div class="admin-list">
        <article class="admin-row"><div><strong>Buyurtmalar</strong><p>Barcha buyurtmalarni CSV formatda yuklab olish</p></div><button class="primary small" data-export="orders">Yuklab olish</button></article>
        <article class="admin-row"><div><strong>Foydalanuvchilar</strong><p>Barcha foydalanuvchilarni CSV formatda yuklab olish</p></div><button class="primary small" data-export="users">Yuklab olish</button></article>
        <article class="admin-row"><div><strong>Tranzaksiyalar</strong><p>Barcha tranzaksiyalarni CSV formatda yuklab olish</p></div><button class="primary small" data-export="transactions">Yuklab olish</button></article>
        <article class="admin-row"><div><strong>Admin loglari</strong><p>Admin amallari loglarini CSV formatda yuklab olish</p></div><button class="primary small" data-export="admin-logs">Yuklab olish</button></article>
      </div>
    `;
      content.querySelectorAll('[data-export]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const originalText = btn.textContent;
          btn.textContent = 'Yuklanmoqda...';
          btn.disabled = true;
          try {
            const res = await api('/admin/export/' + btn.dataset.export, { method: 'POST', body: JSON.stringify({}) });
            if (res && res.success) {
              adminToast(res.message || 'Bot orqali yuborildi!', 'success');
            } else {
              adminToast('Fayl bot orqali yuborildi', 'success');
            }
          } catch (err) {
            adminToast(err.message || 'Xatolik yuz berdi', 'error');
          } finally {
            btn.textContent = originalText;
            btn.disabled = false;
          }
        });
      });
  }

  // ─── Logs ────────────────────────────────────────────────────────────────────
  async function renderLogs() {
    const serverLogs = await api('/admin/logs');
    let browserLogs = [];
    try {
      const parsed = JSON.parse(localStorage.getItem('browserConsoleLogs') || '[]');
      if (Array.isArray(parsed)) browserLogs = parsed;
    } catch (_) {
      browserLogs = [];
    }
    const toTs = (v) => {
      const n = new Date(v).getTime();
      return Number.isFinite(n) ? n : 0;
    };
    const allLogs = [
      ...(Array.isArray(serverLogs) ? serverLogs : []).map(log => ({ ...log, source: 'SERVER', timestamp: toTs(log.created_at), type: String(log.action || 'info').toLowerCase() })),
      ...browserLogs.map(log => ({ ...log, source: 'BROWSER', timestamp: toTs(log.timestamp), action: String(log.type || 'info').toUpperCase(), entity_type: log.source || 'APP', admin_telegram_id: 'N/A' }))
    ].sort((a, b) => b.timestamp - a.timestamp);

    content.innerHTML = `
      <h3 class="admin-section-title">Loglar (${allLogs.length})</h3>
      <div class="admin-logs-terminal">
        ${allLogs.map(log => {
          const timestamp = log.timestamp ? new Date(log.timestamp).toLocaleString('uz-UZ', { day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit' }) : '--';
          const action = String(log.action || log.type || 'UNKNOWN');
          const details = typeof log.details === 'object' && log.details !== null ? JSON.stringify(log.details) : String(log.details || log.message || '');
          const source = log.source === 'SERVER' ? '[SRV]' : '[WEB]';
          const actionLower = action.toLowerCase();
          let color = '#3498db';
          if (actionLower.includes('error') || action.includes('DELETE')) color = '#e74c3c';
          else if (actionLower.includes('warn') || action.includes('UPDATE')) color = '#f39c12';
          else if (actionLower.includes('success') || action.includes('CREATE')) color = '#2ecc71';
          return `<div class="admin-log-line"><span style="color:#666;">${escapeHtml(timestamp)}</span> <span style="color:#888;">${source}</span> <span style="color:${color};font-weight:bold;">${escapeHtml(action)}</span> <span style="color:#ccc;">${escapeHtml(details)}</span></div>`;
        }).join('') || '<div style="color:#666;">Loglar yo\'q</div>'}
      </div>
    `;
  }

  // ─── Stats ───────────────────────────────────────────────────────────────────
  async function renderStats() {
    const stats = await api('/admin/stats/dashboard');
    const convRate = stats.orders.total > 0 ? Math.round((stats.orders.completed / stats.orders.total) * 100) : 0;
    content.innerHTML = `
      <h3 class="admin-section-title">Statistika Dashboard</h3>
      <div class="stats-grid">
        <article class="stats-card">
          <div class="stats-icon">📦</div>
          <div class="stats-content">
            <strong>Buyurtmalar</strong>
            <p class="stats-subtitle">Jami: ${stats.orders.total} · Tugatilgan: ${stats.orders.completed}</p>
            <p class="stats-pending">Kutilmoqda: ${stats.orders.pending}</p>
          </div>
          <div class="stats-value">${money(stats.orders.revenue, 'UZS')}</div>
        </article>
        <article class="stats-card">
          <div class="stats-icon">👥</div>
          <div class="stats-content">
            <strong>Foydalanuvchilar</strong>
            <p class="stats-subtitle">Jami: ${stats.users.total} · Yangi: ${stats.users.new}</p>
            <p class="stats-active">Faol: ${stats.users.active}</p>
          </div>
          <div class="stats-value">${stats.users.total}</div>
        </article>
        <article class="stats-card">
          <div class="stats-icon">💰</div>
          <div class="stats-content">
            <strong>Depozitlar</strong>
            <p class="stats-subtitle">Jami: ${stats.deposits.total} · Tasdiqlangan: ${stats.deposits.approved}</p>
            <p class="stats-pending">Kutilmoqda: ${stats.deposits.pending}</p>
          </div>
          <div class="stats-value">${money(stats.deposits.amount, 'UZS')}</div>
        </article>
        <article class="stats-card">
          <div class="stats-icon">📊</div>
          <div class="stats-content">
            <strong>Conversion Rate</strong>
            <p class="stats-subtitle">Buyurtma muvaffaqiyati</p>
          </div>
          <div class="stats-value">${convRate}%</div>
        </article>
      </div>
      <h4 class="admin-section-subtitle">Eng mashhur mahsulotlar</h4>
      <div class="admin-list">
        ${stats.topProducts.map((product, index) => `
          <article class="admin-row" style="align-items:center;">
            <span class="product-rank">${index + 1}</span>
            <div style="flex:1;min-width:0;">
              <strong>${product.name}</strong>
              <p>${product.category} · ${product.sales} ta sotilgan</p>
            </div>
            <span style="font-weight:700;color:var(--accent-primary);font-size:13px;flex-shrink:0;">${money(product.revenue, 'UZS')}</span>
          </article>
        `).join('') || "<p class=\"empty\">Mahsulotlar yo'q</p>"}
      </div>
      
      <h4 class="admin-section-subtitle">Daromad tarixi (Oxirgi 7 kun)</h4>
      <div style="background:linear-gradient(145deg, var(--surface-secondary), var(--surface-tertiary)); padding:16px; border-radius:16px; border:1px solid rgba(255,255,255,0.07);">
        <canvas id="revenueChart" width="400" height="200"></canvas>
      </div>
    `;

    // Render chart
    try {
      if (typeof Chart === 'undefined') {
        console.warn('Chart.js yuklanmadi');
        return;
      }
      const chartData = await api('/admin/stats/chart');
      const canvas = document.getElementById('revenueChart');
      if (!canvas) return;
      if (revenueChartInstance) {
        revenueChartInstance.destroy();
        revenueChartInstance = null;
      }
      const ctx = canvas.getContext('2d');
      revenueChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels: chartData.map(d => {
            const date = new Date(d.date);
            return date.toLocaleDateString('uz-UZ', { month: 'short', day: 'numeric' });
          }),
          datasets: [{
            label: 'Daromad (UZS)',
            data: chartData.map(d => d.revenue),
            borderColor: '#6A5CFF',
            backgroundColor: 'rgba(106, 92, 255, 0.1)',
            borderWidth: 3,
            tension: 0.4,
            fill: true
          }]
        },
        options: {
          responsive: true,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              beginAtZero: true,
              grid: { color: 'rgba(255,255,255,0.05)' },
              ticks: { color: 'rgba(255,255,255,0.5)' }
            },
            x: {
              grid: { display: false },
              ticks: { color: 'rgba(255,255,255,0.5)' }
            }
          }
        }
      });
    } catch (e) {
      console.error('Failed to render chart', e);
    }
  }

  return {
    open() {
      document.body.classList.add('admin-open');
      if (!isInitialized) {
        loadPermissions();
        isInitialized = true;
      }
      wsShouldConnect = true;
      connectWebSocket();
      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      view.classList.add('active');
      document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
      document.querySelector('.bottom-nav')?.classList.add('hidden');
      setActiveTab('analytics');
    }
  };
}




