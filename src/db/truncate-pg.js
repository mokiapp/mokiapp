import knex from 'knex';

const pgDb = knex({
  client: 'pg',
  connection: 'postgres://byzen_user:byzen_pass_123!@localhost:5432/byzen_db',
  useNullAsDefault: true
});

const tables = [
  'promo_redemptions','payment_orders','transactions','orders',
  'deposits','api_keys','user_activity','referrals',
  'admin_logs','admin_roles','admins','roles',
  'promo_codes','users','products','product_pricing',
  'categories','payment_methods','start_config','system_settings'
];

async function clean() {
  for (const t of tables) {
    try {
      await pgDb.raw(`TRUNCATE TABLE "${t}" RESTART IDENTITY CASCADE`);
      console.log(`Truncated ${t}`);
    } catch(e) {
      console.log(`Skipped ${t}: ${e.message}`);
    }
  }
  await pgDb.destroy();
  console.log('Done!');
}

clean().catch(e => { console.error(e); process.exit(1); });
