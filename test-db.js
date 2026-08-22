import { db } from './src/db/connection.js';

async function listTables() {
  const tables = await db.raw("SELECT name FROM sqlite_master WHERE type='table'");
  console.log(tables);
  
  // also check if categories table exists
  const hasCategories = tables.some(t => t.name === 'categories');
  if (hasCategories) {
    const cats = await db('categories').select('*');
    console.log("Categories:", cats);
  }
  process.exit(0);
}

listTables();
