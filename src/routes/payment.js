import express from 'express';
import { 
  createPaymentOrderController, 
  selectPaymentProviderController, 
  getPaymentOrderStatusController,
  getUserPaymentOrdersController 
} from '../controllers/paymentController.js';
import { requirePaymentAuth, paymentRateLimit, checkIdempotency, validateClickSignature } from '../middleware/security.js';
import { handleClickCallback } from '../services/clickPayment.js';
import { handleUzcardCallback } from '../services/uzcardPayment.js';

const router = express.Router();

// Create payment order
router.post('/create', requirePaymentAuth, paymentRateLimit, checkIdempotency, createPaymentOrderController);

// Select payment provider
router.post('/select-provider', requirePaymentAuth, checkIdempotency, selectPaymentProviderController);

// Get payment order status
router.get('/status/:order_id', requirePaymentAuth, getPaymentOrderStatusController);

// Get user payment orders
router.get('/orders', requirePaymentAuth, getUserPaymentOrdersController);

// Click callback
router.post('/callback/click', validateClickSignature, async (req, res, next) => {
  try {
    const result = await handleClickCallback(req.body);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

// Uzcard/Humo callback
router.post('/callback/:provider', async (req, res, next) => {
  try {
    const { provider } = req.params;
    const { order_id } = req.body;
    
    const result = await handleUzcardCallback(order_id, req.body);
    res.json({ success: result });
  } catch (error) {
    next(error);
  }
});

export default router;
