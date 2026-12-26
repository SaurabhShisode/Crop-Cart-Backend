// Runs the server on a throwaway database with sample farms and orders, so the site can be tried
// without touching the real one. Start it with "npm run demo". Everything is gone when it stops.
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import { priceOrder } from '../lib/pricing.js';

// This script never reads .env, so it cannot reach the real database or send real email.
process.env.JWT_SECRET = 'only-for-the-demo';
const PORT = process.env.PORT || 5000;
const DEMO_PASSWORD = 'demo-password';

const systemBinary = process.env.MONGOD_BINARY;
const mongo = await MongoMemoryServer.create({
  binary: systemBinary ? { systemBinary, checkMD5: false } : { version: '7.0.21' },
});
await mongoose.connect(mongo.getUri('cropcart-demo'));

const password = await bcrypt.hash(DEMO_PASSWORD, 10);
const [ravi, meera, , asha, dev] = await User.create([
  { name: 'Ravi Patil', email: 'ravi@demo.example', role: 'farmer', password },
  { name: 'Meera Joshi', email: 'meera@demo.example', role: 'farmer', password },
  { name: 'New Farmer', email: 'newfarmer@demo.example', role: 'farmer', password },
  { name: 'Asha Rao', email: 'asha@demo.example', role: 'user', password },
  { name: 'Dev Kulkarni', email: 'dev@demo.example', role: 'user', password },
]);

const daysAgo = (days) => new Date(Date.now() - days * 86_400_000);
const at = (latitude, longitude) => ({ latitude, longitude });
const list = [
  // name, price, unit, type, farmer, location, extras
  ['Tomato', 30, '1 kg', 'vegetable', ravi, at(21.05, 75.08), { stock: 40, priceHistory: [{ price: 24, at: daysAgo(60) }, { price: 36, at: daysAgo(34) }, { price: 42, at: daysAgo(9) }] }],
  ['Onion', 25, '1 kg', 'vegetable', ravi, at(21.05, 75.08), { stock: 3 }],
  ['Potato', 20, '1 kg', 'vegetable', ravi, at(21.05, 75.08)],
  ['Brinjal (Eggplant)', 40, '500 gm', 'vegetable', ravi, at(21.05, 75.08), { stock: 0 }],
  ['Spinach', 20, '1 bunch', 'vegetable', ravi, at(21.05, 75.08)],
  ['Okra (Bhindi)', 40, '500 gm', 'vegetable', ravi, at(21.05, 75.08)],
  ['Cauliflower', 28, '1 piece (~600 gm)', 'vegetable', meera, at(21.2, 75.3)],
  ['Beetroot', 36, '500 gm', 'vegetable', meera, at(21.2, 75.3)],
  ['Bottle Gourd (Lauki)', 25, '1 piece (~500 gm)', 'vegetable', meera, at(21.2, 75.3)],
  ['Tomato', 34, '1 kg', 'vegetable', meera, at(21.2, 75.3), { availability: 'Limited stock' }],
  ['Milk', 56, '1 litre', 'dairy', meera, at(21.2, 75.3)],
  ['Paneer', 200, '500 gm', 'dairy', meera, at(21.2, 75.3)],
  ['Curd', 38, '500 ml', 'dairy', meera, at(21.2, 75.3)],
  ['Ghee', 320, '1 litre', 'dairy', meera, at(21.2, 75.3)],
  ['Eggs', 6, '1 piece', 'dairy', meera, at(21.2, 75.3)],
  ['Wheat', 32, '1 kg', 'crop', ravi, at(18.52, 73.85)],
  ['Rice', 42, '1 kg', 'crop', ravi, at(18.52, 73.85)],
  ['Lentils', 78, '1 kg', 'crop', ravi, at(18.52, 73.85)],
  ['Corn', 28, '1 kg', 'crop', ravi, at(18.52, 73.85), { availability: 'Pre-order' }],
  ['Turmeric Powder', 80, '250 gm', 'spice', meera, at(21.2, 75.3)],
  ['Red Chili Powder', 85, '250 gm', 'spice', meera, at(21.2, 75.3)],
  ['Cumin Seeds', 75, '250 gm', 'spice', meera, at(21.2, 75.3)],
  ['Dry Red Chilies', 100, '250 gm', 'spice', meera, at(21.2, 75.3)],
  ['Coriander Powder', 65, '250 gm', 'spice', meera, at(21.2, 75.3)],
  ['Cooking Oil', 135, '1 litre', 'grocery', ravi, at(21.05, 75.08)],
  ['Honey', 240, '500 ml', 'grocery', meera, at(21.2, 75.3)],
];
// The pictures the first farmers listed their crops with.
const pictures = {
  'Tomato': 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSFYDyy4PefRnI4GVpSCm5WwCi55kbgiv1zPg&s',
  'Onion': 'https://www.jiomart.com/images/product/original/590000087/onion-per-kg-product-images-o590000087-p590000087-1-202410141701.jpg?im=Resize=(1000,1000)',
  'Potato': 'https://cdn.mos.cms.futurecdn.net/iC7HBvohbJqExqvbKcV3pP.jpg',
  'Brinjal (Eggplant)': 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQE1rM1X0aULTAvz_Q7HYUbCd2fIgl9jMFRhA&s',
  'Spinach': 'https://seed2plant.in/cdn/shop/products/spinachseeds.jpg?v=1603966262&width=1500',
  'Okra (Bhindi)': 'https://www.sailusfood.com/wp-content/uploads/2015/07/bhindi.jpg',
  'Cauliflower': 'https://m.media-amazon.com/images/I/91EdPVzD99L.jpg',
  'Beetroot': 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRV4x0H1avf8Cw2p5TIYWg8sf1IUEPJA7yMMHbYf112u4shb4X7toW0VRs24tZPT5LXEQ0&usqp=CAU',
  'Bottle Gourd (Lauki)': 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTnreMrckbN-eY1dAiCtk1g3iSyy8wCr6nFzQ&s',
  'Milk': 'https://5.imimg.com/data5/SB/ET/MY-12973441/pure-dairy-milk.jpg',
  'Paneer': 'https://www.between2kitchens.com/wp-content/uploads/2021/09/Paneer-cubes-on-cutting-board-edited-19-of-1-1.jpg',
  'Curd': 'https://images.jdmagicbox.com/quickquotes/images_main/-24qv1bul.jpg',
  'Ghee': 'https://m.media-amazon.com/images/I/51cAnoCvWkL._AC_UF1000,1000_QL80_.jpg',
  'Eggs': 'https://kidseatincolor.com/wp-content/uploads/2022/02/eggs-e1648216369366.jpeg',
  'Wheat': 'https://www.forestwholefoods.co.uk/wp-content/uploads/2017/04/Organic-Wheat-1500px.jpg',
  'Rice': 'https://laotiantimes.com/wp-content/uploads/2023/07/Vientiane-Authorities-Sell-Stockpiled-Rice-to-Ease-Shortage-and-Stabilize-Prices-696x364.jpg',
  'Lentils': 'https://arrowheadmills.com/wp-content/uploads/2022/10/red-lentils-1-1024x684.jpg',
  'Corn': 'https://p.globalsources.com/IMAGES/PDT/B5793699086/Yellow-Corn-For-Animal-Feed.jpg',
  'Turmeric Powder': 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSO4XcHyjcaGPdOSB5ApWcAVnU63_fT_d5juA&s',
  'Red Chili Powder': 'https://spicerackindia.com/wp-content/uploads/2020/11/Byadagi-Chilli-Powder-FloraFoods.jpg',
  'Cumin Seeds': 'https://brownliving.in/cdn/shop/files/sustainable-cumin-seeds-200g-pure-organic-jeera-by-satopradhan-at-brownliving-368924.jpg?v=1748665412',
  'Dry Red Chilies': 'https://sudhantira.com/cdn/shop/products/dry-chilli-250966.jpg?v=1681971386',
  'Coriander Powder': 'https://cdn.dotpe.in/longtail/item_thumbnails/7670652/YaMU79Hc-800-800.webp',
  'Cooking Oil': 'https://rukminim2.flixcart.com/image/850/1000/l2hwwi80/edible-oil/k/y/s/1-canola-1-litre-cooking-oil-plastic-bottle-1-canola-oil-jivo-original-imagdtnnkccguhzz.jpeg?q=90&crop=false',
  'Honey': 'https://images.immediate.co.uk/production/volatile/sites/30/2024/03/Honey440-bb52330.jpg?quality=90&resize=440,400',
};
const crops = await Crop.create(
  list.map(([name, price, quantity, type, farmer, location, extras]) => ({
    name, price, quantity, type, location, image: pictures[name], availability: 'Available now', farmer: farmer._id, regionPincodes: ['425401', '411001'], ...extras,
  }))
);
const find = (name, farmer) => crops.find((crop) => crop.name === name && (!farmer || crop.farmer.equals(farmer._id)));

