import axios from 'axios';

import { nanoid } from 'nanoid';
import { env } from '../config/env.js';

export class ResellerClient {
  async submitOrder({ order, product, target }) {
    const config = this.getConfig(product.category);

    if (config.provider === 'mock') {
      return {
        transactionId: `MOCK-${nanoid(12).toUpperCase()}`,
        status: 'processing'
      };
    }

    // Coindrop API for all services
    if (config.provider === 'coindrop') {
      return this.submitCoindropOrder({ order, product, target, config });
    }

    // Default format for other providers
    const response = await axios.post(
      `${config.baseUrl.replace(/\/$/, '')}/orders`,
      {
        product_id: product.external_product_id,
        quantity: order.quantity,
        reference: order.public_id,
        category: product.category,
        target
      },
      {
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'x-api-secret': config.apiSecret
        },
        timeout: 15000
      }
    );

    return {
      transactionId: response.data.transaction_id || response.data.id,
      status: response.data.status || 'processing'
    };
  }

  async submitCoindropOrder({ order, product, target, config }) {
    // Coindrop API format for all services
    const payload = {
      game_key: this.getCoindropGameKey(product.category),
      product_id: product.external_product_id,
      external_ref: order.public_id,
      notification_url: `${env.publicUrl}/api/callbacks/coindrop`
    };

    // Handle player_id based on category
    if (['stars', 'premium'].includes(product.category)) {
      // Telegram services: use username
      payload.player_id = target.telegramUsername?.replace('@', '') || target.telegramUsername;
    } else {
      // Game services: use playerId
      payload.player_id = target.playerId;
    }

    // Add server_id for games that require it (MLBB)
    if (target.serverId && ['mlbb'].includes(product.category)) {
      payload.server_id = target.serverId;
    }

    // Telegram Stars: amount-based (custom amount)
    if (product.category === 'stars') {
      payload.amount = product.external_product_id || 100; // Default 100 stars
      delete payload.product_id; // Stars uses amount, not product_id
    }

    try {
      const response = await axios.post(
        `${config.baseUrl.replace(/\/$/, '')}/orders`,
        payload,
        {
          headers: {
            'X-API-Key': config.apiKey,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );

      return {
        transactionId: response.data.order_id,
        status: response.data.status || 'processing'
      };
    } catch (error) {
      throw this.handleApiError(error);
    }
  }

  handleApiError(error) {
    if (error.response) {
      const status = error.response.status;
      const data = error.response.data;

      // Maxsus xatolik xabarlari

      if (status === 400) return new Error(`Noto'g'ri ma'lumotlar: ${data.message || "ID noto'g'ri"}`);
      if (status === 401 || status === 403) return new Error('Tizimda texnik sozlash ishlari ketmoqda (Auth error)');
      if (status === 429) return new Error('So\'rovlar ko\'payib ketdi, birozdan so\'ng urinib ko\'ring');
      if (status >= 500) return new Error('Reseller serverida muammo yuzaga keldi. Birozdan so\'ng qayta tekshiramiz.');
      
      return new Error(data.message || 'Buyurtma berishda xatolik yuz berdi');
    } else if (error.request) {
      return new Error('Reseller serveri bilan aloqa uzildi. Buyurtma navbatga qo\'yildi.');
    }
    return error;
  }

  getCoindropGameKey(category) {
    const gameKeys = {
      'pubg': 'pubg-mobile-buykos',
      'mlbb': 'mobile-legends-global',
      'freefire': 'free-fire-cis-new',
      'bloodstrike': 'blood-strike',
      'deltaforce': 'delta-force',
      'arenabreakout': 'arena-breakout',
      'stars': 'telegram-stars',
      'premium': 'telegram-premium',
      'standoff2': 'standoff2-buydon'
    };
    return gameKeys[category] || category;
  }

  async getProducts(category) {
    const config = this.getConfig(category);
    if (config.provider === 'mock') {
      return [
        { id: 'mock-1', external_id: 'mock-1', name: 'Mock 60 UC', price: 10000, category },
        { id: 'mock-2', external_id: 'mock-2', name: 'Mock 325 UC', price: 50000, category }
      ];
    }

    if (config.provider === 'coindrop') {
      try {
        const gameKey = this.getCoindropGameKey(category);
        const response = await axios.get(
          `${config.baseUrl.replace(/\/$/, '')}/games/${gameKey}/products`,
          {
            headers: {
              'X-API-Key': config.apiKey,
              'Content-Type': 'application/json'
            },
            timeout: 10000
          }
        );
        // Map Coindrop products to standard format
        return (response.data.products || []).map(p => ({
          external_id: String(p.id),
          name: p.name || `${p.amount || ''} Item`,
          price: Number(p.price_uzs || p.price_usd || 0),
          category: category,
          market: 'default'
        }));
      } catch (error) {
        console.error('Failed to fetch Coindrop products:', error?.response?.data || error.message);

        const detail = error?.response?.data?.detail || error?.response?.data?.message;
        if (error?.response?.status === 404) {
          throw new Error('Bu kategoriya API tarmog\'ida mavjud emas yoki noto\'g\'ri. Faqat qo\'lda boshqariladigan bo\'lishi mumkin.');
        }
        throw new Error('API xatosi: ' + (detail || error.message));
      }
    }

    throw new Error('This provider does not support fetching products');
  }

  async getOrderStatus(resellerTxId, category = null) {
    const config = this.getConfig(category);

    if (config.provider === 'mock') {
      return { status: 'success' };
    }

    if (config.provider === 'coindrop') {
      return this.getCoindropOrderStatus(resellerTxId, config);
    }

    const response = await axios.get(`${config.baseUrl.replace(/\/$/, '')}/orders/${resellerTxId}`, {
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'x-api-secret': config.apiSecret
      },
      timeout: 10000
    });

    return {
      status: response.data.status,
      raw: response.data
    };
  }

  async getCoindropOrderStatus(resellerTxId, config) {
    const response = await axios.get(
      `${config.baseUrl.replace(/\/$/, '')}/orders/${resellerTxId}`,
      {
        headers: {
          'X-API-Key': config.apiKey,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );

    return {
      status: response.data.status,
      raw: response.data
    };
  }

  getConfig(category) {
    if (['stars', 'premium'].includes(category)) {
      return env.telegramReseller;
    }
    return env.reseller;
  }
}

export const resellerClient = new ResellerClient();
