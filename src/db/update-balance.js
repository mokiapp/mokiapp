import { db, closeDb } from './connection.js';

const TELEGRAM_ID = '5994390459';
const NEW_BALANCE = 400000.00;

async function updateBalance() {
  try {
    // Check if user exists
    const user = await db('users').where('telegram_id', TELEGRAM_ID).first();
    
    if (!user) {
      console.log(`User with Telegram ID ${TELEGRAM_ID} not found`);
      await closeDb();
      process.exit(1);
    }
    
    console.log(`Found user: ${user.username || 'No username'} (ID: ${user.id})`);
    console.log(`Current balance: ${user.balance}`);
    
    // Update balance
    const updated = await db('users')
      .where('telegram_id', TELEGRAM_ID)
      .update({
        balance: NEW_BALANCE,
        updated_at: db.fn.now()
      });
    
    if (updated) {
      console.log(`✓ Balance updated to ${NEW_BALANCE.toLocaleString()} UZS`);
    } else {
      console.log('Failed to update balance');
    }
    
    await closeDb();
  } catch (error) {
    console.error('Error:', error);
    await closeDb();
    process.exit(1);
  }
}

updateBalance();
