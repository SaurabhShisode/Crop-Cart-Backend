// Fills the database in MONGO_URI with made-up farmers, customers, crops, orders and ratings.
//   npm run sample            add them
//   npm run sample -- remove  take them all out again
// Every made-up person has an address at SAMPLE_DOMAIN, which can never receive mail. They only buy from
// each other, so the orders, earnings and ratings of real people stay as they are.
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { priceOrder } from '../lib/pricing.js';
import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import Review from '../models/Review.js';
import User from '../models/User.js';

export const SAMPLE_DOMAIN = 'sample.cropcart.example';
const SAMPLE_EMAIL = new RegExp(`@${SAMPLE_DOMAIN.replaceAll('.', '\\.')}$`);
const DAY = 86_400_000;

// Joined this many days ago. Crops: name, type, price, unit, then stock, earlier prices as [price, days ago it ended], availability.
const FARMERS = [
  { name: 'Sunita Pawar', joined: 410, place: [21.04, 75.06], pincodes: ['425401', '425001', '424001'], crops: [
    ['Onion', 'vegetable', 24, '1 kg', { was: [[38, 70], [30, 22]] }], ['Tomato', 'vegetable', 28, '1 kg', { stock: 60, was: [[44, 96], [36, 41], [34, 12]] }],
    ['Green Chilli', 'vegetable', 18, '250 gm', {}], ['Garlic', 'vegetable', 48, '250 gm', { was: [[62, 55]] }], ['Spinach', 'vegetable', 18, '1 bunch', { stock: 4 }], ['Banana', 'fruit', 45, '1 dozen', {}]] },
  { name: 'Ganesh Shinde', joined: 380, place: [20.0, 73.79], pincodes: ['422001', '422003', '400001', '400014'], crops: [
    ['Onion', 'vegetable', 26, '1 kg', { stock: 120 }], ['Tomato', 'vegetable', 32, '1 kg', { was: [[29, 48]] }], ['Cabbage', 'vegetable', 24, '1 piece (~600 gm)', {}],
    ['Cauliflower', 'vegetable', 30, '1 piece (~600 gm)', { was: [[42, 60], [35, 18]] }], ['Capsicum', 'vegetable', 38, '500 gm', { availability: 'Limited stock' }], ['Cucumber', 'vegetable', 25, '500 gm', { stock: 0 }]] },
  { name: 'Kavita Deshmukh', joined: 330, place: [19.2, 73.88], pincodes: ['411001', '411004', '410502'], crops: [
    ['Potato', 'vegetable', 22, '1 kg', { was: [[28, 33]] }], ['Okra (Bhindi)', 'vegetable', 42, '500 gm', { was: [[36, 27]] }], ['Beetroot', 'vegetable', 34, '500 gm', {}],
    ['Carrot', 'vegetable', 40, '1 kg', { was: [[55, 38]] }], ['Coriander', 'vegetable', 12, '1 bunch', {}], ['Methi', 'vegetable', 20, '1 bunch', { stock: 15 }]] },
  { name: 'Imran Shaikh', joined: 300, place: [18.15, 74.58], pincodes: ['413102', '411001', '411004'], crops: [
    ['Milk', 'dairy', 58, '1 litre', { was: [[54, 120]] }], ['Paneer', 'dairy', 190, '500 gm', { stock: 12 }], ['Curd', 'dairy', 40, '500 ml', {}], ['Ghee', 'dairy', 610, '1 litre', {}], ['Eggs', 'dairy', 78, '1 dozen', { was: [[84, 25]] }]] },
  { name: 'Lata Bhosale', joined: 260, place: [18.4, 76.56], pincodes: ['413512', '411001', '431001'], crops: [
    ['Lentils', 'crop', 118, '1 kg', { was: [[132, 45]] }], ['Soybean', 'crop', 54, '1 kg', {}], ['Jowar', 'crop', 36, '1 kg', {}], ['Green Gram', 'crop', 105, '1 kg', {}], ['Chickpeas', 'crop', 92, '1 kg', { availability: 'Pre-order' }]] },
  { name: 'Harpreet Gill', joined: 220, place: [30.9, 75.85], pincodes: ['141001', '141008', '110001'], crops: [
    ['Wheat', 'crop', 31, '1 kg', {}], ['Flour', 'grocery', 42, '1 kg', {}], ['Rice', 'crop', 74, '1 kg', { was: [[82, 30]] }], ['Mustard Seeds', 'spice', 38, '250 gm', {}], ['Milk', 'dairy', 62, '1 litre', { stock: 25 }]] },
  { name: 'Anil Wagh', joined: 170, place: [16.85, 74.57], pincodes: ['416416', '416001', '411001'], crops: [
    ['Turmeric Powder', 'spice', 72, '250 gm', { was: [[80, 50]] }], ['Dry Red Chilies', 'spice', 95, '250 gm', {}], ['Peanuts', 'crop', 128, '1 kg', {}], ['Sugar', 'grocery', 46, '1 kg', {}], ['Honey', 'grocery', 260, '500 ml', { stock: 8 }]] },
  { name: 'Fatima Khan', joined: 110, place: [21.15, 79.09], pincodes: ['440001', '440010', '440025'], crops: [
    ['Lemon', 'fruit', 30, '6 pieces', {}], ['Brinjal (Eggplant)', 'vegetable', 36, '500 gm', { was: [[45, 20]] }], ['Bottle Gourd (Lauki)', 'vegetable', 22, '1 piece (~500 gm)', {}], ['Spinach', 'vegetable', 22, '1 bunch', {}], ['Ginger', 'vegetable', 35, '250 gm', {}]] },
];
const CUSTOMERS = [
  ['Aarti Kulkarni', '14 Shivaji Nagar, Amalner', '425401'], ['Rohan Chaudhari', '7 Station Road, Jalgaon', '425001'], ['Neha Gaikwad', '22 College Road, Nashik', '422001'],
  ['Farhan Ansari', '5 Panchavati, Nashik', '422003'], ['Priya Nair', '31 Dadar East, Mumbai', '400014'], ['Siddharth Jain', '18 FC Road, Pune', '411004'],
  ['Tanvi More', '9 Camp, Pune', '411001'], ['Vikram Iyer', '40 MG Road, Pune', '411001'], ['Shreya Kadam', '3 Bhigwan Road, Baramati', '413102'],
  ['Omkar Jagtap', '12 Main Road, Latur', '413512'], ['Simran Kaur', '27 Model Town, Ludhiana', '141001'], ['Arjun Mehta', '66 Karol Bagh, New Delhi', '110001'],
  ['Pooja Patil', '8 Vishrambag, Sangli', '416416'], ['Zoya Sheikh', '15 Dharampeth, Nagpur', '440010'], ['Nikhil Raut', '2 Sitabuldi, Nagpur', '440001'],
];
const NOTES = ['Please call before you come', 'Leave it with the guard', 'Ring the bell twice', 'After 6 pm if possible', 'Smaller ones please'];
const SAID = {
  good: ['Very fresh, came the same day.', 'Good quality for the price.', 'Clean and well packed.', 'Better than the market near me.', 'Ordering again next week.', 'Exactly as in the picture.', 'Full weight, no waste.', ''],
  fair: ['Good, but it came a little late.', 'Fine. A couple of pieces were bruised.', 'Okay for the price.', ''],
  poor: ['Not as fresh as last time.', 'Packing was torn when it reached me.'],
};

