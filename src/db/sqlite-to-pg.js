import knex from 'knex';

const sqliteDb = knex({
  client: 'better-sqlite3',
  connection: { filename: './data/byzen.sqlite' },
  useNullAsDefault: true
});

const pgDb = knex({
  client: 'pg',
  connection: 'postgres://byzen_user:byzen_pass_123!@localhost:5432/byzen_db',
  useNullAsDefault: true
});

// Tables in dependency order (parents first)
const tables = [
  'roles',
  'admins',
  'admin_roles',
  'admin_logs',
  'categories',
  'products',
  'product_pricing',
  'users',
  'api_keys',
  'user_activity',
  'referrals',
  'promo_codes',
  'promo_redemptions',
  'deposits',
  'orders',
  'transactions',
  'payment_methods',
  'payment_orders',
  'start_config',
  'system_settings'
];

function cleanRow(row) {
  const r = { ...row };
  for (const key of Object.keys(r)) {
    // Convert SQLite integer booleans to PG booleans
    if (r[key] === 1 || r[key] === 0) {
      const boolCols = ['banned','is_active','active','in_stock'];
      if (boolCols.includes(key) || key.startsWith('is_')) {
        r[key] = r[key] === 1;
      }
    }
    // Convert numeric timestamps to ISO strings
    if (r[key] !== null && typeof r[key] === 'number' &&
        (key.endsWith('_at') || key === 'date')) {
      r[key] = new Date(r[key]).toISOString();
    }
    // Remove undefined
    if (r[key] === undefined) {
      r[key] = null;
    }
  }
  return r;
}

async function migrateData() {
  console.log('🚀 Starting data migration from SQLite → PostgreSQL...\n');

  // First clear all tables in reverse dependency order
  console.log('🗑  Clearing existing data...');
  const reversed = [...tables].reverse();
  for (const tableName of reversed) {
    try {
      await pgDb.raw(`TRUNCATE "${tableName}" RESTART IDENTITY CASCADE`);
    } catch (e) {
      // table may not exist or no rows - ok
    }
  }
  console.log('✅ Done clearing.\n');

  for (const tableName of tables) {
    process.stdout.write(`📋 Migrating [${tableName}]... `);

    // Check if table exists in SQLite
    let rows;
    try {
      rows = await sqliteDb(tableName).select('*');
    } catch (e) {
      console.log(`⚠️  table not in SQLite, skipping.`);
      continue;
    }

    if (rows.length === 0) {
      console.log(`skipped (0 rows)`);
      continue;
    }

    // Check what columns PG table has
    const pgCols = await pgDb(tableName).columnInfo();
    const pgColNames = Object.keys(pgCols);

    const chunkSize = 200;
    let inserted = 0;

    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map(row => {
        const clean = cleanRow(row);
        // Only keep columns that exist in PG
        const filtered = {};
        for (const k of pgColNames) {
          if (k in clean) {
            filtered[k] = clean[k];
          }
        }
        return filtered;
      });

      // Use raw insert with ON CONFLICT DO NOTHING to skip duplicates
      for (const rowObj of chunk) {
        const availableCols = pgColNames.filter(c => c in rowObj);
        const colsSql = availableCols.map(c => `"${c}"`).join(', ');
        const vals = availableCols.map(c => rowObj[c]);
        const placeholders = vals.map(() => '?').join(', ');
        try {
          await pgDb.raw(
            `INSERT INTO "${tableName}" (${colsSql}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
            vals
          );
          inserted++;
        } catch (rowErr) {
          console.log(`\n  ⚠️  Row error in [${tableName}]:`, rowErr.message);
          console.log('  Row:', rowObj);
        }
      }
    }

    // Reset sequence
    try {
      if ('id' in rows[0] && typeof rows[0].id === 'number') {
        const res = await pgDb(tableName).max('id as m').first();
        if (res.m) {
          await pgDb.raw(
            `SELECT setval(pg_get_serial_sequence('"${tableName}"', 'id'), ${res.m})`
          );
        }
      }
    } catch (e) {
      // non-integer id or no sequence — ok
    }

    console.log(`${inserted}/${rows.length} rows ✅`);
  }

  console.log('\n🎉 Migration completed successfully!');
  await sqliteDb.destroy();
  await pgDb.destroy();
}

migrateData().catch(err => {
  console.error('\n❌ Migration failed:', err.message);
  process.exit(1);
});
