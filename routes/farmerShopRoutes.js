import express from 'express';
import { getFarmerShop } from '../controllers/cropController.js';

const router = express.Router();

router.get('/:id', getFarmerShop);

export default router;
