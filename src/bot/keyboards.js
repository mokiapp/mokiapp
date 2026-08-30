import { Markup } from 'telegraf';

export function mainMenu(webAppUrl) {
  const rows = [
    [Markup.button.callback('Balans', 'menu:wallet')],
    [Markup.button.callback('Tarix', 'menu:orders'), Markup.button.callback('Profil', 'menu:profile')]
  ];
  if (webAppUrl) rows.unshift([Markup.button.webApp('Web App ochish', webAppUrl)]);
  return Markup.inlineKeyboard(rows);
}

export function adminMenu(webAppUrl) {
  const rows = [];

  if (webAppUrl) {
    rows.push([{ text: '👑 Admin Web App', web_app: { url: webAppUrl } }]);
  }

  rows.push([
    { text: '📊 Statistika', callback_data: 'admin:stats' },
    { text: '📢 Xabar yuborish', callback_data: 'admin:broadcast' }
  ]);

  rows.push([
    { text: '🖼 Kategoriya rasmi', callback_data: 'admin:category_image' },
    { text: '⚙️ Start rasmi', callback_data: 'admin:start_config' }
  ]);

  rows.push([
    { text: '📝 Start matni', callback_data: 'admin:start_text' }
  ]);

  rows.push([{ text: '❌ Yopish', callback_data: 'admin:close' }]);

  return Markup.inlineKeyboard(rows);
}
