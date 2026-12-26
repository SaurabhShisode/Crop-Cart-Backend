import express from 'express';
import { cancelOrder, confirmReceived, listMyOrders, placeOrder } from '../controllers/orderController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.post('/', placeOrder);
router.get('/user/:userId', listMyOrders);
router.delete('/:id', cancelOrder);
router.patch('/:id/fulfill', confirmReceived);

export default router;
