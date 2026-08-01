import { createPaymentOrder, updatePaymentOrderStatus, getPaymentOrder, getUserPaymentOrders } from '../services/paymentOrders.js';
import { generateClickInvoice } from '../services/clickPayment.js';
import { generateUzcardInvoice } from '../services/uzcardPayment.js';

export async function createPaymentOrderController(req, res, next) {
  try {
    const { amount } = req.body;
    
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount' });
    }
    
    const order = await createPaymentOrder(req.user.id, amount, 'pending');
    
    res.status(201).json({
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      status: order.status,
      expires_at: order.expires_at
    });
  } catch (error) {
    next(error);
  }
}

export async function selectPaymentProviderController(req, res, next) {
  try {
    const { order_id, provider } = req.body;
    
    if (!order_id || !provider) {
      return res.status(400).json({ error: 'order_id and provider are required' });
    }
    
    if (!['click', 'uzcard', 'humo'].includes(provider)) {
      return res.status(400).json({ error: 'Invalid provider' });
    }
    
    const order = await getPaymentOrder(order_id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    if (order.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    
    if (order.status !== 'pending') {
      return res.status(400).json({ error: 'Order is not in pending status' });
    }
    
    // Check if order is expired
    if (new Date(order.expires_at) < new Date()) {
      await updatePaymentOrderStatus(order_id, 'expired');
      return res.status(400).json({ error: 'Order has expired' });
    }
    
    let paymentUrl;
    
    if (provider === 'click') {
      paymentUrl = await generateClickInvoice(order);
    } else if (provider === 'uzcard' || provider === 'humo') {
      paymentUrl = await generateUzcardInvoice(order, provider);
    }
    
    await updatePaymentOrderStatus(order_id, 'waiting_payment', { payment_url: paymentUrl });
    
    res.json({
      order_id: order.order_id,
      provider,
      payment_url: paymentUrl,
      status: 'waiting_payment'
    });
  } catch (error) {
    next(error);
  }
}

export async function getPaymentOrderStatusController(req, res, next) {
  try {
    const { order_id } = req.params;
    
    const order = await getPaymentOrder(order_id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    if (order.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    
    res.json({
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      provider: order.provider,
      status: order.status,
      created_at: order.created_at,
      expires_at: order.expires_at,
      paid_at: order.paid_at
    });
  } catch (error) {
    next(error);
  }
}

export async function getUserPaymentOrdersController(req, res, next) {
  try {
    const orders = await getUserPaymentOrders(req.user.id, 20);
    
    res.json(orders);
  } catch (error) {
    next(error);
  }
}
