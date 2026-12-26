import express from 'express';
import { getCrop, listCrops, myReviews, reviewCrop } from '../controllers/cropController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', listCrops);
router.get('/reviews/mine', protect, myReviews);
router.get('/:id', getCrop);
router.post('/:id/reviews', protect, reviewCrop);

export default router;
