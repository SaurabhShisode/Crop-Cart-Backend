import Review from '../models/Review.js';
import User from '../models/User.js';

/** Average rating per crop, or per farmer with field "farmer". */
export async function ratingsBy(field, ids) {
  const rows = await Review.aggregate([
    { $match: { [field]: { $in: ids } } },
    { $group: { _id: `$${field}`, average: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), { average: Math.round(row.average * 10) / 10, count: row.count }]));
}

/** What the shop shows for each crop: the crop, who grows it, its rating and the price before this one. */
export async function cropCards(crops) {
  const [farmers, ratings] = await Promise.all([
    User.find({ _id: { $in: [...new Set(crops.map((crop) => crop.farmer.toString()))] } }).select('name').lean(),
    ratingsBy('crop', crops.map((crop) => crop._id)),
  ]);
  const names = new Map(farmers.map((farmer) => [farmer._id.toString(), farmer.name]));
  return crops.map(({ priceHistory = [], ...crop }) => {
    const last = priceHistory.at(-1);
    return {
      ...crop,
      farmerName: names.get(crop.farmer.toString()) || null,
      rating: ratings.get(crop._id.toString()) || null,
      previousPrice: last ? { price: last.price, at: last.at } : null,
    };
  });
}

/** Only the first name is public. */
export const firstName = (name) => (name || '').trim().split(/\s+/)[0] || 'A customer';
