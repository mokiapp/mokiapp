import { Markup } from 'telegraf';

export function mainMenu(webAppUrl) {
  const rows = [
    [Markup.button.callback('Balans', 'menu:wallet')],
    [Markup.button.callback('Tarix', 'menu:orders'), Markup.button.callback('Profil', 'menu:profile')]
  ];
  if (webAppUrl) rows.unshift([Markup.button.webApp('Web App ochish', webAppUrl)]);
  return Markup.inlineKeyboard(rows);
}

export function adminMenu() {
  return Markup.keyboard([
    [Markup.button.text('💰 Depozitlar'), Markup.button.text('📦 Buyurtmalar')],
    [Markup.button.text('👥 Foydalanuvchilar'), Markup.button.text('📢 Xabar yuborish')],
    [Markup.button.text('🎮 Mahsulotlar'), Markup.button.text('🎟 Promo kodlar')],
    [Markup.button.text('💳 To\'lov usullari'), Markup.button.text('⚙️ Sozlamalar')],
    [Markup.button.text('👨‍💻 Adminlar'), Markup.button.text('📊 Statistika')],
    [Markup.button.text('📋 Loglar'), Markup.button.text('📤 Eksport')],
    [Markup.button.text('🖼 Start konfiguratsiya')],
    [Markup.button.text('❌ Yopish')]
  ]).resize();
}