async function order(who, created, lines, over = {}) {
  const items = lines.map(([crop, quantityInCart, status]) => ({
    cropId: crop.id, name: crop.name, price: crop.price, quantity: crop.quantity, quantityInCart, farmerId: crop.farmer, status,
  }));
  const { total, tax, deliveryFee } = priceOrder(items);
  const done = items.every((item) => item.status === 'delivered');
  const saved = await Order.create({
    userId: who._id, name: who.name, email: who.email, phone: '9000000000', address: '12 Market Road, Faizpur 425401',
    items, total, tax, deliveryFee, deliveryTime: 40, fulfilled: done, fulfilledAt: done ? created : null, ...over,
  });
  await Order.collection.updateOne({ _id: saved._id }, { $set: { createdAt: created } });
}
const tomato = find('Tomato', ravi);
await order(asha, daysAgo(0.02), [[tomato, 2, 'placed'], [find('Spinach'), 1, 'placed'], [find('Milk'), 2, 'packed']], { note: 'Please ring the bell twice' });
await order(asha, daysAgo(1), [[find('Okra (Bhindi)'), 2, 'on_the_way'], [find('Potato'), 3, 'on_the_way']]);
await order(asha, daysAgo(6), [[tomato, 3, 'delivered'], [find('Onion'), 2, 'delivered'], [find('Ghee'), 1, 'delivered']]);
await order(asha, daysAgo(12), [[find('Rice'), 5, 'placed']], { cancelledAt: daysAgo(12) });
await order(dev, daysAgo(0.1), [[tomato, 4, 'placed'], [find('Okra (Bhindi)'), 1, 'placed']]);
for (let index = 0; index < 30; index += 1) {
  const pick = ['Tomato', 'Potato', 'Wheat', 'Okra (Bhindi)', 'Cooking Oil', 'Spinach'][index % 6];
  await order(dev, daysAgo(2 + index * index * 0.35), [[find(pick), 1 + (index % 4), 'delivered']]);
}
await Review.create([
  { crop: tomato._id, farmer: ravi._id, user: dev._id, rating: 5, text: 'Firm, red, and still smelled of the plant.' },
  { crop: find('Okra (Bhindi)')._id, farmer: ravi._id, user: dev._id, rating: 4, text: '' },
]);

const server = createApp().listen(PORT, () => {
  console.log(`Demo server on http://localhost:${PORT}`);
  console.log(`Log in as asha@demo.example (shopper) or ravi@demo.example (farmer). The password is in scripts/demo.js.`);
});
const stop = async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
