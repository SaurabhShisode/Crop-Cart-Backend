import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import { farmerAnalytics } from '../lib/analytics.js';
import { HttpError } from '../lib/httpError.js';
import { onTheWayMail, sendMail } from '../lib/mail.js';
import { itemStatus, moveItems, orderView, STATUSES } from '../lib/orderStatus.js';

const cropFields = ['name', 'price', 'availability', 'image', 'regionPincodes', 'type', 'quantity', 'location', 'stock'];

/** Only these fields can be set by a farmer. */
const readCrop = (body = {}) =>
  Object.fromEntries(cropFields.filter((field) => body[field] !== undefined).map((field) => [field, body[field]]));

const isMine = (req) => (item) => item.farmerId.toString() === req.user._id.toString();

/** What a farmer sees of an order: their own items, never what other farmers sold or the order's full total. */
function farmerOrderView(req, order) {
  const mine = { ...order, items: order.items.filter(isMine(req)) };
  const { total, tax, deliveryFee, ...rest } = orderView(mine);
  return rest;
}

const findMyCrop = async (req) => {
  const crop = await Crop.findById(req.params.id);
  if (!crop) throw new HttpError(404, 'Crop not found');
  if (crop.farmer.toString() !== req.user._id.toString()) throw new HttpError(403, 'This is not your crop');
  return crop;
};

export const addCrop = async (req, res) => {
  const fields = readCrop(req.body);
  if (!Number.isFinite(fields.location?.latitude) || !Number.isFinite(fields.location?.longitude)) {
    throw new HttpError(400, 'Invalid or missing coordinates');
  }
  res.json(await Crop.create({ ...fields, farmer: req.user._id }));
};

export const getMyCrops = async (req, res) => {
  res.json(await Crop.find({ farmer: req.user._id }));
};

export const updateCrop = async (req, res) => {
  const crop = await findMyCrop(req);
  const oldPrice = crop.price;
  crop.set(readCrop(req.body));
  if (crop.price !== oldPrice) {
    crop.priceHistory.push({ price: oldPrice, at: new Date() });
    if (crop.priceHistory.length > 60) crop.priceHistory.splice(0, crop.priceHistory.length - 60);
  }
  res.json(await crop.save());
};

export const deleteCrop = async (req, res) => {
  const crop = await findMyCrop(req);
  await crop.deleteOne();
  res.json({ message: 'Crop deleted successfully' });
};

export const getMyOrders = async (req, res) => {
  const orders = await Order.find({ 'items.farmerId': req.user._id })
    .sort({ createdAt: 1 })
    .populate('userId', 'name email')
    .lean();
  res.json(orders.map((order) => farmerOrderView(req, order)));
};

const moveMyItems = async (req, res, status) => {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown order status');
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (!order.items.some(isMine(req))) throw new HttpError(403, 'Unauthorized to fulfill this order');
  if (order.cancelledAt) throw new HttpError(409, 'The customer cancelled this order');

  const leaving =
    status === 'on_the_way'
      ? order.items.filter((item) => isMine(req)(item) && ['placed', 'packed'].includes(itemStatus(order, item)))
      : [];
  if (moveItems(order, status, req.user._id) === 0) throw new HttpError(400, 'Order already fulfilled');
  await order.save();
  if (leaving.length) sendMail(onTheWayMail(order, leaving));
  res.json(farmerOrderView(req, order.toObject()));
};

export const setOrderStatus = (req, res) => moveMyItems(req, res, req.body?.status);
export const fulfillFarmerOrder = (req, res) => moveMyItems(req, res, 'delivered');

export const getFarmerAnalytics = async (req, res) => {
  const [orders, crops] = await Promise.all([
    Order.find({ 'items.farmerId': req.user._id }).select('items createdAt cancelledAt fulfilled deliveryTime').lean(),
    Crop.find({ farmer: req.user._id }).select('type').lean(),
  ]);
  res.json(farmerAnalytics(orders, req.user._id, new Map(crops.map((crop) => [crop._id.toString(), crop.type]))));
};
