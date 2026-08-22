import { db } from '../db/connection.js';

export class PaymentMethod {
  static get tableName() {
    return 'payment_methods';
  }

  static async getAllActive() {
    // Return all active payment methods
    return db(this.tableName)
      .where({ active: true })
      .select('id', 'bank_name as bankName', 'card_number as cardNumber', 'card_holder as holderName');
  }

  static async getById(id) {
    return db(this.tableName).where({ id }).first();
  }
}
