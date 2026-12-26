import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import Order from '../models/Order.js';
import { contact, cropFields, startTestApp } from './helpers.js';

let app;
let asha;
let ravi;
let meera;

before(async () => {
  app = await startTestApp();
  [asha, ravi, meera] = await Promise.all([
    app.signUp('Asha Rao'),
    app.signUp('Ravi Patil', 'farmer'),
    app.signUp('Meera Joshi', 'farmer'),
  ]);
});
after(() => app.stop());

const addCrop = async (farmer, over) =>
  (await app.call('POST', '/api/farmer/crops', { token: farmer.token, body: cropFields(over) })).body;
const placeOrder = (items, over = {}, who = asha) =>
  app.call('POST', '/api/orders', { token: who.token, body: { ...contact, items, ...over } });
const line = (crop, quantityInCart = 1, over = {}) => ({ cropId: crop._id, quantityInCart, ...over });

test('a customer who signs up with email can log in', async () => {
  const signUp = await app.call('POST', '/api/auth/register', {
    body: { name: 'New Person', email: 'New.Person@test.example', password: 'throwaway-pass' },
  });
  assert.equal(signUp.status, 201);
  assert.ok(signUp.body.token);
  const login = await app.call('POST', '/api/auth/login', {
    body: { email: 'New.Person@test.example', password: 'throwaway-pass' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, 'user');
  assert.equal(login.body.user.password, undefined);
});

test('sign-up turns down a repeated email, a short password and an unknown role', async () => {
  const body = { name: 'X', email: 'asha.rao@test.example', password: 'throwaway-pass' };
  assert.equal((await app.call('POST', '/api/auth/register', { body })).status, 400);
  assert.equal((await app.call('POST', '/api/auth/register', { body: { ...body, email: 'a@b.co', password: 'short' } })).status, 400);
  assert.equal((await app.call('POST', '/api/auth/register', { body: { ...body, email: 'a@b.co', role: 'admin' } })).status, 400);
});

test('login does not accept a query object as the email', async () => {
  const { status } = await app.call('POST', '/api/auth/login', { body: { email: { $gt: '' }, password: 'throwaway-pass' } });
  assert.equal(status, 400);
});

test('an order needs a signed-in customer', async () => {
  const crop = await addCrop(ravi);
  const { status } = await app.call('POST', '/api/orders', { body: { ...contact, items: [line(crop)] } });
  assert.equal(status, 401);
});

test('prices come from the database, not from the browser', async () => {
  const crop = await addCrop(ravi, { price: 100 });
  const { status, body } = await placeOrder([line(crop, 2, { price: 1, farmerId: meera.id })], { userId: ravi.id });
  assert.equal(status, 201);
  assert.equal(body.order.items[0].price, 100);
  assert.equal(body.order.items[0].farmerId, ravi.id);
  assert.equal(body.order.userId, asha.id);
  assert.equal(body.order.tax, 36);
  assert.equal(body.order.deliveryFee, 50);
  assert.equal(body.order.total, 286);
});

test('delivery is free above 299', async () => {
  const crop = await addCrop(ravi, { price: 299 });
  assert.equal((await placeOrder([line(crop)])).body.order.deliveryFee, 50);
  const dearer = await addCrop(ravi, { price: 299.5 });
  assert.equal((await placeOrder([line(dearer)])).body.order.deliveryFee, 0);
});

test('an order is stopped when the total shown is out of date', async () => {
  const crop = await addCrop(ravi, { price: 50 });
  await app.call('PUT', `/api/farmer/crops/${crop._id}`, { token: ravi.token, body: { price: 60 } });
  const { status, body } = await placeOrder([line(crop)], { total: 109 });
  assert.equal(status, 409);
  assert.equal(body.code, 'price');
});

test('bad carts are turned down', async () => {
  const crop = await addCrop(ravi);
  for (const items of [[], 'x', [line(crop, 0)], [line(crop, -3)], [line(crop, 1.5)], [line(crop, 100)], [{ cropId: 'nope', quantityInCart: 1 }]]) {
    assert.equal((await placeOrder(items)).status, 400, JSON.stringify(items));
  }
  assert.equal((await placeOrder([line(crop)], { address: ' ' })).status, 400);
  const gone = await placeOrder([{ cropId: '64b000000000000000000000', quantityInCart: 1 }]);
  assert.equal(gone.status, 409);
  assert.deepEqual(gone.body.cropIds, ['64b000000000000000000000']);
});

test('stock cannot be oversold, even by orders at the same moment', async () => {
  const crop = await addCrop(ravi, { stock: 5 });
  const results = await Promise.all(Array.from({ length: 4 }, () => placeOrder([line(crop, 2)])));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 201, 409, 409]);
  const left = (await app.call('GET', `/api/crops/${crop._id}`)).body.stock;
  assert.equal(left, 1);
});

