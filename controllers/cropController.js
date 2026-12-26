import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import { cropCards, firstName, ratingsBy } from '../lib/cropViews.js';
import { itemStatus } from '../lib/orderStatus.js';
import { HttpError } from '../lib/httpError.js';

export const listCrops = async (req, res) => {
  res.json(await cropCards(await Crop.find().lean()));
};

export const getCrop = async (req, res) => {
  const crop = await Crop.findById(req.params.id).lean();
  if (!crop) throw new HttpError(404, 'This crop is no longer listed');

  const [[card], farmer, farmerCrops, reviews] = await Promise.all([
    cropCards([crop]),
    User.findById(crop.farmer).select('name createdAt').lean(),
    Crop.countDocuments({ farmer: crop.farmer }),
    Review.find({ crop: crop._id }).sort({ updatedAt: -1 }).limit(20).populate('user', 'name').lean(),
  ]);

  res.json({
    ...card,
    priceHistory: crop.priceHistory || [],
    farmerInfo: farmer && { id: farmer._id, name: farmer.name, since: farmer.createdAt, crops: farmerCrops },
    reviews: reviews.map((review) => ({
      _id: review._id,
      by: firstName(review.user?.name),
      rating: review.rating,
      text: review.text,
      at: review.updatedAt,
    })),
  });
};

/** Public page of one farmer. The email address stays private. */
export const getFarmerShop = async (req, res) => {
  const farmer = await User.findOne({ _id: req.params.id, role: 'farmer' }).select('name createdAt').lean();
  if (!farmer) throw new HttpError(404, 'This farmer is not on CropCart');

  const [crops, ratings] = await Promise.all([
    Crop.find({ farmer: farmer._id }).lean().then(cropCards),
    ratingsBy('farmer', [farmer._id]),
  ]);
  res.json({
    id: farmer._id,
    name: farmer.name,
    since: farmer.createdAt,
    rating: ratings.get(farmer._id.toString()) || null,
    crops,
  });
};

export const myReviews = async (req, res) => {
  res.json(await Review.find({ user: req.user._id }).select('crop rating text').lean());
};

/** One review per person and crop. Sending it again changes it. */
export const reviewCrop = async (req, res) => {
  const { rating, text = '' } = req.body ?? {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'Choose 1 to 5 stars');
  if (typeof text !== 'string' || text.length > 500) throw new HttpError(400, 'Keep the review under 500 characters');

  const crop = await Crop.findById(req.params.id).select('farmer').lean();
  if (!crop) throw new HttpError(404, 'This crop is no longer listed');

  const orders = await Order.find({ userId: req.user._id, 'items.cropId': crop._id.toString(), cancelledAt: null }).lean();
  const received = orders.some((order) =>
    order.items.some((item) => item.cropId === crop._id.toString() && itemStatus(order, item) === 'delivered')
  );
  if (!received) throw new HttpError(403, 'You can review a crop once it has been delivered to you');

  const review = await Review.findOneAndUpdate(
    { crop: crop._id, user: req.user._id },
    { rating, text: text.trim(), farmer: crop.farmer },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  res.json({ crop: review.crop, rating: review.rating, text: review.text });
};
