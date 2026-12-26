import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { addSample, removeSample, SAMPLE_DOMAIN } from '../scripts/sample.js';
import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import { contact, cropFields, startTestApp } from './helpers.js';

let app;
before(async () => {
  app = await startTestApp();
});
after(() => app.stop());

const everything = async () => JSON.stringify(await Promise.all([User, Crop, Order, Review].map((model) => model.find().sort({ _id: 1 }).lean())));

test('sample data fills the shop, leaves real records alone and comes out again', async () => {
  const [buyer, farmer] = await Promise.all([app.signUp('Real Buyer'), app.signUp('Real Farmer', 'farmer')]);
  const crop = (await app.call('POST', '/api/farmer/crops', { token: farmer.token, body: cropFields({ name: 'Tomato' }) })).body;
  await app.call('POST', '/api/orders', { token: buyer.token, body: { ...contact, items: [{ cropId: crop._id, quantityInCart: 1 }] } });
  const real = await everything();
  const earnings = (await app.call('GET', '/api/farmer/analytics', { token: farmer.token })).body;

  const added = await addSample({ password: 'throwaway-pass', pictures: new Map([['Tomato', 'https://pictures.example/tomato.jpg']]) });
  assert.ok(added.people > 20 && added.crops > 40 && added.orders > 120 && added.ratings > 60, JSON.stringify(added));
  await assert.rejects(addSample({ pictures: new Map() }), /already there/);
  assert.deepEqual((await app.call('GET', '/api/farmer/analytics', { token: farmer.token })).body, earnings);

  const people = new Set((await User.find({ email: new RegExp(`@${SAMPLE_DOMAIN}$`) }).distinct('_id')).map(String));
  const orders = (await Order.find().lean()).filter((order) => people.has(String(order.userId)));
  assert.equal(orders.length, added.orders);
  for (const order of orders) {
    assert.ok(order.createdAt <= new Date() && (!order.fulfilledAt || order.fulfilledAt <= new Date()), 'nothing happens in the future');
    assert.ok(order.items.every((item) => people.has(String(item.farmerId))), 'only sample farmers are bought from');
  }
  assert.ok(new Set(orders.map((order) => order.createdAt.getMonth())).size > 6, 'orders are spread over the year');

  const login = await app.call('POST', '/api/auth/login', { body: { email: `sunita.pawar@${SAMPLE_DOMAIN}`, password: 'throwaway-pass' } });
  const desk = (await app.call('GET', '/api/farmer/analytics', { token: login.body.token })).body;
  assert.ok(desk.lifetimeEarnings > 0 && desk.topCrops.length > 0);
  const shop = (await app.call('GET', '/api/crops')).body;
  assert.equal(shop.length, added.crops + 1);
  assert.ok(shop.some((one) => one.rating) && shop.some((one) => one.previousPrice));

  assert.deepEqual(await removeSample(), added);
  assert.equal(await everything(), real);
  assert.equal(mongoose.connection.readyState, 1);
});