test('a failed order puts back what it had already taken', async () => {
  const plenty = await addCrop(ravi, { stock: 10 });
  const few = await addCrop(ravi, { name: 'Onion', stock: 1 });
  const { status, body } = await placeOrder([line(plenty, 3), line(few, 2)]);
  assert.equal(status, 409);
  assert.equal(body.left, 1);
  assert.equal((await app.call('GET', `/api/crops/${plenty._id}`)).body.stock, 10);
  assert.equal((await app.call('GET', `/api/crops/${few._id}`)).body.stock, 1);
});

test('cancelling returns the stock once, and only before packing', async () => {
  const crop = await addCrop(ravi, { stock: 4 });
  const { order } = (await placeOrder([line(crop, 3)])).body;
  const cancel = () => app.call('DELETE', `/api/orders/${order._id}`, { token: asha.token });
  const first = await cancel();
  assert.equal(first.status, 200);
  assert.equal(first.body.order.status, 'cancelled');
  assert.equal((await cancel()).status, 400);
  assert.equal((await app.call('GET', `/api/crops/${crop._id}`)).body.stock, 4);

  const second = (await placeOrder([line(crop, 1)])).body.order;
  await app.call('PUT', `/api/farmer/orders/${second._id}/status`, { token: ravi.token, body: { status: 'packed' } });
  assert.equal((await app.call('DELETE', `/api/orders/${second._id}`, { token: asha.token })).status, 409);
});

test('each farmer moves only their own items, and the order waits for the slowest', async () => {
  const [tomato, milk] = await Promise.all([addCrop(ravi), addCrop(meera, { name: 'Milk', type: 'dairy' })]);
  const { order } = (await placeOrder([line(tomato), line(milk)])).body;
  const move = (farmer, status) =>
    app.call('PUT', `/api/farmer/orders/${order._id}/status`, { token: farmer.token, body: { status } });
  const mine = async () =>
    (await app.call('GET', `/api/orders/user/${asha.id}`, { token: asha.token })).body.find((o) => o._id === order._id);

  const seen = (await move(ravi, 'delivered')).body;
  assert.equal(seen.status, 'delivered');
  assert.equal(seen.items.length, 1, 'other farmers’ items stay hidden');
  assert.equal(seen.total, undefined);
  assert.equal((await mine()).status, 'placed');
  assert.equal((await mine()).fulfilled, false);

  await move(meera, 'on_the_way');
  assert.equal((await mine()).status, 'on_the_way');
  await move(meera, 'delivered');
  const done = await mine();
  assert.equal(done.status, 'delivered');
  assert.ok(done.fulfilledAt);
  assert.equal((await move(meera, 'packed')).status, 400, 'delivered items cannot go back');
  assert.equal((await move(meera, 'lost')).status, 400);
});

test('nobody else can touch an order', async () => {
  const crop = await addCrop(ravi);
  const { order } = (await placeOrder([line(crop)])).body;
  const other = await app.signUp('Someone Else');
  assert.equal((await app.call('PATCH', `/api/orders/${order._id}/fulfill`, { token: other.token })).status, 403);
  assert.equal((await app.call('DELETE', `/api/orders/${order._id}`, { token: other.token })).status, 403);
  assert.equal((await app.call('GET', `/api/orders/user/${asha.id}`, { token: other.token })).status, 403);
  assert.equal(
    (await app.call('PUT', `/api/farmer/orders/${order._id}/status`, { token: meera.token, body: { status: 'packed' } })).status,
    403
  );
  assert.equal((await app.call('PUT', `/api/farmer/crops/${crop._id}`, { token: meera.token, body: { price: 1 } })).status, 403);
  assert.equal((await app.call('POST', '/api/farmer/crops', { token: asha.token, body: cropFields() })).status, 403);
});

