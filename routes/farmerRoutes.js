import express from 'express';
import {
  addCrop,
  deleteCrop,
  fulfillFarmerOrder,
  getFarmerAnalytics,
  getMyCrops,
  getMyOrders,
  setOrderStatus,
  updateCrop,
} from '../controllers/farmerController.js';
import { protect, requireFarmer } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, requireFarmer);

router.post('/crops', addCrop);
router.get('/crops', getMyCrops);
router.put('/crops/:id', updateCrop);
router.delete('/crops/:id', deleteCrop);

router.get('/orders', getMyOrders);
router.put('/orders/:id/status', setOrderStatus);
router.put('/orders/:id/fulfill', fulfillFarmerOrder);

router.get('/analytics', getFarmerAnalytics);

export default router;
