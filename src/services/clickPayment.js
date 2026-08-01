import crypto from 'crypto';
import { env } from '../config/env.js';

export async function generateClickInvoice(order) {
  const clickMerchantId = env.click.merchantId;
  const clickServiceId = env.click.serviceId;
  const clickSecretKey = env.click.secretKey;
  
  if (!clickMerchantId || !clickServiceId || !clickSecretKey) {
    throw new Error('Click payment credentials not configured');
  }
  
  const merchantTransId = order.order_id;
  const amount = order.amount;
  const currency = order.currency;
  
  // Click API parameters
  const params = {
    click_trans_id: Date.now(),
    service_id: clickServiceId,
    merchant_trans_id: merchantTransId,
    amount: amount,
    action: 1, // 1 = payment
    sign_time: Math.floor(Date.now() / 1000)
  };
  
  // Generate signature
  const signature = generateClickSignature(params, clickSecretKey);
  params.sign = signature;
  
  // Generate payment URL
  const paymentUrl = `https://my.click.uz/services/pay?${new URLSearchParams(params).toString()}`;
  
  return paymentUrl;
}

export function generateClickSignature(params, secretKey) {
  const { click_trans_id, service_id, merchant_trans_id, amount, action, sign_time } = params;
  
  const signatureString = `${click_trans_id}${service_id}${merchant_trans_id}${amount}${action}${sign_time}${secretKey}`;
  
  return crypto.createHash('md5').update(signatureString).digest('hex');
}

export function verifyClickSignature(params, secretKey) {
  const { sign, ...otherParams } = params;
  const calculatedSignature = generateClickSignature(otherParams, secretKey);
  
  return sign === calculatedSignature;
}

export async function handleClickCallback(params) {
  const clickMerchantId = env.click.merchantId;
  const clickServiceId = env.click.serviceId;
  const clickSecretKey = env.click.secretKey;
  
  if (!clickMerchantId || !clickServiceId || !clickSecretKey) {
    throw new Error('Click payment credentials not configured');
  }
  
  // Verify signature
  if (!verifyClickSignature(params, clickSecretKey)) {
    throw new Error('Invalid signature');
  }
  
  const { merchant_trans_id, action, error, error_note } = params;
  
  const { getPaymentOrder, updatePaymentOrderStatus, processSuccessfulPayment } = await import('./paymentOrders.js');
  
  const order = await getPaymentOrder(merchant_trans_id);
  if (!order) {
    return { error: -1, error_note: 'Order not found' };
  }
  
  if (order.status === 'success') {
    return { error: -7, error_note: 'Already paid' };
  }
  
  // Check if order is expired
  if (new Date(order.expires_at) < new Date()) {
    await updatePaymentOrderStatus(merchant_trans_id, 'expired');
    return { error: -8, error_note: 'Order expired' };
  }
  
  if (action === 1) {
    // Prepare payment
    await updatePaymentOrderStatus(merchant_trans_id, 'processing', {
      payment_id: params.click_trans_id
    });
    
    return { error: 0, error_note: 'OK' };
  } else if (action === 0) {
    // Payment completed
    if (error === 0) {
      await processSuccessfulPayment(merchant_trans_id);
      return { error: 0, error_note: 'OK' };
    } else {
      await updatePaymentOrderStatus(merchant_trans_id, 'failed');
      return { error: -2, error_note: error_note || 'Payment failed' };
    }
  }
  
  return { error: -3, error_note: 'Invalid action' };
}