/** The same "random" numbers every time, so that two runs give the same shop. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Photos of the same crops that are already in the shop, leaving out links that no longer show a picture. */
async function knownPictures() {
  const crops = await Crop.find({ image: /^https:/ }).select('name image').lean();
  const names = new Set(FARMERS.flatMap((farmer) => farmer.crops.map(([name]) => name)));
  const found = await Promise.all(
    crops.filter((crop) => names.has(crop.name)).map(async ({ name, image }) => {
      const response = await fetch(image, { signal: AbortSignal.timeout(8000) }).catch(() => null);
      const works = response?.ok && response.headers.get('content-type')?.startsWith('image/');
      await response?.body?.cancel().catch(() => {});
      return works ? [name, image] : null;
    })
  );
  return new Map(found.filter(Boolean));
}

export async function removeSample() {
  const people = await User.find({ email: SAMPLE_EMAIL }).distinct('_id');
  const crops = await Crop.find({ farmer: { $in: people } }).distinct('_id');
  const [reviews, orders, listings, users] = [
    await Review.deleteMany({ $or: [{ user: { $in: people } }, { crop: { $in: crops } }] }),
    await Order.deleteMany({ userId: { $in: people } }),
    await Crop.deleteMany({ farmer: { $in: people } }),
    await User.deleteMany({ _id: { $in: people } }),
  ];
  return { people: users.deletedCount, crops: listings.deletedCount, orders: orders.deletedCount, ratings: reviews.deletedCount };
}

