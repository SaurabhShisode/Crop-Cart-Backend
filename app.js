import express from 'express';
import cors from 'cors';

import authRoutes from './routes/userRoutes.js';
import cropRoutes from './routes/cropRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import farmerRoutes from './routes/farmerRoutes.js';
import farmerShopRoutes from './routes/farmerShopRoutes.js';
import recipeRoutes from './routes/recipeRoute.js';
import { HttpError } from './lib/httpError.js';

const allowedOrigin = (origin) =>
  !origin || origin.startsWith('http://localhost:') || origin === 'https://crop-cart-rose.vercel.app';

export function createApp() {
  const app = express();

  app.use(cors({
    origin: (origin, callback) => {
      if (allowedOrigin(origin)) callback(null, true);
      else callback(new HttpError(403, 'Not allowed by CORS'));
    },
    credentials: true,
  }));
  app.use(express.json({ limit: '200kb' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/crops', cropRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/farmer', farmerRoutes);
  app.use('/api/farmers', farmerShopRoutes);
  app.use('/api/recipes', recipeRoutes);

  app.get('/', (req, res) => {
    res.send('🌾 CropCart Backend API is running');
  });

  app.use((req, res) => {
    res.status(404).json({ message: 'Not found' });
  });

  // Express 5 sends errors from async handlers here, so the routes do not need their own try/catch.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ message: err.message, ...err.details });
    }
    if (err.name === 'CastError') return res.status(404).json({ message: 'Not found' });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(err.errors)[0]?.message || 'Invalid details' });
    }
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      return res.status(400).json({ message: 'The request could not be read' });
    }
    console.error(err);
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  });

  return app;
}
