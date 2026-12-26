import mongoose from 'mongoose';
import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import { HttpError } from '../lib/httpError.js';
import { orderPlacedMail, sendMail } from '../lib/mail.js';
import { itemStatus, moveItems, orderStatus, orderView } from '../lib/orderStatus.js';
import { priceOrder } from '../lib/pricing.js';

const MAX_LINES = 60;
const MAX_UNITS = 99;

const requiredText = (value, label, max) => {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `Enter your ${label}`);
  if (value.trim().length > max) throw new HttpError(400, `Your ${label} is too long`);
  return value.trim();
};

function readLines(items) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Your cart is empty');
  if (items.length > MAX_LINES) throw new HttpError(400, `An order can hold up to ${MAX_LINES} different crops`);
  const lines = new Map();
  for (const item of items) {
    const units = Number(item?.quantityInCart);
    if (!mongoose.isValidObjectId(item?.cropId) || !Number.isInteger(units) || units < 1) {
      throw new HttpError(400, 'Something in your cart could not be read');
    }
    const id = String(item.cropId);
    const total = (lines.get(id) || 0) + units;
    if (total > MAX_UNITS) throw new HttpError(400, `You can order up to ${MAX_UNITS} of one crop`);
    lines.set(id, total);
  }
  return lines;
}

const putBack = (taken) =>
  Promise.all(taken.map(([id, units]) => Crop.updateOne({ _id: id, stock: { $ne: null } }, { $inc: { stock: units } })));

/** Takes the units out of stock, or nothing at all if one crop has too few left. */
async function takeStock(crops, lines) {
  const taken = [];
  for (const crop of crops) {
    if (crop.stock == null) continue;
    const id = crop._id.toString();
    const units = lines.get(id);
    const { modifiedCount } = await Crop.updateOne({ _id: id, stock: { $gte: units } }, { $inc: { stock: -units } });
    if (modifiedCount === 0) {
      await putBack(taken);
      const left = (await Crop.findById(id).select('stock').lean())?.stock ?? 0;
      throw new HttpError(409, left > 0 ? `Only ${left} of ${crop.name} left` : `${crop.name} has just sold out`, {
        code: 'stock',
        cropId: id,
        left,
      });
    }
    taken.push([id, units]);
  }
  return taken;
}

/**
 * Prices, names and farmers come from the database. The browser only says which crops and how many, plus the
 * total it showed, so nobody is charged a price they have not seen.
 */
export const placeOrder = async (req, res) => {
  const body = req.body ?? {};
  const contact = {
    name: requiredText(body.name, 'name', 100),
    email: requiredText(body.email, 'email', 200),
    phone: requiredText(body.phone, 'phone number', 20),
    address: requiredText(body.address, 'address', 500),
  };
  if (!/^\S+@\S+\.\S+$/.test(contact.email)) throw new HttpError(400, 'Enter a valid email');
  const lines = readLines(body.items);

  const crops = await Crop.find({ _id: { $in: [...lines.keys()] } }).lean();
  if (crops.length !== lines.size) {
    const found = new Set(crops.map((crop) => crop._id.toString()));
    throw new HttpError(409, 'Something in your cart is no longer sold', {
      code: 'gone',
      cropIds: [...lines.keys()].filter((id) => !found.has(id)),
    });
  }

  const items = crops.map((crop) => ({
    cropId: crop._id.toString(),
    name: crop.name,
    price: crop.price,
    quantity: crop.quantity,
    quantityInCart: lines.get(crop._id.toString()),
    farmerId: crop.farmer,
    status: 'placed',
    stockTaken: crop.stock != null,
  }));
  const price = priceOrder(items);
  if (typeof body.total === 'number' && Math.abs(body.total - price.total) >= 0.01) {
    throw new HttpError(409, 'A price changed while you were shopping. Please check your cart again.', { code: 'price' });
  }

  const taken = await takeStock(crops, lines);
  let order;
  try {
    const minutes = Number(body.deliveryTime);
    order = await Order.create({
      ...contact,
      userId: req.user._id,
      items,
      total: price.total,
      tax: price.tax,
      deliveryFee: price.deliveryFee,
      deliveryTime: Number.isFinite(minutes) ? Math.min(Math.max(Math.round(minutes), 1), 7 * 24 * 60) : 30,
      note: typeof body.note === 'string' ? body.note.slice(0, 300) : '',
    });
  } catch (error) {
    await putBack(taken);
    throw error;
  }

  sendMail(orderPlacedMail(order));
  res.status(201).json({ message: 'Order placed successfully', order: orderView(order) });
};

export const listMyOrders = async (req, res) => {
  if (req.user.id !== req.params.userId) throw new HttpError(403, 'Unauthorized access');
  const orders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json(orders.map((order) => orderView(order)));
};

const findOwnOrder = async (req) => {
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (order.userId.toString() !== req.user.id) throw new HttpError(403, 'This is not your order');
  return order;
};

export const cancelOrder = async (req, res) => {
  const order = await findOwnOrder(req);
  if (order.cancelledAt) throw new HttpError(400, 'This order is already cancelled');
  if (order.items.some((item) => itemStatus(order, item) !== 'placed')) {
    throw new HttpError(409, 'A farmer has already packed this order, so it can no longer be cancelled');
  }
  // Checked again in the update itself, in case a farmer packs it at the same moment.
  const { modifiedCount } = await Order.updateOne(
    { _id: order._id, cancelledAt: null, 'items.status': { $nin: ['packed', 'on_the_way', 'delivered'] } },
    { cancelledAt: new Date() }
  );
  if (modifiedCount === 0) throw new HttpError(409, 'This order has just changed. Please refresh the page.');
  await putBack(order.items.filter((item) => item.stockTaken).map((item) => [item.cropId, item.quantityInCart]));
  res.json({ message: 'Order cancelled', order: orderView(await Order.findById(order._id)) });
};

/** The customer says it arrived. */
export const confirmReceived = async (req, res) => {
  const order = await findOwnOrder(req);
  const status = orderStatus(order);
  if (status === 'cancelled') throw new HttpError(400, 'This order was cancelled');
  if (order.fulfilled) throw new HttpError(400, 'Order already fulfilled');
  moveItems(order, 'delivered');
  await order.save();
  res.json(orderView(order));
};
