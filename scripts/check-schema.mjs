import Database from 'better-sqlite3';
const db = new Database('./data/byzen.sqlite');
console.log('--- deposits columns ---');
console.log(db.prepare("PRAGMA table_info(deposits)").all());
console.log('--- transactions columns ---');
console.log(db.prepare("PRAGMA table_info(transactions)").all());
