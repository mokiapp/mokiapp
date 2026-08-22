import { db } from '../db/connection.js';

export class Transaction {
  static get tableName() {
    return 'transactions';
  }

  static async getById(id) {
    return db(this.tableName).where({ id }).first();
  }
}