export async function addSample({ password, now = Date.now(), pictures } = {}) {
  if (await User.exists({ email: SAMPLE_EMAIL })) throw new Error('The sample data is already there. Remove it first to add it again.');
  const photos = pictures ?? (await knownPictures());
  const random = dice(2026);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const ago = (days) => new Date(now - days * DAY);
  const email = (name) => `${name.toLowerCase().replace(/\s+/g, '.')}@${SAMPLE_DOMAIN}`;
  // Without a password from the person running this, nobody can log in as these people.
  const hash = await bcrypt.hash(password || crypto.randomBytes(24).toString('base64url'), 10);
  const keep = { timestamps: false };

  try {
    const farmers = await User.insertMany(FARMERS.map(({ name, joined }) => ({ name, email: email(name), role: 'farmer', password: hash, createdAt: ago(joined), updatedAt: ago(joined) })), keep);
    const customers = await User.insertMany(CUSTOMERS.map(([name], index) => ({ name, email: email(name), role: 'user', password: hash, createdAt: ago(400 - index * 22), updatedAt: ago(400 - index * 22) })), keep);

    const crops = await Crop.insertMany(
      FARMERS.flatMap((farmer, index) =>
        farmer.crops.map(([name, type, price, quantity, { stock = null, was = [], availability = 'Available now' }]) => ({
          name, type, price, quantity, stock, availability,
          image: photos.get(name),
          priceHistory: was.map(([old, days]) => ({ price: old, at: ago(days) })),
          regionPincodes: farmer.pincodes,
          location: { latitude: farmer.place[0], longitude: farmer.place[1] },
          farmer: farmers[index]._id,
          createdAt: ago(farmer.joined - 1),
          updatedAt: ago(was.length ? was.at(-1)[1] : farmer.joined - 1),
        }))
      ),
      keep
    );
    const priceOn = (crop, when) => crop.priceHistory.find((old) => old.at > when)?.price ?? crop.price;

    // More orders the closer to today, and the newest ones still on their way.
    const OPEN = ['placed', 'placed', 'placed', 'packed', 'on_the_way', 'placed', 'packed', 'placed', 'on_the_way', 'packed'];
    const orders = [];
    for (let index = 0; index < 190; index += 1) {
      const days = index < OPEN.length ? 0.03 + index * 0.09 : 1.5 + 300 * ((index - OPEN.length) / 180) ** 1.7 + random();
      const created = ago(days);
      const who = index % CUSTOMERS.length;
      const near = crops.filter((crop) => crop.regionPincodes.includes(CUSTOMERS[who][2]) && crop.createdAt < created && crop.stock !== 0);
      if (near.length === 0 || customers[who].createdAt > created) continue;
      const basket = new Set(Array.from({ length: 1 + Math.floor(random() * 4) }, () => pick(near)));
      const cancelled = index > OPEN.length && index % 23 === 0;
      const status = cancelled ? 'placed' : OPEN[index] ?? 'delivered';
      const items = [...basket].map((crop) => ({
        cropId: crop.id, name: crop.name, price: priceOn(crop, created), quantity: crop.quantity, quantityInCart: 1 + Math.floor(random() * 3), farmerId: crop.farmer, status,
      }));
      const { total, tax, deliveryFee } = priceOrder(items);
      const finished = new Date(created.getTime() + (3 + random() * 20) * 3_600_000);
      const [name, street, pincode] = CUSTOMERS[who];
      orders.push({
        userId: customers[who]._id, name, email: customers[who].email,
        // No Indian number starts with 0, so nobody gets called.
        phone: `00000 0${1000 + who}`,
        address: `${street} ${pincode}`,
        note: random() < 0.15 ? pick(NOTES) : '',
        items, total, tax, deliveryFee, deliveryTime: 40,
        fulfilled: status === 'delivered',
        fulfilledAt: status === 'delivered' ? finished : null,
        cancelledAt: cancelled ? new Date(created.getTime() + 1_200_000) : null,
        createdAt: created,
        updatedAt: status === 'delivered' ? finished : created,
      });
    }
    await Order.insertMany(orders, keep);

    const ratings = new Map();
    for (const order of orders.filter((one) => one.fulfilled)) {
      for (const item of order.items) {
        const key = `${item.cropId} ${order.userId}`;
        if (ratings.has(key) || random() > 0.45) continue;
        const roll = random();
        const [rating, mood] = roll < 0.52 ? [5, 'good'] : roll < 0.86 ? [4, 'good'] : roll < 0.96 ? [3, 'fair'] : [2, 'poor'];
        const written = new Date(Math.min(now, order.fulfilledAt.getTime() + random() * 3 * DAY));
        ratings.set(key, { crop: item.cropId, farmer: item.farmerId, user: order.userId, rating, text: pick(SAID[mood]), createdAt: written, updatedAt: written });
      }
    }
    await Review.insertMany([...ratings.values()], keep);
    return { people: farmers.length + customers.length, crops: crops.length, orders: orders.length, ratings: ratings.size };
  } catch (error) {
    await removeSample();
    throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await import('dotenv/config');
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI first');
  // Only data is written: collections and indexes are left to the server.
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
  const count = async () => ({ people: await User.countDocuments(), crops: await Crop.countDocuments(), orders: await Order.countDocuments(), ratings: await Review.countDocuments() });
  try {
    console.log('before ', await count());
    console.log(process.argv[2] === 'remove' ? 'removed' : 'added  ', process.argv[2] === 'remove' ? await removeSample() : await addSample({ password: process.env.SAMPLE_PASSWORD }));
    console.log('after  ', await count());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
