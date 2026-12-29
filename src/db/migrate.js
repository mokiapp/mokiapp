import { db, closeDb } from './connection.js';
import { env } from '../config/env.js';

async function hasTable(name) {
  return db.schema.hasTable(name);
}

export async function migrate() {
  if (!(await hasTable('users'))) {
    await db.schema.createTable('users', (table) => {
      table.increments('id').primary();
      table.string('telegram_id').notNullable().unique();
      table.string('username');
      table.string('first_name');
      table.decimal('balance', 14, 2).notNullable().defaultTo(0);
      table.string('referral_code').notNullable().unique();
      table.integer('referred_by').references('users.id');
      table.boolean('banned').notNullable().defaultTo(false);
      table.text('ban_reason');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());
    });
  }

  // Add banned column to users table if it doesn't exist
  if (await hasTable('users') && !(await db.schema.hasColumn('users', 'banned'))) {
    await db.schema.alterTable('users', (table) => {
      table.boolean('banned').notNullable().defaultTo(false);
    });
  }

  // Add ban_reason column to users table if it doesn't exist
  if (await hasTable('users') && !(await db.schema.hasColumn('users', 'ban_reason'))) {
    await db.schema.alterTable('users', (table) => {
      table.text('ban_reason');
    });
  }

  // Add theme column to users table if it doesn't exist
  if (await hasTable('users') && !(await db.schema.hasColumn('users', 'theme'))) {
    await db.schema.alterTable('users', (table) => {
      table.string('theme').notNullable().defaultTo('dark');
    });
  }

  // Add last_seen_at column to users table if it doesn't exist
  if (await hasTable('users') && !(await db.schema.hasColumn('users', 'last_seen_at'))) {
    await db.schema.alterTable('users', (table) => {
      table.timestamp('last_seen_at');
    });
  }

  if (!(await hasTable('admins'))) {
    await db.schema.createTable('admins', (table) => {
      table.increments('id').primary();
      table.string('telegram_id').notNullable().unique();
      table.string('role').notNullable().defaultTo('admin');
      table.integer('added_by').references('admins.id');
      table.timestamp('created_at').defaultTo(db.fn.now());
    });
  }

  // Add added_by column to admins table if it doesn't exist
  if (await hasTable('admins') && !(await db.schema.hasColumn('admins', 'added_by'))) {
    await db.schema.alterTable('admins', (table) => {
      table.integer('added_by').references('admins.id');
    });
  }

  // Admin activity logs table
  if (!(await hasTable('admin_logs'))) {
    await db.schema.createTable('admin_logs', (table) => {
      table.increments('id').primary();
      table.integer('admin_id').references('admins.id');
      table.string('action').notNullable(); // create, update, delete, approve, reject, etc.
      table.string('entity_type').notNullable(); // user, order, deposit, product, etc.
      table.integer('entity_id');
      table.text('details'); // JSON string with additional details
      table.string('ip_address');
      table.string('user_agent');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.index(['admin_id']);
      table.index(['entity_type', 'entity_id']);
      table.index(['created_at']);
    });
  }

  // System settings table
  if (!(await hasTable('system_settings'))) {
    await db.schema.createTable('system_settings', (table) => {
      table.increments('id').primary();
      table.string('key').notNullable().unique();
      table.text('value');
      table.string('type').notNullable().defaultTo('string'); // string, number, boolean, json
      table.string('description');
      table.integer('updated_by').references('admins.id');
      table.timestamp('updated_at').defaultTo(db.fn.now());
    });
    
    // Insert default settings
    await db('system_settings').insert([
      { key: 'min_deposit', value: '5000', type: 'number', description: 'Minimum deposit amount' },
      { key: 'referral_bonus', value: '1000', type: 'number', description: 'Referral bonus amount' },
      { key: 'maintenance_mode', value: 'false', type: 'boolean', description: 'Enable maintenance mode' },
      { key: 'db_type', value: process.env.DB_CLIENT || 'sqlite', type: 'string', description: 'Current database type' }
    ]);
  }

  // Payment methods table
  if (!(await hasTable('payment_methods'))) {
    await db.schema.createTable('payment_methods', (table) => {
      table.increments('id').primary();
      table.string('name').notNullable(); // Uzcard, Humo, Click, etc.
      table.string('card_number');
      table.string('card_holder');
      table.string('bank_name');
      table.string('payment_type').notNullable().defaultTo('manual'); // manual or auto
      table.boolean('active').notNullable().defaultTo(true);
      table.integer('sort_order').notNullable().defaultTo(0);
      table.integer('updated_by').references('admins.id');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());
    });
  }

  // Add payment_type column to payment_methods table if it doesn't exist
  if (await hasTable('payment_methods') && !(await db.schema.hasColumn('payment_methods', 'payment_type'))) {
    await db.schema.alterTable('payment_methods', (table) => {
      table.string('payment_type').notNullable().defaultTo('manual');
    });
  }

  // Remove default value from payment_type column to allow explicit values
  if (await hasTable('payment_methods') && await db.schema.hasColumn('payment_methods', 'payment_type')) {
    try {
      // SQLite doesn't support ALTER COLUMN directly, so we need to recreate the table
      const existingData = await db('payment_methods').select('*');
      
      await db.schema.dropTableIfExists('payment_methods');
      
      await db.schema.createTable('payment_methods', (table) => {
        table.increments('id').primary();
        table.string('name').notNullable();
        table.string('card_number');
        table.string('card_holder');
        table.string('bank_name');
        table.string('payment_type').notNullable(); // No default value
        table.boolean('active').notNullable().defaultTo(true);
        table.integer('sort_order').notNullable().defaultTo(0);
        table.integer('updated_by').references('admins.id');
        table.timestamp('created_at').defaultTo(db.fn.now());
        table.timestamp('updated_at').defaultTo(db.fn.now());
      });
      
      // Re-insert data with explicit payment_type
      for (const row of existingData) {
        await db('payment_methods').insert({
          id: row.id,
          name: row.name,
          card_number: row.card_number,
          card_holder: row.card_holder,
          bank_name: row.bank_name,
          payment_type: row.payment_type || 'manual', // Explicit value
          active: row.active,
          sort_order: row.sort_order,
          updated_by: row.updated_by,
          created_at: row.created_at,
          updated_at: row.updated_at
        });
      }
      
      console.log('Payment methods table recreated without default value for payment_type');
    } catch (e) {
      console.log('Note: Could not alter payment_type column:', e.message);
    }
  }

  if (!(await hasTable('products'))) {
    await db.schema.createTable('products', (table) => {
      table.increments('id').primary();
      table.string('category').notNullable();
      table.string('name').notNullable();
      table.string('sku').notNullable().unique();
      table.decimal('price', 14, 2).notNullable();
      table.string('currency').notNullable().defaultTo('UZS');
      table.string('external_product_id');
      table.text('fields_json').notNullable();
      table.boolean('active').notNullable().defaultTo(true);
      table.integer('sort_order').notNullable().defaultTo(0);
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());
    });
  }

  if (!(await hasTable('orders'))) {
    await db.schema.createTable('orders', (table) => {
      table.increments('id').primary();
      table.string('public_id').notNullable().unique();
      table.integer('user_id').notNullable().references('users.id');
      table.integer('product_id').notNullable().references('products.id');
      table.integer('quantity').notNullable().defaultTo(1);
      table.decimal('amount', 14, 2).notNullable();
      table.string('currency').notNullable().defaultTo('UZS');
      table.string('status').notNullable().defaultTo('pending');
      table.string('target_user_id');
      table.string('target_server_id');
      table.string('reseller_tx_id');
      table.text('error_message');
      table.text('meta_json');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());

      // Performance indexes
      table.index('user_id');
      table.index('product_id');
      table.index('status');
      table.index('created_at');
      table.index(['user_id', 'status']);
      table.index(['status', 'created_at']);
      table.index('public_id');
    });
  } else {
    // Add indexes to existing orders table
    const orderIndexes = [
      'CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_orders_product_id ON orders(product_id)',
      'CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)',
      'CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at)',
      'CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders(user_id, status)',
      'CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at)',
      'CREATE INDEX IF NOT EXISTS idx_orders_public_id ON orders(public_id)'
    ];

    for (const sql of orderIndexes) {
      try {
        await db.raw(sql);
      } catch (e) {
        console.log(`Order index creation note: ${e.message}`);
      }
    }
  }

  if (!(await hasTable('transactions'))) {
    await db.schema.createTable('transactions', (table) => {
      table.increments('id').primary();
      table.integer('user_id').notNullable().references('users.id');
      table.string('type').notNullable();
      table.decimal('amount', 14, 2).notNullable();
      table.string('currency').notNullable().defaultTo('UZS');
      table.string('status').notNullable().defaultTo('pending');
      table.string('provider');
      table.string('reference').notNullable().unique();
      table.text('meta_json');
      table.integer('admin_id').references('admins.id');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());

      // Performance indexes
      table.index('user_id');
      table.index('type');
      table.index('status');
      table.index('created_at');
      table.index(['user_id', 'type']);
      table.index(['user_id', 'status']);
      table.index('reference');
    });
  } else {
    // Add indexes to existing transactions table
    const transactionIndexes = [
      'CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type)',
      'CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status)',
      'CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at)',
      'CREATE INDEX IF NOT EXISTS idx_transactions_user_type ON transactions(user_id, type)',
      'CREATE INDEX IF NOT EXISTS idx_transactions_user_status ON transactions(user_id, status)',
      'CREATE INDEX IF NOT EXISTS idx_transactions_reference ON transactions(reference)'
    ];

    for (const sql of transactionIndexes) {
      try {
        await db.raw(sql);
      } catch (e) {
        console.log(`Transaction index creation note: ${e.message}`);
      }
    }
  }

  if (!(await hasTable('referrals'))) {
    await db.schema.createTable('referrals', (table) => {
      table.increments('id').primary();
      table.integer('referrer_id').notNullable().references('users.id');
      table.integer('referred_user_id').notNullable().references('users.id');
      table.string('referral_code').notNullable();
      table.decimal('bonus_amount', 14, 2).notNullable().defaultTo(0);
      table.string('status').notNullable().defaultTo('completed');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.unique(['referrer_id', 'referred_user_id']);
    });
  }

  // Update referrals table if it exists with old schema
  if (await hasTable('referrals') && !(await db.schema.hasColumn('referrals', 'referred_user_id'))) {
    await db.schema.alterTable('referrals', (table) => {
      table.renameColumn('referred_id', 'referred_user_id');
    });
  }

  if (await hasTable('referrals') && !(await db.schema.hasColumn('referrals', 'referral_code'))) {
    await db.schema.alterTable('referrals', (table) => {
      table.string('referral_code').notNullable().defaultTo('');
    });
  }

  if (!(await hasTable('promo_codes'))) {
    await db.schema.createTable('promo_codes', (table) => {
      table.increments('id').primary();
      table.string('code').notNullable().unique();
      table.string('type').notNullable();
      table.decimal('amount', 14, 2).notNullable();
      table.integer('max_redemptions');
      table.integer('redeemed_count').notNullable().defaultTo(0);
      table.timestamp('expires_at');
      table.boolean('active').notNullable().defaultTo(true);
      table.integer('created_by').references('admins.id');
      table.timestamp('created_at').defaultTo(db.fn.now());
    });
  }

  if (!(await hasTable('promo_redemptions'))) {
    await db.schema.createTable('promo_redemptions', (table) => {
      table.increments('id').primary();
      table.integer('promo_code_id').notNullable().references('promo_codes.id');
      table.integer('user_id').notNullable().references('users.id');
      table.decimal('amount', 14, 2).notNullable();
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.unique(['promo_code_id', 'user_id']);
    });
  }

  if (await hasTable('products') && !(await db.schema.hasColumn('products', 'market'))) {
    await db.schema.alterTable('products', (table) => {
      table.string('market').notNullable().defaultTo('default');
    });
  }

  if (!(await hasTable('start_config'))) {
    await db.schema.createTable('start_config', (table) => {
      table.increments('id').primary();
      table.text('image_url');
      table.text('welcome_text').notNullable();
      table.text('channel_url');
      table.string('channel_button_text').notNullable().defaultTo('📢 Yangiliklar kanali');
      table.string('primary_button_text').notNullable().defaultTo('🛍 Xaridni boshlash');
      table.integer('updated_by').references('admins.id');
      table.timestamp('updated_at').defaultTo(db.fn.now());
    });
    
    // Insert default configuration
    await db('start_config').insert({
      welcome_text: 'Welcome to MOKI.\nBuy products quickly and conveniently through our bot.',
      channel_button_text: '📢 Yangiliklar kanali',
      primary_button_text: '🛍 Xaridni boshlash'
    });
  }

  // Add indexes to users table for better query performance
  if (await hasTable('users')) {
    const userIndexes = [
      'CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id)',
      'CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)',
      'CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by)',
      'CREATE INDEX IF NOT EXISTS idx_users_banned ON users(banned)',
      'CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at)'
    ];

    for (const sql of userIndexes) {
      try {
        await db.raw(sql);
      } catch (e) {
        console.log(`User index creation note: ${e.message}`);
      }
    }
  }

  if (!(await hasTable('deposits'))) {
    await db.schema.createTable('deposits', (table) => {
      table.increments('id').primary();
      table.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.string('order_id'); // AutoPayCard order ID
      table.decimal('amount', 15, 2).notNullable();
      table.decimal('unique_amount', 15, 2); // For auto payments
      table.string('currency', 10).defaultTo('UZS');
      table.string('payment_method', 50).notNullable(); // 'manual' or 'auto'
      table.string('status', 50).notNullable().defaultTo('pending'); // 'pending', 'paid', 'cancelled', 'failed', 'expired'
      table.text('receipt_image'); // Receipt image URL for manual payments
      table.text('card_info'); // Card information shown to user
      table.string('transaction_id'); // External transaction ID for auto payments
      table.text('notes'); // Admin notes
      table.timestamp('paid_at');
      table.timestamp('cancelled_at');
      table.timestamp('expires_at'); // For auto payments expiration
      table.integer('cancelled_by').references('id').inTable('admins').onDelete('SET NULL');
      table.text('cancel_reason');
      table.timestamps(true, true);

      table.index('user_id');
      table.index('status');
      table.index('payment_method');
      table.index('created_at');
      table.index(['user_id', 'status']);
      table.index('unique_amount');
      table.index('order_id');
      table.index('expires_at');
    });
  } else {
    // Add missing columns to existing deposits table
    const columnsToAdd = [
      { name: 'user_id', sql: 'ALTER TABLE deposits ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE' },
      { name: 'order_id', sql: 'ALTER TABLE deposits ADD COLUMN order_id VARCHAR(255)' },
      { name: 'unique_amount', sql: 'ALTER TABLE deposits ADD COLUMN unique_amount DECIMAL(15,2)' },
      { name: 'payment_method', sql: 'ALTER TABLE deposits ADD COLUMN payment_method VARCHAR(50) NOT NULL DEFAULT \'manual\'' },
      { name: 'card_number', sql: 'ALTER TABLE deposits ADD COLUMN card_number VARCHAR(255)' },
      { name: 'card_info', sql: 'ALTER TABLE deposits ADD COLUMN card_info TEXT' },
      { name: 'transaction_id', sql: 'ALTER TABLE deposits ADD COLUMN transaction_id VARCHAR(255)' },
      { name: 'payment_id', sql: 'ALTER TABLE deposits ADD COLUMN payment_id VARCHAR(50)' },
      { name: 'receipt_image', sql: 'ALTER TABLE deposits ADD COLUMN receipt_image TEXT' },
      { name: 'notes', sql: 'ALTER TABLE deposits ADD COLUMN notes TEXT' },
      { name: 'paid_at', sql: 'ALTER TABLE deposits ADD COLUMN paid_at TIMESTAMP' },
      { name: 'cancelled_at', sql: 'ALTER TABLE deposits ADD COLUMN cancelled_at TIMESTAMP' },
      { name: 'expires_at', sql: 'ALTER TABLE deposits ADD COLUMN expires_at TIMESTAMP' },
      { name: 'cancelled_by', sql: 'ALTER TABLE deposits ADD COLUMN cancelled_by INTEGER' },
      { name: 'cancel_reason', sql: 'ALTER TABLE deposits ADD COLUMN cancel_reason TEXT' },
      { name: 'currency', sql: "ALTER TABLE deposits ADD COLUMN currency VARCHAR(10) DEFAULT 'UZS'" }
    ];

    for (const column of columnsToAdd) {
      const hasColumn = await db.schema.hasColumn('deposits', column.name);
      if (!hasColumn) {
        try {
          await db.raw(column.sql);
          console.log(`Added column ${column.name} to deposits table`);
        } catch (error) {
          console.log(`Note adding column ${column.name}: ${error.message}`);
        }
      }
    }

    // Add indexes if they don't exist
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_deposits_payment_method ON deposits(payment_method)',
      'CREATE INDEX IF NOT EXISTS idx_deposits_unique_amount ON deposits(unique_amount)',
      'CREATE INDEX IF NOT EXISTS idx_deposits_order_id ON deposits(order_id)',
      'CREATE INDEX IF NOT EXISTS idx_deposits_expires_at ON deposits(expires_at)'
    ];

    for (const sql of indexes) {
      try {
        await db.raw(sql);
      } catch (e) {
        console.log(`Index creation note: ${e.message}`);
      }
    }
  }

  if (!(await hasTable('payment_orders'))) {
    await db.schema.createTable('payment_orders', (table) => {
      table.string('order_id', 36).primary();
      table.integer('user_id').notNullable().references('users.id');
      table.decimal('amount', 14, 2).notNullable();
      table.string('currency').notNullable().defaultTo('UZS');
      table.string('provider').notNullable(); // click, uzcard, humo
      table.string('status').notNullable().defaultTo('pending'); // pending, waiting_payment, processing, success, failed, expired
      table.string('payment_url');
      table.string('payment_id');
      table.string('merchant_trans_id');
      table.timestamp('expires_at');
      table.timestamp('paid_at');
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());
      table.index(['user_id']);
      table.index(['status']);
      table.index(['provider']);
    });
  }

  // Server-specific pricing table for MLBB and other games
  if (!(await hasTable('product_pricing'))) {
    await db.schema.createTable('product_pricing', (table) => {
      table.increments('id').primary();
      table.integer('product_id').notNullable().references('products.id');
      table.string('market').notNullable(); // uzb, global, ph, etc.
      table.string('server_id'); // optional server-specific pricing
      table.decimal('price', 14, 2).notNullable();
      table.string('currency').notNullable().defaultTo('UZS');
      table.boolean('active').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());
      table.unique(['product_id', 'market', 'server_id']);
      table.index(['product_id']);
      table.index(['market']);
    });
  }

  // Categories table for managing game/service categories
  if (!(await hasTable('categories'))) {
    await db.schema.createTable('categories', (table) => {
      table.string('id').primary(); // mlbb, pubg, standoff2, etc.
      table.string('name').notNullable(); // Mobile Legends, PUBG, etc.
      table.string('icon').notNullable(); // 🎮, ⚡, etc.
      table.boolean('active').notNullable().defaultTo(true);
      table.integer('sort_order').notNullable().defaultTo(0);
      table.timestamp('created_at').defaultTo(db.fn.now());
      table.timestamp('updated_at').defaultTo(db.fn.now());
    });

    // Insert default categories
    await db('categories').insert([
      { id: 'mlbb', name: 'Mobile Legends', icon: '🎮', active: true, sort_order: 1 },
      { id: 'pubg', name: 'PUBG Mobile', icon: '⚡', active: true, sort_order: 2 },
      { id: 'freefire', name: 'Free Fire', icon: '☄', active: true, sort_order: 3 },
      { id: 'standoff2', name: 'Standoff 2', icon: '🔫', active: true, sort_order: 4 },
      { id: 'stars', name: 'Telegram Stars', icon: '✨', active: true, sort_order: 5 },
      { id: 'premium', name: 'Premium', icon: '💠', active: true, sort_order: 6 }
    ]);
  }

  // Create user_activity table
  const hasUserActivity = await db.schema.hasTable('user_activity');
  if (!hasUserActivity) {
    await db.schema.createTable('user_activity', (table) => {
      table.increments('id').primary();
      table.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.string('action', 50).notNullable(); // login, order, deposit, etc.
      table.text('details'); // JSON string
      table.string('ip_address', 45);
      table.text('user_agent');
      table.timestamps(true, true);

      table.index('user_id');
      table.index('action');
      table.index('created_at');
    });
  }

  // Create roles table
  const hasRoles = await db.schema.hasTable('roles');
  if (!hasRoles) {
    await db.schema.createTable('roles', (table) => {
      table.increments('id').primary();
      table.string('name', 50).notNullable().unique(); // super_admin, admin, moderator, viewer
      table.string('display_name', 100).notNullable();
      table.text('description');
      table.json('permissions'); // Array of permissions
      table.timestamps(true, true);
    });

    // Insert default roles
    await db('roles').insert([
      {
        name: 'super_admin',
        display_name: 'Super Admin',
        description: 'Full access to all features',
        permissions: JSON.stringify(['*'])
      },
      {
        name: 'admin',
        display_name: 'Admin',
        description: 'Access to most admin features',
        permissions: JSON.stringify([
          'users.view', 'users.edit', 'users.ban', 'users.unban',
          'orders.view', 'orders.edit', 'orders.refund',
          'products.view', 'products.edit', 'products.delete',
          'categories.view', 'categories.edit',
          'deposits.view', 'deposits.approve', 'deposits.reject',
          'promos.view', 'promos.edit',
          'broadcast.send',
          'analytics.view',
          'export.data'
        ])
      },
      {
        name: 'moderator',
        display_name: 'Moderator',
        description: 'Limited admin access',
        permissions: JSON.stringify([
          'users.view',
          'orders.view', 'orders.edit',
          'products.view',
          'deposits.view',
          'analytics.view'
        ])
      },
      {
        name: 'viewer',
        display_name: 'Viewer',
        description: 'Read-only access',
        permissions: JSON.stringify([
          'users.view',
          'orders.view',
          'products.view',
          'analytics.view'
        ])
      }
    ]);
  }

  // Create admin_roles table
  const hasAdminRoles = await db.schema.hasTable('admin_roles');
  if (!hasAdminRoles) {
    await db.schema.createTable('admin_roles', (table) => {
      table.increments('id').primary();
      table.integer('admin_id').notNullable().references('id').inTable('admins').onDelete('CASCADE');
      table.integer('role_id').notNullable().references('id').inTable('roles').onDelete('CASCADE');
      table.timestamps(true, true);

      table.unique(['admin_id', 'role_id']);
      table.index('admin_id');
      table.index('role_id');
    });
  }

  // Add role_id to admins table if not exists
  const hasRoleIdColumn = await db.schema.hasColumn('admins', 'role_id');
  if (!hasRoleIdColumn) {
    await db.schema.alterTable('admins', table => {
      table.integer('role_id');
    });
  }

  // Create api_keys table
  const hasApiKeys = await db.schema.hasTable('api_keys');
  if (!hasApiKeys) {
    await db.schema.createTable('api_keys', (table) => {
      table.increments('id').primary();
      table.string('name', 255).notNullable();
      table.integer('user_id').references('id').inTable('users').onDelete('CASCADE');
      table.string('hashed_key', 64).notNullable().unique();
      table.json('scopes');
      table.timestamp('expires_at');
      table.timestamp('last_used_at');
      table.boolean('is_active').defaultTo(true);
      table.timestamps(true, true);

      table.index('user_id');
      table.index('hashed_key');
      table.index('expires_at');
      table.index('is_active');
    });
  }

  // Performance indexes are already handled inside createTable blocks with table.index()

  // ─── Markup % for categories ──────────────────────────────────────────────
  if (await hasTable('categories') && !(await db.schema.hasColumn('categories', 'markup_percent'))) {
    await db.schema.alterTable('categories', (table) => {
      table.decimal('markup_percent', 5, 2).notNullable().defaultTo(0);
    });
    console.log('Added markup_percent to categories');
  }

  // ─── Discount promo codes ─────────────────────────────────────────────────
  if (await hasTable('promo_codes') && !(await db.schema.hasColumn('promo_codes', 'discount_percent'))) {
    await db.schema.alterTable('promo_codes', table => {
      table.decimal('discount_percent', 5, 2);
    });
    console.log('Added discount_percent to promo_codes');
  }

  if (await hasTable('promo_codes') && !(await db.schema.hasColumn('promo_codes', 'min_order_amount'))) {
    await db.schema.alterTable('promo_codes', table => {
      table.decimal('min_order_amount', 14, 2).defaultTo(0);
    });
    console.log('Added min_order_amount to promo_codes');
  }

  // ─── Discount amount on orders ────────────────────────────────────────────
  if (await hasTable('orders') && !(await db.schema.hasColumn('orders', 'discount_amount'))) {
    await db.schema.alterTable('orders', table => {
      table.decimal('discount_amount', 14, 2).defaultTo(0);
    });
    console.log('Added discount_amount to orders');
  }

  if (await hasTable('orders') && !(await db.schema.hasColumn('orders', 'promo_code'))) {
    await db.schema.alterTable('orders', table => {
      table.string('promo_code', 50);
    });
    console.log('Added promo_code to orders');
  }
  // Add image_url to categories
  if (await hasTable('categories') && !(await db.schema.hasColumn('categories', 'image_url'))) {
    await db.schema.alterTable('categories', (table) => {
      table.text('image_url');
    });
    console.log('Added image_url to categories');
  }

  // Ensure image_url is TEXT (Base64 can exceed 255 chars)
  if (env.dbClient === 'pg' && await hasTable('categories') && (await db.schema.hasColumn('categories', 'image_url'))) {
    await db.raw('ALTER TABLE categories ALTER COLUMN image_url TYPE TEXT');
    console.log('Altered image_url to TEXT in categories');
  }

  // One-time magic login tokens for external browser authentication
  if (!(await hasTable('magic_login_tokens'))) {
    await db.schema.createTable('magic_login_tokens', (table) => {
      table.increments('id').primary();
      table.string('token_hash', 64).notNullable().unique();
      table.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.string('telegram_id').notNullable();
      table.string('chat_id');
      table.integer('message_id');
      table.string('redirect_to').notNullable().defaultTo('/app');
      table.bigInteger('expires_at_ms').notNullable();
      table.bigInteger('used_at_ms');
      table.timestamp('created_at').defaultTo(db.fn.now());

      table.index('token_hash');
      table.index('user_id');
      table.index('expires_at_ms');
    });
  }

  // Persistent browser sessions created via magic login links
  if (!(await hasTable('user_sessions'))) {
    await db.schema.createTable('user_sessions', (table) => {
      table.increments('id').primary();
      table.string('token_hash', 64).notNullable().unique();
      table.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.bigInteger('expires_at_ms').notNullable();
      table.bigInteger('revoked_at_ms');
      table.timestamp('last_used_at').defaultTo(db.fn.now());
      table.timestamp('created_at').defaultTo(db.fn.now());

      table.index('token_hash');
      table.index('user_id');
      table.index('expires_at_ms');
    });
  }

  // Ensure users.last_name exists so full Telegram names (first + last) are stored
  if ((await hasTable('users')) && !(await db.schema.hasColumn('users', 'last_name'))) {
    await db.schema.alterTable('users', (table) => {
      table.string('last_name');
    });
  }
}

if (process.argv[1]?.endsWith('migrate.js')) {
  migrate()
    .then(() => {
      console.log('Database migrated');
      return closeDb();
    })
    .catch(async (error) => {
      console.error(error);
      await closeDb();
      process.exit(1);
    });
}








