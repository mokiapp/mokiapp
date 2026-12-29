import { Markup } from 'telegraf';

export function mainMenu() {
  const rows = [
    [Markup.button.callback('🛍 Xaridni boshlash', 'auth:magic_login')],
    [Markup.button.callback('Balans', 'menu:wallet')],
    [Markup.button.callback('Tarix', 'menu:orders'), Markup.button.callback('Profil', 'menu:profile')]
  ];
  return Markup.inlineKeyboard(rows);
}

export function adminMenu() {
  const rows = [
    [{ text: '👑 Admin Panel (Sayt)', callback_data: 'auth:magic_admin' }],
    [
      { text: '📊 Statistika', callback_data: 'admin:stats' },
      { text: '📢 Xabar yuborish', callback_data: 'admin:broadcast' }
    ],
    [
      { text: '🖼 Kategoriya rasmi', callback_data: 'admin:category_image' },
      { text: '⚙️ Start rasmi', callback_data: 'admin:start_config' }
    ],
    [
      { text: '📝 Start matni', callback_data: 'admin:start_text' }
    ],
    [{ text: '❌ Yopish', callback_data: 'admin:close' }]
  ];

  return Markup.inlineKeyboard(rows);
}
