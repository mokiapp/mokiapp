import { db } from '../db/connection.js';

export class User {
  static get tableName() {
    return 'users';
  }

  static async getById(id) {
    return db(this.tableName).where({ id }).first();
  }

  static async getByTelegramId(telegramId) {
    return db(this.tableName).where({ telegram_id: telegramId }).first();
  }

  static async updateBalance(id, amount) {
    return db(this.tableName)
      .where({ id })
      .increment('balance', amount)
      .update({ updated_at: db.fn.now() });
  }
}
