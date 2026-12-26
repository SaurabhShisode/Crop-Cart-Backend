import { orderStatus } from './orderStatus.js';

const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
/** "2026-12-26" as a calendar day in India, wherever the server runs. */
export const dayInIndia = (date) => indiaDate.format(new Date(date));

const rupees = (value) => Math.round(value * 100) / 100;

/** A farmer's earnings are price × units. Tax and delivery are not the farmer's money. */
export function farmerAnalytics(orders, farmerId, cropTypes = new Map(), now = new Date()) {
  const today = dayInIndia(now);
  const [year, month] = today.split('-').map(Number);
  const months = new Map();
  const days = new Map();
  const crops = new Map();
  const byType = {};
  let lifetimeEarnings = 0;
  let lifetimeOrders = 0;

  const add = (map, key, earned) => {
    const entry = map.get(key) || { earnings: 0, orders: 0 };
    entry.earnings += earned;
    entry.orders += 1;
    map.set(key, entry);
  };

  for (const order of orders) {
    if (orderStatus(order) === 'cancelled') continue;
    const mine = order.items.filter((item) => item.farmerId.toString() === farmerId.toString());
    if (mine.length === 0) continue;
    let earned = 0;
    for (const item of mine) {
      const units = Number(item.quantityInCart) || 0;
      const money = (Number(item.price) || 0) * units;
      earned += money;
      const sold = crops.get(item.cropId) || { _id: item.cropId, cropName: item.name, totalSold: 0, earnings: 0 };
      sold.totalSold += units;
      sold.earnings += money;
      crops.set(item.cropId, sold);
      const type = cropTypes.get(item.cropId) || 'other';
      byType[type] = rupees((byType[type] || 0) + money);
    }
    const day = dayInIndia(order.createdAt);
    add(months, day.slice(0, 7), earned);
    add(days, day, earned);
    lifetimeEarnings += earned;
    lifetimeOrders += 1;
  }

  const monthKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  const read = (map, key) => ({ earnings: rupees(map.get(key)?.earnings || 0), orders: map.get(key)?.orders || 0 });
  const thisMonth = read(months, monthKey(year, month));
  const lastMonth = read(months, month === 1 ? monthKey(year - 1, 12) : monthKey(year, month - 1));
  const wholeYear = Array.from({ length: 12 }, (_, index) => read(months, monthKey(year, index + 1)));
  const weeklyLabels = Array.from({ length: 7 }, (_, index) => dayInIndia(now.getTime() - (6 - index) * 86_400_000));
  const week = weeklyLabels.map((label) => read(days, label));
  const topCrops = [...crops.values()]
    .sort((a, b) => b.totalSold - a.totalSold)
    .slice(0, 5)
    .map((crop) => ({ ...crop, earnings: rupees(crop.earnings) }));

  return {
    lifetimeEarnings: rupees(lifetimeEarnings),
    lifetimeOrders,
    currentMonthEarnings: thisMonth.earnings,
    currentMonthOrders: thisMonth.orders,
    lastMonthEarnings: lastMonth.earnings,
    lastMonthOrders: lastMonth.orders,
    monthlyEarnings: wholeYear.map((entry) => entry.earnings),
    monthlyOrders: wholeYear.map((entry) => entry.orders),
    weeklyLabels,
    weeklyEarnings: week.map((entry) => entry.earnings),
    weeklyOrders: week.map((entry) => entry.orders),
    mostSoldCrop: topCrops[0] || null,
    topCrops,
    revenueByType: byType,
  };
}
