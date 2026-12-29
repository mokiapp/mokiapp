// Manual Payment - Clean Implementation
(function() {
  // State
  const state = {
    cards: [],
    selectedCard: null,
    amount: null,
    receiptFile: null,
    currentStep: 1,
    listenersAttached: false
  };

  // DOM Elements
  const elements = {
    step1: document.getElementById('manualPaymentStep1'),
    step2: document.getElementById('manualPaymentStep2'),
    step3: document.getElementById('manualPaymentStep3'),
    success: document.getElementById('manualPaymentSuccess'),
    cardsList: document.getElementById('manualPaymentCards'),
    selectedCard: document.getElementById('selectedPaymentCard'),
    amountInput: document.getElementById('manualPaymentAmount'),
    amountError: document.getElementById('manualPaymentAmountError'),
    quickAmounts: document.getElementById('quickAmounts'),
    toStep3Btn: document.getElementById('manualPaymentToStep3'),
    backToStep1Btn: document.getElementById('manualPaymentBackToStep1'),
    summaryCard: document.getElementById('summaryCard'),
    summaryAmount: document.getElementById('summaryAmount'),
    receiptInput: document.getElementById('manualPaymentReceipt'),
    uploadPlaceholder: document.getElementById('uploadPlaceholder'),
    uploadPreview: document.getElementById('uploadPreview'),
    receiptPreview: document.getElementById('receiptPreview'),
    uploadFileChipText: document.getElementById('uploadFileChipText'),
    removeReceipt: document.getElementById('removeReceipt'),
    submitBtn: document.getElementById('manualPaymentSubmit'),
    backToStep2Btn: document.getElementById('manualPaymentBackToStep2'),
    backBtn: document.getElementById('manualPaymentBack'),
    backToHomeBtn: document.getElementById('manualPaymentBackToHome'),
    bottomNav: null, // init() ichida to'ldiriladi
    progressSteps: null // querySelectorAll orqali init() ichida to'ldiriladi
  };



  const QUICK_AMOUNTS = [50000, 100000, 200000, 500000, 1000000, 2000000];
  const MIN_AMOUNT = 5000;
  const MAX_AMOUNT = 50000000;

  // Get Telegram initData for authorization
  function getInitData() {
    return window.Telegram?.WebApp?.initData || '';
  }

  // Initialize
  function init() {
    //console.log('Manual payment init called');
    
    // Hide bottom navigation
    const bottomNav = document.querySelector('.bottom-nav');
    elements.bottomNav = bottomNav;
    if (bottomNav) bottomNav.classList.add('hidden');
    
    // Re-check elements in case DOM wasn't ready
    elements.step1 = document.getElementById('manualPaymentStep1');
    elements.step2 = document.getElementById('manualPaymentStep2');
    elements.step3 = document.getElementById('manualPaymentStep3');
    elements.success = document.getElementById('manualPaymentSuccess');
    elements.cardsList = document.getElementById('manualPaymentCards');
    elements.selectedCard = document.getElementById('selectedPaymentCard');
    elements.amountInput = document.getElementById('manualPaymentAmount');
    elements.amountError = document.getElementById('manualPaymentAmountError');
    elements.quickAmounts = document.getElementById('quickAmounts');
    elements.toStep3Btn = document.getElementById('manualPaymentToStep3');
    elements.summaryCard = document.getElementById('summaryCard');
    elements.summaryAmount = document.getElementById('summaryAmount');
    elements.receiptInput = document.getElementById('manualPaymentReceipt');
    elements.uploadPlaceholder = document.getElementById('uploadPlaceholder');
    elements.uploadPreview = document.getElementById('uploadPreview');
    elements.receiptPreview = document.getElementById('receiptPreview');
    elements.uploadFileChipText = document.getElementById('uploadFileChipText');
    elements.removeReceipt = document.getElementById('removeReceipt');
    elements.submitBtn = document.getElementById('manualPaymentSubmit');
    elements.backBtn = document.getElementById('manualPaymentBack');
    elements.backToHomeBtn = document.getElementById('manualPaymentBackToHome');
    elements.progressSteps = document.querySelectorAll('#manualPaymentProgress .mp-progress-step');
    
    // Check if elements exist
    if (!elements.step1 || !elements.step2 || !elements.step3) {
      console.error('Manual payment elements not found!');
      return;
    }
    
    // Reset state
    state.currentStep = 1;
    state.selectedCard = null;
    state.amount = null;
    state.receiptFile = null;
    
    loadCards();
    renderQuickAmounts();
    if (!state.listenersAttached) {
      setupEventListeners();
      state.listenersAttached = true;
    }
    updateProgressSteps(1);
    
    // Always show step 1 and hide success on re-open
    goToStep(1);
  }

  // Load cards from API
  async function loadCards() {
    try {
      const response = await fetch('/api/payment-cards');
      const data = await response.json();
      state.cards = data.cards || [];
      renderCards();
    } catch (error) {
      console.error('Failed to load cards:', error);
      state.cards = [];
      renderCards();
    }
  }

  // Render cards
  function renderCards() {
    if (!state.cards.length) {
      elements.cardsList.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); padding: 20px;">Hozircha faol kartalar mavjud emas.</p>';
      return;
    }

    elements.cardsList.innerHTML = state.cards.map((card, index) => `
      <div class="payment-card" data-index="${index}">
        <div class="payment-card-check">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>
        <div class="payment-card-header">
          <div class="payment-card-bank">
            <div class="payment-card-bank-icon">${escapeHtml(getBankName(card).slice(0, 2).toUpperCase())}</div>
            <span>${escapeHtml(getBankName(card))}</span>
          </div>
          <span class="payment-card-badge">Tavsiya etilgan</span>
        </div>
        <div class="payment-card-number">${formatCardNumber(getCardNumber(card))}</div>
        <div class="payment-card-footer">
          <button class="payment-card-copy-btn" data-index="${index}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            Nusxalash
          </button>
        </div>
      </div>
    `).join('');

    // Add card click listeners
    elements.cardsList.querySelectorAll('.payment-card').forEach(card => {
      card.addEventListener('click', () => selectCard(parseInt(card.dataset.index)));
    });

    // Add copy button listeners
    elements.cardsList.querySelectorAll('.payment-card-copy-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        copyCardNumber(parseInt(btn.dataset.index));
      });
    });
  }

  // Format card number
  function formatCardNumber(number) {
    if (!number) return '';
    const cleaned = String(number).replace(/\D/g, '');
    const groups = cleaned.match(/.{1,4}/g) || [];
    return groups.join(' ');
  }

  // The backend/admin panel stores and returns cards as snake_case
  // (card_number, bank_name) — see admin-panel.js which reads
  // m.card_number / m.bank_name. Support both shapes defensively so this
  // page keeps working even if that ever changes.
  function getCardNumber(card) {
    return card.cardNumber || card.card_number || '';
  }

  function getBankName(card) {
    return card.bankName || card.bank_name || 'Karta';
  }

  // Escape HTML
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Select card
  function selectCard(index) {
    state.selectedCard = state.cards[index];
    
    // Update UI
    elements.cardsList.querySelectorAll('.payment-card').forEach((card, i) => {
      card.classList.toggle('selected', i === index);
    });

    // Update selected card preview
    elements.selectedCard.innerHTML = `
      <div class="payment-card-bank-icon" style="width: 30px; height: 22px; font-size: 9px;">
        ${escapeHtml(getBankName(state.selectedCard).slice(0, 2).toUpperCase())}
      </div>
      <span>${escapeHtml(getBankName(state.selectedCard))}: <strong>${formatCardNumber(getCardNumber(state.selectedCard))}</strong></span>
    `;

    // Go to step 2
    goToStep(2);
  }

  // Copy card number
  async function copyCardNumber(index) {
    const card = state.cards[index];
    try {
      await navigator.clipboard.writeText(getCardNumber(card));
      
      const btn = elements.cardsList.querySelector(`.payment-card-copy-btn[data-index="${index}"]`);
      btn.classList.add('copied');
      btn.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
        Nusxalandi
      `;
      
      setTimeout(() => {
        btn.classList.remove('copied');
        btn.innerHTML = `
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          Nusxalash
        `;
      }, 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }

  // Render quick amounts
  function renderQuickAmounts() {
    elements.quickAmounts.innerHTML = QUICK_AMOUNTS.map(amount => `
      <button class="quick-amount-btn" data-amount="${amount}">
        ${formatMoney(amount)}
      </button>
    `).join('');

    elements.quickAmounts.querySelectorAll('.quick-amount-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const amount = parseInt(btn.dataset.amount);
        elements.amountInput.value = formatMoney(amount);
        state.amount = amount;
        validateAmount();
        updateQuickAmountButtons();
      });
    });
  }

  // Format money
  function formatMoney(amount) {
    return amount.toLocaleString('uz-UZ');
  }

  // Validate amount
  function validateAmount() {
    elements.amountError.textContent = '';
    
    if (!state.amount || state.amount < MIN_AMOUNT) {
      elements.amountError.textContent = `Minimal summa: ${formatMoney(MIN_AMOUNT)} so'm`;
      elements.toStep3Btn.disabled = true;
      return false;
    }
    
    if (state.amount > MAX_AMOUNT) {
      elements.amountError.textContent = `Maksimal summa: ${formatMoney(MAX_AMOUNT)} so'm`;
      elements.toStep3Btn.disabled = true;
      return false;
    }
    
    elements.toStep3Btn.disabled = false;
    return true;
  }

  // Update quick amount buttons
  function updateQuickAmountButtons() {
    elements.quickAmounts.querySelectorAll('.quick-amount-btn').forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.amount) === state.amount);
    });
  }

  // Two symmetric bursts of small rays/sparks shooting out from the left
  // and right of the badge — contained and brief, using colors already
  // used elsewhere in the app (success green + brand purple + cyan accent)
  // so it reads as part of the same palette rather than a new one.
  function spawnRays() {
    const container = document.getElementById('successRays');
    if (!container) return;

    container.innerHTML = '';

    const colors = ['#10B981', '#34D399', '#6A5CFF', '#22D3EE'];

    function burstSide(baseAngle) {
      const count = 20;
      for (let i = 0; i < count; i++) {
        const piece = document.createElement('div');
        const isDot = Math.random() > 0.45;
        piece.className = isDot ? 'ray-piece dot' : 'ray-piece';

        const spread = 40; // degrees of fan spread around baseAngle
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        const dist = 130 + Math.random() * 100;
        const color = colors[Math.floor(Math.random() * colors.length)];
        const duration = 0.6 + Math.random() * 0.35;
        const delay = Math.random() * 0.4;
        const scale = 0.7 + Math.random() * 0.7;

        piece.style.background = color;
        piece.style.boxShadow = `0 0 6px ${color}`;
        piece.style.setProperty('--angle', `${angle}deg`);
        piece.style.setProperty('--dist', `${dist}px`);
        piece.style.setProperty('--scale', `${scale}`);
        piece.style.animationDuration = `${duration}s`;
        piece.style.animationDelay = `${delay}s`;

        container.appendChild(piece);
      }
    }

    burstSide(180); // stream in from the left
    burstSide(0);    // stream in from the right

    setTimeout(() => {
      container.innerHTML = '';
    }, 1500);
  }

  // Go to step
  function goToStep(step) {
    state.currentStep = step;
    
    // Hide all steps
    elements.step1.classList.add('hidden');
    elements.step2.classList.add('hidden');
    elements.step3.classList.add('hidden');
    elements.success.classList.add('hidden');
    
    // Show current step
    switch (step) {
      case 1:
        elements.step1.classList.remove('hidden');
        document.body.classList.remove('manual-payment-success');
        break;
      case 2:
        elements.step2.classList.remove('hidden');
        document.body.classList.remove('manual-payment-success');
        break;
      case 3:
        elements.step3.classList.remove('hidden');
        updateSummary();
        document.body.classList.remove('manual-payment-success');
        break;
      case 'success':
        elements.success.classList.remove('hidden');
        document.body.classList.add('manual-payment-success');
        spawnRays();
        break;
    }

    updateProgressSteps(step);
  }

  // Update progress step indicator (1-2-3 at the top)
  function updateProgressSteps(step) {
    if (!elements.progressSteps || !elements.progressSteps.length) return;

    // "success" holatida barcha bosqichlarni bajarilgan deb ko'rsatamiz
    const currentNum = step === 'success' ? 4 : step;

    elements.progressSteps.forEach((stepEl) => {
      const n = Number(stepEl.dataset.step);
      stepEl.classList.remove('active', 'done');
      if (n < currentNum) {
        stepEl.classList.add('done');
        const dot = stepEl.querySelector('.mp-progress-dot');
        if (dot) {
          dot.innerHTML = `
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
              <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          `;
        }
      } else if (n === currentNum) {
        stepEl.classList.add('active');
        const dot = stepEl.querySelector('.mp-progress-dot');
        if (dot) dot.textContent = n;
      } else {
        const dot = stepEl.querySelector('.mp-progress-dot');
        if (dot) dot.textContent = n;
      }
    });
  }

  // Update summary
  function updateSummary() {
    elements.summaryCard.textContent = `${getBankName(state.selectedCard)}: ${formatCardNumber(getCardNumber(state.selectedCard))}`;
    elements.summaryAmount.textContent = `${formatMoney(state.amount)} UZS`;
  }

  // Setup event listeners
  function setupEventListeners() {
    // Back button (cancel entire process)
    if (elements.backBtn) {
      elements.backBtn.addEventListener('click', () => {
        // Show bottom navigation when leaving manual payment
        document.body.classList.remove('manual-payment-active');
        document.body.classList.remove('manual-payment-success');
        if (elements.bottomNav) elements.bottomNav.classList.remove('hidden');
        setView('home');
      });
    }

    // Back to step 1 button
    if (elements.backToStep1Btn) {
      elements.backToStep1Btn.addEventListener('click', () => {
        goToStep(1);
      });
    }

    // Back to step 2 button
    if (elements.backToStep2Btn) {
      elements.backToStep2Btn.addEventListener('click', () => {
        goToStep(2);
      });
    }

    // Back to home button
    if (elements.backToHomeBtn) {
      elements.backToHomeBtn.addEventListener('click', () => {
        // Show bottom navigation when leaving manual payment
        document.body.classList.remove('manual-payment-active');
        document.body.classList.remove('manual-payment-success');
        if (elements.bottomNav) elements.bottomNav.classList.remove('hidden');
        setView('home');
        // Reload to update balance
        window.location.reload();
      });
    }

    // Amount input
    elements.amountInput.addEventListener('input', (e) => {
      const raw = e.target.value.replace(/\D/g, '');
      state.amount = raw ? parseInt(raw) : null;
      e.target.value = raw ? formatMoney(state.amount) : '';
      validateAmount();
      updateQuickAmountButtons();
    });

    // To step 3 button
    elements.toStep3Btn.addEventListener('click', () => {
      if (validateAmount()) {
        goToStep(3);
      }
    });

    // Upload placeholder
    elements.uploadPlaceholder.addEventListener('click', () => {
      elements.receiptInput.click();
    });

    // Receipt input
    elements.receiptInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      if (!file.type.startsWith('image/')) {
        window.toast.warning('Faqat rasm formatidagi fayl yuklang');
        return;
      }

      if (file.size > 10 * 1024 * 1024) {
        window.toast.warning('Fayl hajmi 10MB dan oshmasligi kerak');
        return;
      }

      state.receiptFile = file;
      showReceiptPreview(file);
    });

    // Remove receipt
    elements.removeReceipt.addEventListener('click', () => {
      state.receiptFile = null;
      elements.receiptInput.value = '';
      elements.receiptPreview.src = '';
      if (elements.uploadFileChipText) elements.uploadFileChipText.textContent = '';
      elements.uploadPlaceholder.classList.remove('hidden');
      elements.uploadPreview.classList.add('hidden');
      elements.submitBtn.disabled = true;
    });

    // Submit button
    elements.submitBtn.addEventListener('click', submitPayment);
  }

  // Format file size for display (e.g. "1.2MB", "480KB")
  function formatFileSize(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + 'MB';
    if (bytes >= 1024) return Math.round(bytes / 1024) + 'KB';
    return bytes + 'B';
  }

  // Show receipt preview
  function showReceiptPreview(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      elements.receiptPreview.src = e.target.result;
      if (elements.uploadFileChipText) {
        elements.uploadFileChipText.textContent = `${file.name} · ${formatFileSize(file.size)}`;
      }
      elements.uploadPlaceholder.classList.add('hidden');
      elements.uploadPreview.classList.remove('hidden');
      elements.submitBtn.disabled = false;
    };
    reader.readAsDataURL(file);
  }

  // Submit payment
  async function submitPayment() {
    if (!state.selectedCard || !state.amount || !state.receiptFile) {
      window.toast.warning('Iltimos, barcha ma\'lumotlarni to\'ldiring');
      return;
    }

    elements.submitBtn.disabled = true;
    elements.submitBtn.textContent = 'Yuborilmoqda...';

    try {
      const formData = new FormData();
      formData.append('card_id', state.selectedCard.id);
      formData.append('amount', state.amount);
      formData.append('receipt_image', state.receiptFile);

      const headers = {};
      const tgInitData = getInitData();
      if (tgInitData) {
        headers['x-telegram-init-data'] = tgInitData;
      }

      const response = await fetch('/api/manual-deposit', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: formData
      });

      const data = await response.json();

      if (data.success) {
        goToStep('success');
        resetForm();
      } else {
        window.toast.warning(data.error || 'Xatolik yuz berdi');
        elements.submitBtn.disabled = false;
        elements.submitBtn.textContent = 'Yuborish';
      }
    } catch (error) {
      console.error('Failed to submit payment:', error);
      window.toast.warning('Xatolik yuz berdi. Iltimos, qayta urinib ko\'ring.');
      elements.submitBtn.disabled = false;
      elements.submitBtn.textContent = 'Yuborish';
    }
  }

  // Reset form
  function resetForm() {
    state.selectedCard = null;
    state.amount = null;
    state.receiptFile = null;
    state.currentStep = 1;

    elements.amountInput.value = '';
    elements.amountError.textContent = '';
    elements.receiptInput.value = '';
    elements.receiptPreview.src = '';
    if (elements.uploadFileChipText) elements.uploadFileChipText.textContent = '';
    elements.uploadPlaceholder.classList.remove('hidden');
    elements.uploadPreview.classList.add('hidden');
    elements.submitBtn.disabled = true;
    elements.submitBtn.textContent = 'Yuborish';

    elements.cardsList.querySelectorAll('.payment-card').forEach(card => {
      card.classList.remove('selected');
    });

    updateQuickAmountButtons();
    updateProgressSteps(1);
  }

  // Make init function available globally
  window.initManualPaymentView = init;
})();
