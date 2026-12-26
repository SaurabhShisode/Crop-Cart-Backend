import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayInIndia, farmerAnalytics } from '../lib/analytics.js';
import { orderPlacedMail } from '../lib/mail.js';
import { priceOrder } from '../lib/pricing.js';
import { readIngredients } from '../controllers/recipeController.js';

const order = (createdAt, items, over = {}) => ({ createdAt: new Date(createdAt), deliveryTime: 30, items, ...over });
const item = (over = {}) => ({ cropId: 'a', name: 'Tomato', price: 10, quantityInCart: 2, farmerId: 'me', status: 'delivered', ...over });

test('totals are exact to the paisa', () => {
  assert.deepEqual(priceOrder([{ price: 0.1, quantityInCart: 3 }]), { subtotal: 0.3, tax: 0.05, deliveryFee: 50, total: 50.35 });
  assert.deepEqual(priceOrder([{ price: 19.99, quantityInCart: 50 }]), { subtotal: 999.5, tax: 179.91, deliveryFee: 0, total: 1179.41 });
});

test('a day starts at midnight in India', () => {
  assert.equal(dayInIndia('2026-01-31T18:29:00Z'), '2026-01-31');
  assert.equal(dayInIndia('2026-01-31T18:31:00Z'), '2026-02-01');
});

test('earnings leave out tax, other farmers and cancelled orders, and January compares with December', () => {
  const now = new Date('2027-01-05T06:00:00Z');
  const result = farmerAnalytics(
    [
      order('2026-12-20T06:00:00Z', [item({ price: 100, quantityInCart: 1 })]),
      order('2027-01-04T06:00:00Z', [item(), item({ cropId: 'b', name: 'Milk', price: 50, quantityInCart: 1 }), item({ farmerId: 'other', price: 9999 })]),
      order('2027-01-04T07:00:00Z', [item({ price: 500 })], { cancelledAt: new Date() }),
    ],
    'me',
    new Map([['a', 'vegetable']]),
    now
  );
  assert.equal(result.currentMonthEarnings, 70);
  assert.equal(result.currentMonthOrders, 1);
  assert.equal(result.lastMonthEarnings, 100);
  assert.equal(result.lifetimeEarnings, 170);
  assert.equal(result.monthlyEarnings[0], 70);
  assert.equal(result.monthlyEarnings[11], 0, 'last December is not this December');
  assert.equal(result.weeklyLabels.at(-1), '2027-01-05');
  assert.equal(result.weeklyEarnings.at(-2), 70);
  assert.equal(result.mostSoldCrop.cropName, 'Tomato');
  assert.deepEqual(result.revenueByType, { vegetable: 120, other: 50 });
});

test('names typed by customers cannot put HTML into emails', () => {
  const { html } = orderPlacedMail({ _id: '1', name: '<img src=x>', address: 'a"b', phone: '1', total: 5, items: [{ name: '<b>', quantity: '1 kg', quantityInCart: 1 }] });
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img src=x&gt;'));
});

test('ingredient lists are cleaned up', () => {
  assert.deepEqual(readIngredients('Paneer, spinach,\n Garlic., paneer, .*'), ['paneer', 'spinach', 'garlic']);
});
