import express from 'express';
import {
  addCrop,
  getMyCrops,
  getMyOrders, 
  deleteCrop,
  getFarmerAnalytics,
  updateCrop,
  fulfillFarmerOrder
} from '../controllers/farmerController.js';
import { protect, requireFarmer } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, requireFarmer);

router.post('/crops', addCrop);
router.get('/crops', getMyCrops);
router.put('/crops/:id', updateCrop);

router.delete('/crops/:id', protect, requireFarmer, deleteCrop);

router.get('/orders', getMyOrders);
router.get('/analytics', protect, getFarmerAnalytics);
router.put('/orders/:id/fulfill', fulfillFarmerOrder);
export default router;
