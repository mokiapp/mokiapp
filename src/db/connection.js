import knex from 'knex';
import path from 'node:path';
import fs from 'node:fs';
import { env } from '../config/env.js';

if (env.dbClient === 'sqlite3' || env.dbClient === 'better-sqlite3') {
  const dir = path.dirname(env.sqliteFilename);
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
}

export const db = knex({
  client: env.dbClient,
  connection:
    env.dbClient === 'pg'
      ? env.databaseUrl
      : {
          filename: env.sqliteFilename
        },
  useNullAsDefault: env.dbClient === 'sqlite3' || env.dbClient === 'better-sqlite3',
  pool:
    env.dbClient === 'better-sqlite3'
      ? {
          min: 1,
          max: 1,
          afterCreate(connection, done) {
            connection.pragma('journal_mode = WAL');
            connection.pragma('foreign_keys = ON');
            done(null, connection);
          }
        }
      : env.dbClient === 'pg'
      ? {
          min: 2,
          max: 10
        }
      : {
          min: 1,
          max: 1
        }
});

export async function closeDb() {
  await db.destroy();
}
