/** Admin panel for Telegram WebApp (uses signed initData via api()) */

export function initAdminPanel({ api, t, $, money }) {
  const view = $('#adminView');
  const content = $('#adminContent');
  let activeTab = 'orders';

  // Handle dropdown change
  const tabSelect = $('#adminTabSelect');
  if (tabSelect) {
    tabSelect.addEventListener('change', () => {
      activeTab = tabSelect.value;
      loadTab();
    });
  }

  // Keep button listeners for backward compatibility
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.adminTab;
      document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      // Update dropdown
      if (tabSelect) {
        tabSelect.value = activeTab;
      }
      loadTab();
    });
  });

  $('#adminBack').addEventListener('click', () => {
    view.classList.remove('active');
    document.querySelector('#profileView').classList.add('active');
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === 'profile'));
    // Show bottom navigation
    document.querySelector('.bottom-nav').classList.remove('hidden');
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
      content.innerHTML = `<p class="check-result error">${error.message}</p>`;
    }
  }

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
        ${
          deposits
            .map(
              (d) => `
            <article class="admin-row">
              <div>
                <strong>#${d.id}</strong>
                <p>@${d.username || d.telegram_id} · ${money(d.amount, 'UZS')}</p>
                <p style="font-size: 12px; color: var(--muted);">
                  ${d.payment_method.toUpperCase()} · 
                  <span class="deposit-status ${d.status}">${d.status}</span>
                </p>
                ${d.order_id ? `<p style="font-size: 12px; color: var(--accent);">Order ID: ${d.order_id}</p>` : ''}
                ${d.unique_amount ? `<p style="font-size: 12px; color: var(--accent);">Unikal summa: ${Number(d.unique_amount).toLocaleString('en-US')}</p>` : ''}
                ${d.receipt_image ? `<a href="${d.receipt_image}" target="_blank" style="color: var(--accent); font-size: 12px;">🧾 Chekni ko'rish</a>` : ''}
                ${d.card_info ? `
                  <p style="font-size: 11px; color: var(--muted);">
                    ${(() => {
                      try {
                        const parsed = JSON.parse(d.card_info);
                        return parsed.cardNumber || d.card_info;
                      } catch(e) {
                        return String(d.card_info).replace(/<\/?[^>]+(>|$)/g, ""); // fallback for plain text
                      }
                    })()}
                  </p>
                ` : ''}
                <p style="font-size: 11px; color: var(--muted);">${new Date(d.created_at).toLocaleString()}</p>
                ${d.expires_at ? `<p style="font-size: 11px; color: var(--muted);">Tugash vaqti: ${new Date(d.expires_at).toLocaleString()}</p>` : ''}
                ${d.cancel_reason ? `<p style="font-size: 11px; color: #ef4444;">Sabab: ${d.cancel_reason}</p>` : ''}
              </div>
              <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                ${d.status === 'pending' && d.payment_method === 'manual' ? `
                  <button class="primary small" data-approve-deposit="${d.id}">✓ Tasdiqlash</button>
                  <button class="ghost small" data-reject-deposit="${d.id}">✕ Rad etish</button>
                ` : ''}
                ${d.status === 'pending' && d.payment_method === 'auto' ? `
                  <span style="color: var(--accent); font-size: 12px;">⏳ AutoPayCard kutmoqda</span>
                ` : ''}
                ${d.status === 'paid' ? `<span style="color: #22c55e; font-size: 12px;">✓ Tasdiqlangan</span>` : ''}
                ${d.status === 'cancelled' ? `<span style="color: #ef4444; font-size: 12px;">✕ Rad etilgan</span>` : ''}
                ${d.status === 'expired' ? `<span style="color: #fbbf24; font-size: 12px;">⏰ Muddati tugagan</span>` : ''}
              </div>
            </article>
          `
            )
            .join('') || `<p class="empty">Depozitlar yo'q</p>`
        }
      </div>
    `;
    
    // Filter event listeners
    const statusFilter = $('#depositStatusFilter');
    const methodFilter = $('#depositMethodFilter');
    
    if (statusFilter) {
      statusFilter.addEventListener('change', () => {
        setDepositFilters(statusFilter.value, methodFilter.value);
        loadTab();
      });
    }
    
    if (methodFilter) {
      methodFilter.addEventListener('change', () => {
        setDepositFilters(statusFilter.value, methodFilter.value);
        loadTab();
      });
    }
    
    // Approve buttons
    content.querySelectorAll('[data-approve-deposit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          console.log('=== DEPOSIT APPROVAL CLICK ===');
          console.log('Deposit ID:', btn.dataset.approveDeposit);
          const response = await api(`/admin/deposits/${btn.dataset.approveDeposit}/approve`, { method: 'POST', body: '{}' });
          console.log('Approval response:', response);
          await loadTab();
        } catch (e) {
          console.error('Deposit approval error:', e);
          alert(e.message || 'Depozit tasdiqlashda xatolik');
          btn.disabled = false;
        }
      });
    });
    
    // Reject buttons
    content.querySelectorAll('[data-reject-deposit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = prompt('Rad etish sababi:');
        if (!reason) return;
        
        btn.disabled = true;
        try {
          await api(`/admin/deposits/${btn.dataset.rejectDeposit}/reject`, { 
            method: 'POST', 
            body: JSON.stringify({ reason }) 
          });
          await loadTab();
        } catch (e) {
          alert(e.message);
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

  async function renderCardSettings() {
    const response = await api('/admin/payment-methods');
    const methods = response.methods || [];
    
    content.innerHTML = `
      <h3 class="admin-section-title">Kartalar Boshqaruvi</h3>
      
      <button class="primary" data-create-card>Yangi Karta Qo'shish</button>
      
      <div class="admin-list">
        ${
          methods.map(
            (m) => `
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
                  ${m.active ? 'O\'chirish' : 'Yoqish'}
                </button>
                <button class="ghost small danger" data-delete-card="${m.id}">O'chirish</button>
              </div>
            </article>
          `
          ).join('') || '<p class="empty">Kartalar yo\'q</p>'
        }
      </div>
    `;
    
    // Create new card
    content.querySelector('[data-create-card]')?.addEventListener('click', async () => {
      const name = prompt('Karta nomi (masalan: Uzcard 1, Humo 2):');
      if (!name) return;
      
      const cardNumber = prompt('Karta raqami:');
      if (!cardNumber) return;
      
      const cardHolder = prompt('Karta egasi:', 'BYZEN') || 'BYZEN';
      const bankName = prompt('Bank nomi:', 'Uzcard') || 'Uzcard';
      const sortOrder = prompt('Tartib raqami (1, 2, 3...):', '0') || '0';
      
      try {
        await api('/admin/payment-methods', {
          method: 'POST',
          body: JSON.stringify({
            name,
            cardNumber,
            cardHolder,
            bankName,
            sortOrder: Number(sortOrder)
          })
        });
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });
    
    // Edit card
    content.querySelectorAll('[data-edit-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardId = btn.dataset.editCard;
        const card = methods.find(m => m.id === Number(cardId));
        
        const name = prompt('Karta nomi:', card.name);
        if (name === null) return;
        
        const cardNumber = prompt('Karta raqami:', card.card_number);
        if (cardNumber === null) return;
        
        const cardHolder = prompt('Karta egasi:', card.card_holder);
        if (cardHolder === null) return;
        
        const bankName = prompt('Bank nomi:', card.bank_name);
        if (bankName === null) return;
        
        const sortOrder = prompt('Tartib raqami:', card.sort_order);
        if (sortOrder === null) return;
        
        try {
          await api(`/admin/payment-methods/${cardId}`, {
            method: 'PUT',
            body: JSON.stringify({
              name,
              cardNumber,
              cardHolder,
              bankName,
              sortOrder: Number(sortOrder)
            })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    // Sort card
    content.querySelectorAll('[data-sort-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardId = btn.dataset.sortCard;
        const card = methods.find(m => m.id === Number(cardId));
        
        const newSortOrder = prompt('Tartib raqami (1, 2, 3...):', card.sort_order);
        if (newSortOrder === null) return;
        
        try {
          await api(`/admin/payment-methods/${cardId}`, {
            method: 'PUT',
            body: JSON.stringify({ sortOrder: Number(newSortOrder) })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    // Toggle card active status
    content.querySelectorAll('[data-toggle-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/admin/payment-methods/${btn.dataset.toggleCard}/active`, {
          method: 'PATCH',
          body: JSON.stringify({ active: btn.dataset.active === '1' })
        });
        await loadTab();
      });
    });
    
    // Delete card
    content.querySelectorAll('[data-delete-card]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardId = btn.dataset.deleteCard;
        const card = methods.find(m => m.id === Number(cardId));
        
        if (!confirm(`"${card.name}" kartasini o'chirmoqchimisiz?`)) return;
        
        try {
          await api(`/admin/payment-methods/${cardId}`, {
            method: 'DELETE'
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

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
        ${rows
          .slice(0, 50)
          .map(
            (o) => `
          <article class="admin-row">
            <div>
              <strong>${o.public_id}</strong>
              <p>👤 @${o.username || o.telegram_id}</p>
              <p>🎮 ${o.product_name} (${o.category})</p>
              <p>💵 ${money(o.amount, o.currency)} · 📊 ${o.status}</p>
              <p>📅 ${new Date(o.created_at).toLocaleString('uz-UZ')}</p>
            </div>
            <div class="button-group">
              <button class="ghost small" data-set-status="${o.id}">Status</button>
              ${o.status === 'success' ? `<button class="ghost small danger" data-refund="${o.id}">Refund</button>` : ''}
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    `;

    // Status filter
    content.querySelector('#orderStatusFilter')?.addEventListener('change', async (e) => {
      const status = e.target.value;
      const url = status ? `/admin/orders?status=${status}` : '/admin/orders';
      const filteredRows = await api(url);
      content.querySelector('.admin-list').innerHTML = filteredRows
        .slice(0, 50)
        .map(
          (o) => `
          <article class="admin-row">
            <div>
              <strong>${o.public_id}</strong>
              <p>👤 @${o.username || o.telegram_id}</p>
              <p>🎮 ${o.product_name} (${o.category})</p>
              <p>💵 ${money(o.amount, o.currency)} · 📊 ${o.status}</p>
              <p>📅 ${new Date(o.created_at).toLocaleString('uz-UZ')}</p>
            </div>
            <div class="button-group">
              <button class="ghost small" data-set-status="${o.id}">Status</button>
              ${o.status === 'success' ? `<button class="ghost small danger" data-refund="${o.id}">Refund</button>` : ''}
            </div>
          </article>
        `
        )
        .join('');

      // Re-attach event listeners
      attachOrderEventListeners(filteredRows);
    });

    // Set status
    content.querySelectorAll('[data-set-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderId = btn.dataset.setStatus;
        const newStatus = prompt('Status (pending, processing, success, failed):');
        if (!newStatus) return;

        try {
          await api(`/admin/orders/${orderId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: newStatus })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });

    // Refund
    content.querySelectorAll('[data-refund]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderId = btn.dataset.refund;
        const reason = prompt('Refund sababi:');
        if (reason === null) return;

        try {
          await api(`/admin/orders/${orderId}/refund`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  function attachOrderEventListeners(rows) {
    content.querySelectorAll('[data-set-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderId = btn.dataset.setStatus;
        const newStatus = prompt('Status (pending, processing, success, failed):');
        if (!newStatus) return;

        try {
          await api(`/admin/orders/${orderId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: newStatus })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });

    content.querySelectorAll('[data-refund]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderId = btn.dataset.refund;
        const reason = prompt('Refund sababi:');
        if (reason === null) return;

        try {
          await api(`/admin/orders/${orderId}/refund`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function renderProducts() {
    const rows = await api('/admin/products');
    content.innerHTML = `
      <h3 class="admin-section-title">${t('adminProducts')}</h3>
      <form id="adminProductForm" class="admin-form">
        <input name="name" placeholder="${t('adminProductName')}" required />
        <input name="sku" placeholder="SKU" required />
        <select name="category">
          <option value="mlbb">MLBB</option>
          <option value="pubg">PUBG</option>
          <option value="freefire">Free Fire</option>
          <option value="standoff2">Standoff 2</option>
          <option value="stars">Stars</option>
          <option value="premium">Premium</option>
        </select>
        <select name="market">
          <option value="default">default</option>
          <option value="uzb">uzb</option>
          <option value="global">global</option>
          <option value="ph">ph</option>
          <option value="ru">ru</option>
          <option value="tr">tr</option>
          <option value="id">id</option>
          <option value="sg">sg</option>
          <option value="my">my</option>
        </select>
        <input name="price" type="number" placeholder="${t('amount')}" required />
        <input name="external_product_id" placeholder="external id" />
        <input name="sort_order" type="number" placeholder="Tartib (1, 2, 3...)" value="0" />
        <label class="checkbox-label">
          <input type="checkbox" name="is_popular" />
          <span>🔥 Mashhur (HIT belgisi bilan ko'rsatish)</span>
        </label>
        <button type="submit" class="primary">${t('adminAddProduct')}</button>
      </form>
      <div class="admin-list">
        ${rows
          .map(
            (p) => `
          <article class="admin-row">
            <div>
              <strong>${p.is_popular ? '🔥 ' : ''}${p.name}</strong>
              <p>${p.category}/${p.market || 'default'} · ${money(p.price, p.currency)} · ${p.sku} · Tartib: ${p.sort_order}</p>
              <span class="status ${p.active ? 'active' : 'inactive'}">${p.active ? 'Faol' : 'Nofaol'}</span>
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-product="${p.id}">Tahrirlash</button>
              <button class="ghost small" data-sort-product="${p.id}">Tartib</button>
              <button class="ghost small" data-toggle-product="${p.id}" data-active="${p.active ? '0' : '1'}">
                ${p.active ? t('adminDeactivate') : t('adminActivate')}
              </button>
              <button class="ghost small danger" data-delete-product="${p.id}">O'chirish</button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    `;
    content.querySelector('#adminProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/admin/products', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            sku: fd.get('sku'),
            category: fd.get('category'),
            market: fd.get('market'),
            price: Number(fd.get('price')),
            external_product_id: fd.get('external_product_id') || fd.get('sku'),
            fields: fd.get('category') === 'mlbb' ? ['playerId', 'serverId'] : ['playerId'],
            sort_order: Number(fd.get('sort_order')) || 0,
            is_popular: fd.get('is_popular') === 'on'
          })
        });
        e.target.reset();
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });
    content.querySelectorAll('[data-toggle-product]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/admin/products/${btn.dataset.toggleProduct}/active`, {
          method: 'PATCH',
          body: JSON.stringify({ active: btn.dataset.active === '1' })
        });
        await loadTab();
      });
    });
    content.querySelectorAll('[data-sort-product]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const productId = btn.dataset.sortProduct;
        const product = rows.find(p => p.id === Number(productId));

        const newSortOrder = prompt('Tartib raqami (1, 2, 3...):', product.sort_order);
        if (newSortOrder === null) return;

        try {
          await api(`/admin/products/${productId}/sort-order`, {
            method: 'PATCH',
            body: JSON.stringify({ sort_order: Number(newSortOrder) })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    content.querySelectorAll('[data-delete-product]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Mahsulotni o\'chirmoqchimisiz?')) return;
        try {
          await api(`/admin/products/${btn.dataset.deleteProduct}`, { method: 'DELETE' });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    content.querySelectorAll('[data-edit-product]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const productId = btn.dataset.editProduct;
        const product = rows.find(p => p.id === Number(productId));
        
        const newName = prompt('Mahsulot nomi:', product.name);
        if (newName === null) return;
        
        const newPrice = prompt('Narx:', product.price);
        if (newPrice === null) return;

        const isPopular = confirm('Bu mahsulotni "Mashhur (HIT)" deb belgilaysizmi?\n\nOK — HIT belgisi bilan ko\'rsatish\nBekor qilish — oddiy holatda qoldirish');

        try {
          await api(`/admin/products/${productId}`, {
            method: 'PUT',
            body: JSON.stringify({
              name: newName,
              price: Number(newPrice),
              is_popular: isPopular
            })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function renderCategories() {
    const rows = await api('/admin/categories');
    content.innerHTML = `
      <h3 class="admin-section-title">Kategoriyalar Boshqaruvi</h3>
      <button class="primary" data-create-category>Yangi Kategoriya Qo'shish</button>
      <div class="admin-list">
        ${rows
          .map(
            (c) => `
          <article class="admin-row">
            <div>
              <strong>${c.icon} ${c.name}</strong>
              <p>ID: ${c.id} · Tartib: ${c.sort_order}</p>
              <span class="status ${c.active ? 'active' : 'inactive'}">${c.active ? 'Faol' : 'Nofaol'}</span>
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-category="${c.id}">Tahrirlash</button>
              <button class="ghost small" data-upload-category="${c.id}">Rasm Yuklash</button>
              <button class="ghost small" data-sort-category="${c.id}">Tartib</button>
              <button class="ghost small" data-toggle-category="${c.id}" data-active="${c.active ? '0' : '1'}">
                ${c.active ? 'O\'chirish' : 'Yoqish'}
              </button>
              <button class="ghost small danger" data-delete-category="${c.id}">O'chirish</button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    `;

    content.querySelectorAll('[data-toggle-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/admin/categories/${btn.dataset.toggleCategory}/active`, {
          method: 'PATCH',
          body: JSON.stringify({ active: btn.dataset.active === '1' })
        });
        await loadTab();
        // Refresh categories in main app
        if (window.refreshCategories) {
          await window.refreshCategories();
        }
      });
    });

    content.querySelectorAll('[data-upload-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const categoryId = btn.dataset.uploadCategory;

        // Create file input
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.style.display = 'none';

        fileInput.addEventListener('change', async (e) => {
          const file = e.target.files[0];
          if (!file) return;

          // Convert file to base64
          const reader = new FileReader();
          reader.onload = async (event) => {
            const base64 = event.target.result;

            try {
              await api(`/admin/categories/${categoryId}/upload-image`, {
                method: 'POST',
                body: JSON.stringify({ image_url: base64 })
              });
              await loadTab();
              // Refresh categories in main app
              if (window.refreshCategories) {
                await window.refreshCategories();
              }
            } catch (error) {
              alert('Rasm yuklashda xatolik: ' + error.message);
            }
          };
          reader.readAsDataURL(file);
        });

        document.body.appendChild(fileInput);
        fileInput.click();
        document.body.removeChild(fileInput);
      });
    });

    content.querySelectorAll('[data-sort-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const categoryId = btn.dataset.sortCategory;
        const category = rows.find(c => c.id === categoryId);

        const newSortOrder = prompt('Tartib raqami (1, 2, 3...):', category.sort_order);
        if (newSortOrder === null) return;

        try {
          await api(`/admin/categories/${categoryId}/sort-order`, {
            method: 'PATCH',
            body: JSON.stringify({ sort_order: Number(newSortOrder) })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });

    // Create new category
    content.querySelector('[data-create-category]')?.addEventListener('click', async () => {
      const id = prompt('Kategoriya ID (masalan: mlbb, pubg):');
      if (!id) return;

      const name = prompt('Kategoriya nomi:');
      if (!name) return;

      const icon = prompt('Icon emoji (masalan: 🎮):', '🎮') || '🎮';
      const sortOrder = prompt('Tartib raqami (1, 2, 3...):', '99') || '99';

      try {
        await api('/admin/categories', {
          method: 'POST',
          body: JSON.stringify({ id, name, icon, sort_order: Number(sortOrder) })
        });
        await loadTab();
        if (window.refreshCategories) {
          await window.refreshCategories();
        }
      } catch (err) {
        alert(err.message);
      }
    });

    // Edit category
    content.querySelectorAll('[data-edit-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const categoryId = btn.dataset.editCategory;
        const category = rows.find(c => c.id === categoryId);

        const name = prompt('Kategoriya nomi:', category.name);
        if (name === null) return;

        const icon = prompt('Icon emoji:', category.icon);
        if (icon === null) return;

        const sortOrder = prompt('Tartib raqami:', category.sort_order);
        if (sortOrder === null) return;

        try {
          await api(`/admin/categories/${categoryId}`, {
            method: 'PUT',
            body: JSON.stringify({ name, icon, sort_order: Number(sortOrder) })
          });
          await loadTab();
          if (window.refreshCategories) {
            await window.refreshCategories();
          }
        } catch (err) {
          alert(err.message);
        }
      });
    });

    // Delete category
    content.querySelectorAll('[data-delete-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const categoryId = btn.dataset.deleteCategory;
        const category = rows.find(c => c.id === categoryId);

        if (!confirm(`"${category.name}" kategoriyasini o'chirmoqchimisiz?`)) return;

        try {
          await api(`/admin/categories/${categoryId}`, {
            method: 'DELETE'
          });
          await loadTab();
          if (window.refreshCategories) {
            await window.refreshCategories();
          }
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function renderAnalytics() {
    const stats = await api('/admin/analytics/dashboard');
    content.innerHTML = `
      <h3 class="admin-section-title">Analytics Dashboard</h3>
      <div class="admin-stats-grid">
        <div class="stat-card">
          <h4>Foydalanuvchilar</h4>
          <p class="stat-value">${stats.users?.total || 0}</p>
          <p class="stat-label">Jami</p>
        </div>
        <div class="stat-card">
          <h4>Buyurtmalar</h4>
          <p class="stat-value">${stats.orders?.total || 0}</p>
          <p class="stat-label">Jami · Bugun: ${stats.orders?.today || 0}</p>
        </div>
        <div class="stat-card">
          <h4>Daromad</h4>
          <p class="stat-value">${money(stats.revenue?.total || 0)}</p>
          <p class="stat-label">Jami · Bugun: ${money(stats.revenue?.today || 0)}</p>
        </div>
        <div class="stat-card">
          <h4>Depozitlar</h4>
          <p class="stat-value">${stats.deposits?.total || 0}</p>
          <p class="stat-label">Jami · Kutilmoqda: ${stats.deposits?.pending || 0}</p>
        </div>
      </div>
      <div class="admin-list">
        <h4>Top Mahsulotlar</h4>
        ${stats.topProducts?.map(p => `
          <article class="admin-row">
            <div>
              <strong>${p.name}</strong>
              <p>${p.category} · Sotilgan: ${p.sales || 0} · Daromad: ${money(p.revenue || 0)}</p>
            </div>
          </article>
        `).join('') || '<p class="empty">Ma\'lumot yo\'q</p>'}
      </div>
    `;
  }

  async function renderPromos() {
    const rows = await api('/admin/promos');
    content.innerHTML = `
      <h3 class="admin-section-title">${t('adminPromos')}</h3>
      <form id="adminPromoForm" class="admin-form">
        <input name="code" placeholder="PROMO2026" required />
        <input name="amount" type="number" placeholder="${t('amount')}" required />
        <input name="max_redemptions" type="number" placeholder="max" />
        <button type="submit" class="primary">${t('adminAddPromo')}</button>
      </form>
      <div class="admin-list">
        ${rows
          .map(
            (p) => `
          <article class="admin-row">
            <div>
              <strong>${p.code}</strong>
              <p>${money(p.amount)} · ${p.redeemed_count}/${p.max_redemptions || '∞'}</p>
            </div>
            <button class="ghost small" data-toggle-promo="${p.id}" data-active="${p.active ? '0' : '1'}">
              ${p.active ? t('adminDeactivate') : t('adminActivate')}
            </button>
          </article>
        `
          )
          .join('')}
      </div>
    `;
    content.querySelector('#adminPromoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/admin/promos', {
          method: 'POST',
          body: JSON.stringify({
            code: fd.get('code'),
            amount: Number(fd.get('amount')),
            type: 'balance',
            max_redemptions: fd.get('max_redemptions') ? Number(fd.get('max_redemptions')) : null
          })
        });
        e.target.reset();
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });
    content.querySelectorAll('[data-toggle-promo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/admin/promos/${btn.dataset.togglePromo}/active`, {
          method: 'PATCH',
          body: JSON.stringify({ active: btn.dataset.active === '1' })
        });
        await loadTab();
      });
    });
  }

  async function renderBroadcast() {
    content.innerHTML = `
      <h3 class="admin-section-title">${t('adminBroadcast')}</h3>
      <textarea id="adminBroadcastText" rows="5" placeholder="${t('adminBroadcastHint')}"></textarea>
      <button id="adminBroadcastSend" class="primary">${t('send')}</button>
      <p id="adminBroadcastResult" class="check-result"></p>
    `;
    $('#adminBroadcastSend').addEventListener('click', async () => {
      const message = $('#adminBroadcastText').value.trim();
      if (!message) return;
      try {
        const data = await api('/admin/broadcast', { method: 'POST', body: JSON.stringify({ message }) });
        $('#adminBroadcastResult').textContent = `${t('adminSent')}: ${data.sent}`;
      } catch (e) {
        $('#adminBroadcastResult').textContent = e.message;
      }
    });
  }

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
        ${rows
          .slice(0, 80)
          .map(
            (u) => `
          <article class="admin-row">
            <div class="row-checkbox">
              <input type="checkbox" class="user-checkbox" data-user-id="${u.id}" />
            </div>
            <div class="row-content">
              <strong>@${u.username || u.telegram_id}</strong>
              <p>💰 ${money(u.balance)} · 📋 ${u.referral_code || 'N/A'}</p>
              <p>📅 ${new Date(u.created_at).toLocaleString('uz-UZ')}</p>
              ${u.banned ? '<p class="status inactive">🚫 BANNED: ' + (u.ban_reason || 'Sabab ko\'rsatilmagan') + '</p>' : ''}
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-balance="${u.id}">Balans</button>
              ${u.banned
                ? `<button class="ghost small" data-unban-user="${u.id}">Unban</button>`
                : `<button class="ghost small danger" data-ban-user="${u.id}">Ban</button>`
              }
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    `;
    
    // Search functionality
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
        content.querySelector('.admin-list').innerHTML = searchResults
          .map(
            (u) => `
          <article class="admin-row">
            <div class="row-checkbox">
              <input type="checkbox" class="user-checkbox" data-user-id="${u.id}" />
            </div>
            <div class="row-content">
              <strong>@${u.username || u.telegram_id}</strong>
              <p>💰 ${money(u.balance)} · 📋 ${u.referral_code || 'N/A'}</p>
              <p>📅 ${new Date(u.created_at).toLocaleString('uz-UZ')}</p>
              ${u.banned ? '<p class="status inactive">🚫 BANNED: ' + (u.ban_reason || 'Sabab ko\'rsatilmagan') + '</p>' : ''}
            </div>
            <div class="button-group">
              <button class="ghost small" data-edit-balance="${u.id}">Balans</button>
              ${u.banned
                ? `<button class="ghost small" data-unban-user="${u.id}">Unban</button>`
                : `<button class="ghost small danger" data-ban-user="${u.id}">Ban</button>`
              }
            </div>
          </article>
        `
          )
          .join('');

        // Re-attach bulk select functionality
        const userCheckboxes = content.querySelectorAll('.user-checkbox');
        userCheckboxes.forEach(cb => {
          cb.addEventListener('change', updateBulkButtons);
        });

        attachUserEventListeners(searchResults);
      } catch (err) {
        alert(err.message);
      }
    });

    // Reset search
    content.querySelector('#userResetBtn')?.addEventListener('click', async () => {
      content.querySelector('#userSearchInput').value = '';
      await loadTab();
    });

    // Export users to CSV
    content.querySelector('#exportUsersBtn')?.addEventListener('click', async () => {
      try {
        const status = content.querySelector('#userStatusFilter').value;
        const startDate = content.querySelector('#userStartDate').value;
        const endDate = content.querySelector('#userEndDate').value;

        const params = new URLSearchParams();
        if (status === 'banned') params.append('bannedOnly', 'true');
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);

        const response = await fetch(`/api/admin/export/users?${params.toString()}`);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'users.csv';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } catch (err) {
        alert(err.message);
      }
    });

    // Bulk select functionality
    const selectAllCheckbox = content.querySelector('#selectAllUsers');
    const userCheckboxes = content.querySelectorAll('.user-checkbox');
    const bulkButtons = {
      ban: content.querySelector('#bulkBanUsers'),
      unban: content.querySelector('#bulkUnbanUsers'),
      delete: content.querySelector('#bulkDeleteUsers')
    };

    function updateBulkButtons() {
      const selectedCount = content.querySelectorAll('.user-checkbox:checked').length;
      bulkButtons.ban.disabled = selectedCount === 0;
      bulkButtons.unban.disabled = selectedCount === 0;
      bulkButtons.delete.disabled = selectedCount === 0;
    }

    selectAllCheckbox?.addEventListener('change', (e) => {
      userCheckboxes.forEach(cb => cb.checked = e.target.checked);
      updateBulkButtons();
    });

    userCheckboxes.forEach(cb => {
      cb.addEventListener('change', updateBulkButtons);
    });

    // Bulk ban
    bulkButtons.ban?.addEventListener('click', async () => {
      const selectedIds = Array.from(content.querySelectorAll('.user-checkbox:checked')).map(cb => cb.dataset.userId);
      if (selectedIds.length === 0) return;

      const reason = prompt('Bulk ban sababi:', 'Admin qarori');
      if (reason === null) return;

      if (!confirm(`${selectedIds.length} ta foydalanuvchini ban qilmoqchimisiz?`)) return;

      try {
        await api('/admin/users/bulk-ban', {
          method: 'POST',
          body: JSON.stringify({ userIds: selectedIds, reason })
        });
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });

    // Bulk unban
    bulkButtons.unban?.addEventListener('click', async () => {
      const selectedIds = Array.from(content.querySelectorAll('.user-checkbox:checked')).map(cb => cb.dataset.userId);
      if (selectedIds.length === 0) return;

      if (!confirm(`${selectedIds.length} ta foydalanuvchini unban qilmoqchimisiz?`)) return;

      try {
        await api('/admin/users/bulk-unban', {
          method: 'POST',
          body: JSON.stringify({ userIds: selectedIds })
        });
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });

    // Bulk delete
    bulkButtons.delete?.addEventListener('click', async () => {
      const selectedIds = Array.from(content.querySelectorAll('.user-checkbox:checked')).map(cb => cb.dataset.userId);
      if (selectedIds.length === 0) return;

      if (!confirm(`${selectedIds.length} ta foydalanuvchini o'chirmoqchimisiz? Bu amal ortga qaytarilmaydi!`)) return;

      try {
        await api('/admin/users/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ userIds: selectedIds })
        });
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });
    
    // Edit balance
    content.querySelectorAll('[data-edit-balance]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const userId = btn.dataset.editBalance;
        const user = rows.find(u => u.id === Number(userId));
        const newBalance = prompt('Yangi balans kiriting:', user.balance);
        if (newBalance === null) return;
        
        try {
          await api(`/admin/users/${userId}/balance`, {
            method: 'PATCH',
            body: JSON.stringify({ amount: Number(newBalance), reason: 'Admin to\'g\'irladi' })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    // Ban user
    content.querySelectorAll('[data-ban-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const userId = btn.dataset.banUser;
        const user = rows.find(u => u.id === Number(userId));
        const reason = prompt('Ban sababi:', '');
        if (reason === null) return;
        
        try {
          await api(`/admin/users/${userId}/ban`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    // Unban user
    content.querySelectorAll('[data-unban-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const userId = btn.dataset.unbanUser;
        
        try {
          await api(`/admin/users/${userId}/unban`, {
            method: 'POST'
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  function attachUserEventListeners(users) {
    content.querySelectorAll('[data-edit-balance]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const userId = btn.dataset.editBalance;
        const user = users.find(u => u.id === Number(userId));
        const newBalance = prompt('Yangi balans kiriting:', user.balance);
        if (newBalance === null) return;
        
        try {
          await api(`/admin/users/${userId}/balance`, {
            method: 'PATCH',
            body: JSON.stringify({ amount: Number(newBalance), reason: 'Admin to\'g\'irladi' })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    content.querySelectorAll('[data-ban-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const userId = btn.dataset.banUser;
        const user = users.find(u => u.id === Number(userId));
        const reason = prompt('Ban sababi:', '');
        if (reason === null) return;
        
        try {
          await api(`/admin/users/${userId}/ban`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    content.querySelectorAll('[data-unban-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const userId = btn.dataset.unbanUser;
        
        try {
          await api(`/admin/users/${userId}/unban`, {
            method: 'POST'
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function renderAdmins() {
    const rows = await api('/admin/admins');
    const mainAdminId = '5994390459'; // Main admin ID that cannot be deleted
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
        ${rows
          .map(
            (a) => `
          <article class="admin-row">
            <div>
              <strong>@${a.username || a.telegram_id}</strong>
              <p>ID: ${a.telegram_id}</p>
            </div>
            ${String(a.telegram_id) !== mainAdminId ? `
              <button class="ghost small" data-remove-admin="${a.telegram_id}">
                O'chirish
              </button>
            ` : `
              <span class="badge">Asosiy Admin</span>
            `}
          </article>
        `
          )
          .join('')}
      </div>
    `;
    content.querySelector('#adminAddAdminForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const identifier = fd.get('identifier').trim();
      try {
        await api('/admin/admins', {
          method: 'POST',
          body: JSON.stringify({ identifier })
        });
        e.target.reset();
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });
    content.querySelectorAll('[data-remove-admin]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Bu adminni ochirmoqchimisiz?')) return;
        try {
          await api(`/admin/admins/${btn.dataset.removeAdmin}`, {
            method: 'DELETE'
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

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
        ${config.image_url ? `
        <div style="margin: 16px 0;">
          <span>Current Image:</span>
          <img src="${config.image_url}" alt="Current image" style="max-width: 100%; margin-top: 8px; border-radius: 8px;" />
        </div>
        ` : ''}
        <label>
          <span>Welcome Text</span>
          <textarea name="welcome_text" rows="4" placeholder="Welcome message...">${config.welcome_text || ''}</textarea>
        </label>
        <label>
          <span>Channel URL</span>
          <input name="channel_url" type="url" placeholder="https://t.me/your_channel" value="${config.channel_url || ''}" />
        </label>
        <label>
          <span>Channel Button Text</span>
          <input name="channel_button_text" placeholder="📢 Yangiliklar kanali" value="${config.channel_button_text || ''}" />
        </label>
        <label>
          <span>Primary Button Text</span>
          <input name="primary_button_text" placeholder="🛍 Xaridni boshlash" value="${config.primary_button_text || ''}" />
        </label>
        <button type="submit" class="primary">Save Configuration</button>
      </form>
      <p id="adminStartConfigResult" class="check-result"></p>
    `;
  }

  async function renderPaymentMethods() {
    const response = await api('/admin/payment-methods');
    const methods = response.methods || [];
    content.innerHTML = `
      <h3 class="admin-section-title">To'lov usullari (${methods.length})</h3>
      <form id="adminAddPaymentMethodForm" class="admin-form">
        <label>
          <span>To'lov nomi</span>
          <input name="name" type="text" placeholder="Uzcard, Humo, Click" required />
        </label>
        <label>
          <span>Karta raqami</span>
          <input name="card_number" type="text" placeholder="8600 **** **** ****" />
        </label>
        <label>
          <span>Karta egasi</span>
          <input name="card_holder" type="text" placeholder="ISMI FAMILYA" />
        </label>
        <label>
          <span>Bank nomi</span>
          <input name="bank_name" type="text" placeholder="TBC Bank" />
        </label>
        <button type="submit" class="primary">Qo'shish</button>
      </form>
      <div class="admin-list">
        ${methods.map(m => `
          <article class="admin-row">
            <div>
              <strong>${m.name}</strong>
              <p>${m.card_number || 'No card'} · ${m.bank_name || '-'}</p>
            </div>
            <div style="display: flex; gap: 8px; align-items: center;">
              <span class="status ${m.active ? 'completed' : 'rejected'}">${m.active ? 'Active' : 'Inactive'}</span>
              <button class="ghost small" data-toggle-payment="${m.id}">
                ${m.active ? 'O\'chirish' : 'Yoqish'}
              </button>
              <button class="ghost small" data-delete-payment="${m.id}">O\'chirish</button>
            </div>
          </article>
        `).join('') || '<p class="empty">To\'lov usullari yo\'q</p>'}
      </div>
    `;
    
    content.querySelector('#adminAddPaymentMethodForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/admin/payment-methods', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            cardNumber: fd.get('card_number'),
            cardHolder: fd.get('card_holder'),
            bankName: fd.get('bank_name')
          })
        });
        e.target.reset();
        await loadTab();
      } catch (err) {
        alert(err.message);
      }
    });
    
    content.querySelectorAll('[data-delete-payment]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Bu to\'lov usulini o\'chirmoqchimisiz?')) return;
        try {
          await api(`/admin/payment-methods/${btn.dataset.deletePayment}`, { method: 'DELETE' });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
    
    content.querySelectorAll('[data-toggle-payment]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const method = methods.find(m => m.id === Number(btn.dataset.togglePayment));
          await api(`/admin/payment-methods/${btn.dataset.togglePayment}`, {
            method: 'PATCH',
            body: JSON.stringify({ active: !method.active })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function renderSettings() {
    const settings = await api('/admin/settings');
    content.innerHTML = `
      <h3 class="admin-section-title">Sozlamalar</h3>
      <div class="admin-list">
        ${Object.entries(settings).map(([key, value]) => `
          <article class="admin-row">
            <div>
              <strong>${key}</strong>
              <p>${value}</p>
            </div>
            <button class="ghost small" data-edit-setting="${key}">Tahrirlash</button>
          </article>
        `).join('')}
      </div>
    `;
    
    content.querySelectorAll('[data-edit-setting]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.editSetting;
        const currentValue = settings[key];
        const newValue = prompt(`Yangi qiymat kiriting (${key}):`, currentValue);
        if (newValue === null) return;
        
        try {
          await api(`/admin/settings/${key}`, {
            method: 'PUT',
            body: JSON.stringify({ value: newValue })
          });
          await loadTab();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function renderExport() {
    content.innerHTML = `
      <h3 class="admin-section-title">Ma'lumotlarni eksport qilish</h3>
      <div class="admin-list">
        <article class="admin-row">
          <div>
            <strong>Buyurtmalar</strong>
            <p>Barcha buyurtmalarni CSV formatda yuklab olish</p>
          </div>
          <button class="primary small" data-export="orders">Yuklab olish</button>
        </article>
        <article class="admin-row">
          <div>
            <strong>Foydalanuvchilar</strong>
            <p>Barcha foydalanuvchilarni CSV formatda yuklab olish</p>
          </div>
          <button class="primary small" data-export="users">Yuklab olish</button>
        </article>
        <article class="admin-row">
          <div>
            <strong>Tranzaksiyalar</strong>
            <p>Barcha tranzaksiyalarni CSV formatda yuklab olish</p>
          </div>
          <button class="primary small" data-export="transactions">Yuklab olish</button>
        </article>
        <article class="admin-row">
          <div>
            <strong>Admin loglari</strong>
            <p>Admin amallari loglarini CSV formatda yuklab olish</p>
          </div>
          <button class="primary small" data-export="admin-logs">Yuklab olish</button>
        </article>
      </div>
    `;
    
    content.querySelectorAll('[data-export]').forEach(btn => {
      btn.addEventListener('click', () => {
        const exportType = btn.dataset.export;
        window.location.href = `/api/admin/export/${exportType}`;
      });
    });
  }

  async function renderLogs() {
    const serverLogs = await api('/admin/logs');
    const browserLogs = JSON.parse(localStorage.getItem('browserConsoleLogs') || '[]');
    
    // Combine and sort logs by timestamp
    const allLogs = [
      ...serverLogs.map(log => ({
        ...log,
        source: 'SERVER',
        timestamp: new Date(log.created_at).getTime(),
        type: log.action?.toLowerCase() || 'info'
      })),
      ...browserLogs.map(log => ({
        ...log,
        source: 'BROWSER',
        timestamp: new Date(log.timestamp).getTime(),
        action: log.type.toUpperCase(),
        entity_type: log.source || 'APP',
        admin_telegram_id: 'N/A'
      }))
    ].sort((a, b) => b.timestamp - a.timestamp);
    
    content.innerHTML = `
      <h3 class="admin-section-title">Loglar (${allLogs.length})</h3>
      
      <div style="background: #1a1a1a; border: 1px solid #333; border-radius: 8px; padding: 16px; font-family: monospace; font-size: 13px; line-height: 1.6; max-height: 500px; overflow-y: auto;">
        ${allLogs.map(log => {
          const timestamp = new Date(log.timestamp).toLocaleString('uz-UZ', { 
            day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' 
          });
          const action = log.action || log.type || 'UNKNOWN';
          const details = log.details || log.message || '';
          const source = log.source === 'SERVER' ? '[SRV]' : '[WEB]';
          
          let color = '#3498db';
          if (action.includes('error') || action.includes('DELETE')) color = '#e74c3c';
          else if (action.includes('warn') || action.includes('UPDATE')) color = '#f39c12';
          else if (action.includes('success') || action.includes('CREATE')) color = '#2ecc71';
          
          return `<div style="color: #888; margin-bottom: 4px;">
            <span style="color: #666;">${timestamp}</span> 
            <span style="color: #888;">${source}</span> 
            <span style="color: ${color}; font-weight: bold;">${action}</span> 
            <span style="color: #ccc;">${details || ''}</span>
          </div>`;
        }).join('') || '<div style="color: #666;">Loglar yo\'q</div>'}
      </div>
    `;
  }

  async function renderStats() {
    const stats = await api('/admin/stats/dashboard');
    content.innerHTML = `
      <h3 class="admin-section-title">Statistika Dashboard</h3>
      
      <!-- Key Metrics Cards -->
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin-bottom: 24px;">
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
            <p class="stats-rate">${stats.orders.total > 0 ? Math.round((stats.orders.completed / stats.orders.total) * 100) : 0}%</p>
          </div>
          <div class="stats-value">${stats.orders.total > 0 ? Math.round((stats.orders.completed / stats.orders.total) * 100) : 0}%</div>
        </article>
      </div>
      
      <!-- Top Products Section -->
      <h4 class="admin-section-subtitle">Eng mashhur mahsulotlar</h4>
      <div class="admin-list">
        ${stats.topProducts.map((product, index) => `
          <article class="admin-row">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span class="product-rank">${index + 1}</span>
              <div>
                <strong>${product.name}</strong>
                <p>${product.category} · ${product.sales} ta sotilgan</p>
              </div>
            </div>
            <span style="font-weight: 600; color: var(--accent-primary);">${money(product.revenue, 'UZS')}</span>
          </article>
        `).join('') || '<p class="empty">Mahsulotlar yo\'q</p>'}
      </div>
      
      <!-- Revenue Chart Placeholder -->
      <h4 class="admin-section-subtitle">Daromad tarixi</h4>
      <div class="chart-placeholder">
        <p>Revenue chart will be displayed here</p>
        <small>Chart.js integration coming soon</small>
      </div>
    `;
  }

  return {
    open() {
      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      view.classList.add('active');
      document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
      // Hide bottom navigation
      document.querySelector('.bottom-nav').classList.add('hidden');
      activeTab = 'orders';
      // Update dropdown
      if (tabSelect) {
        tabSelect.value = 'orders';
      }
      document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.remove('active'));
      document.querySelector('[data-admin-tab="orders"]')?.classList.add('active');
      loadTab();
    }
  };
}
