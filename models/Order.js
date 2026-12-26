import mongoose from 'mongoose';
import { STATUSES } from '../lib/orderStatus.js';

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },

    items: [
      {
        cropId: String,
        name: String,
        price: Number,
        quantity: String,
        quantityInCart: Number,
        farmerId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        // Missing on orders from before tracking existed; read it through lib/orderStatus.js.
        status: { type: String, enum: STATUSES },
        // Whether this order took units out of the crop's stock, so cancelling knows to put them back.
        stockTaken: { type: Boolean, default: false },
      },
    ],

    note: { type: String, default: '', trim: true, maxlength: 300 },

    total: { type: Number, required: true },
    tax: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 0 },
    deliveryTime: { type: Number, required: true },

  
    fulfilled: { type: Boolean, default: false },
    fulfilledAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ 'items.farmerId': 1, createdAt: -1 });

const Order = mongoose.model('Order', orderSchema);
export default Order;
