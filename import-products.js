import { db } from './src/db/connection.js';
import { resellerClient } from './src/services/resellerClient.js';

// Correct game keys matching Coindrop API
const GAME_KEYS = {
  'pubg':          'pubg-mobile-buykos',
  'mlbb':          'mobile-legends-global',
  'freefire':      'free-fire-cis-new',
  'bloodstrike':   'blood-strike',
  'stars':         'telegram-stars',
  'premium':       'telegram-premium',
  'deltaforce':    'delta-force',
  'arenabreakout': 'arena-breakout',
};

// Fields config per category
const FIELDS = {
  'mlbb': ['playerId', 'serverId'],
  'default': ['playerId'],
};

async function importAll() {
  const categories = Object.keys(GAME_KEYS);

  try {
    // 1. Delete products that have no orders
    await db.raw('DELETE FROM products WHERE id NOT IN (SELECT DISTINCT product_id FROM orders WHERE product_id IS NOT NULL)');
    // 2. Deactivate the remaining (referenced by old orders)
    await db('products').update({ active: false });
    console.log('✅ Eski mahsulotlar tozalandi.');

    let totalImported = 0;
    for (const cat of categories) {
      try {
        console.log(`⏳ ${cat.toUpperCase()} uchun mahsulotlar olinmoqda...`);

        // Temporarily override game key mapping for this request
        const gameKey = GAME_KEYS[cat];
        const baseUrl = resellerClient.getConfig(cat).baseUrl.replace(/\/$/, '');
        const apiKey  = resellerClient.getConfig(cat).apiKey;

        const axios = (await import('axios')).default;
        const response = await axios.get(`${baseUrl}/games/${gameKey}/products`, {
          headers: { 'X-API-Key': apiKey },
          timeout: 15000,
        });

        const apiProducts = (response.data.products || []);

        for (const p of apiProducts) {
          const fields = FIELDS[cat] || FIELDS['default'];
          await db('products').insert({
            name: p.name || `${p.amount || ''} Item`,
            sku: String(p.id),
            category: cat,
            market: 'default',
            price: Number(p.price_uzs || p.price_usd || 0),
            currency: 'UZS',
            external_product_id: String(p.id),
            fields_json: JSON.stringify(fields),
            active: true,
            sort_order: 0,
          });
          totalImported++;
        }
        console.log(`✅ ${cat.toUpperCase()} uchun ${apiProducts.length} ta mahsulot saqlandi.`);
      } catch (err) {
        const detail = err?.response?.data?.detail || err.message;
        console.error(`❌ ${cat.toUpperCase()} uchun xatolik: ${detail}`);
      }
    }

    console.log(`\n🎉 Import yakunlandi! Jami ${totalImported} ta mahsulot qo'shildi.`);
  } catch (err) {
    console.error('Kutilmagan xato:', err.message);
  } finally {
    process.exit(0);
  }
}

importAll();