test('orders from before tracking still read correctly', async () => {
  const item = { cropId: 'old', name: 'Wheat', price: 32, quantity: '1 kg', quantityInCart: 1, farmerId: ravi.id };
  const base = { userId: asha.id, ...contact, items: [item], total: 87.76, tax: 5.76, deliveryFee: 50, deliveryTime: 30 };
  // Written straight to the collection, exactly as the old server left them.
  const { insertedIds } = await Order.collection.insertMany([
    { ...base, userId: new Order({ userId: asha.id }).userId, createdAt: new Date(Date.now() - 3_600_000), fulfilled: false },
    { ...base, userId: new Order({ userId: asha.id }).userId, createdAt: new Date(), fulfilled: false },
  ]);
  const { body } = await app.call('GET', `/api/orders/user/${asha.id}`, { token: asha.token });
  const statusOf = (id) => body.find((order) => order._id === id.toString()).status;
  assert.equal(statusOf(insertedIds[0]), 'delivered');
  assert.equal(statusOf(insertedIds[1]), 'placed');
});

test('a crop can be reviewed only after it is delivered, and once per person', async () => {
  const crop = await addCrop(ravi, { name: 'Okra (Bhindi)' });
  const review = (body, who = asha) => app.call('POST', `/api/crops/${crop._id}/reviews`, { token: who.token, body });
  assert.equal((await review({ rating: 5 })).status, 403);
  const { order } = (await placeOrder([line(crop)])).body;
  assert.equal((await review({ rating: 5 })).status, 403);
  assert.equal((await app.call('PATCH', `/api/orders/${order._id}/fulfill`, { token: asha.token })).status, 200);
  assert.equal((await review({ rating: 6 })).status, 400);
  assert.equal((await review({ rating: 2, text: 'Too soft' })).status, 200);
  assert.equal((await review({ rating: 4, text: 'Better this time' })).status, 200);

  const page = (await app.call('GET', `/api/crops/${crop._id}`)).body;
  assert.deepEqual(page.rating, { average: 4, count: 1 });
  assert.equal(page.reviews[0].by, 'Asha');
  assert.equal(page.reviews[0].text, 'Better this time');
  assert.equal((await app.call('GET', '/api/crops/reviews/mine', { token: asha.token })).body.length, 1);
});

test('price changes are remembered and farmers cannot write them by hand', async () => {
  const crop = await addCrop(ravi, { price: 40, priceHistory: [{ price: 999, at: new Date() }], farmer: meera.id });
  assert.equal(crop.farmer, ravi.id);
  await app.call('PUT', `/api/farmer/crops/${crop._id}`, { token: ravi.token, body: { price: 32 } });
  await app.call('PUT', `/api/farmer/crops/${crop._id}`, { token: ravi.token, body: { availability: 'Limited stock' } });
  const page = (await app.call('GET', `/api/crops/${crop._id}`)).body;
  assert.deepEqual(page.priceHistory.map((entry) => entry.price), [40]);
  assert.equal(page.previousPrice.price, 40);
  assert.equal((await app.call('PUT', `/api/farmer/crops/${crop._id}`, { token: ravi.token, body: { price: -5 } })).status, 400);
});

test('public pages show the farmer but never their email', async () => {
  const crop = await addCrop(ravi);
  const shop = await app.call('GET', `/api/farmers/${ravi.id}`);
  assert.equal(shop.status, 200);
  assert.equal(shop.body.name, 'Ravi Patil');
  assert.ok(shop.body.crops.some((entry) => entry._id === crop._id));
  const everything = JSON.stringify([shop.body, (await app.call('GET', '/api/crops')).body, (await app.call('GET', `/api/crops/${crop._id}`)).body]);
  assert.ok(!everything.includes('@test.example'));
  assert.equal((await app.call('GET', `/api/farmers/${asha.id}`)).status, 404);
  assert.equal((await app.call('GET', '/api/crops/not-an-id')).status, 404);
});

test('the recipe helper fails politely without its key', async () => {
  assert.equal((await app.call('POST', '/api/recipes/ingredients-from-meal', { body: { mealName: 'ab' } })).status, 400);
  const { status, body } = await app.call('POST', '/api/recipes/ingredients-from-meal', { body: { mealName: 'palak paneer' } });
  assert.equal(status, 503);
  assert.ok(!JSON.stringify(body).toLowerCase().includes('key'));
});
