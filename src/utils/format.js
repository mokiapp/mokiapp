export function money(amount, currency = 'UZS') {
  return `${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })} ${currency}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function parsePositiveAmount(value) {
  const amount = Number(String(value).replace(/[^\d.]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return amount;
}
