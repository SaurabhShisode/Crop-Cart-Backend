export const STATUSES = ['placed', 'packed', 'on_the_way', 'delivered'];

/**
 * Orders saved before tracking existed have no status on their items. Back then an order counted as delivered
 * once its delivery time had passed, so they are read the same way here.
 */
export function itemStatus(order, item, now = Date.now()) {
  if (item.status) return item.status;
  const due = new Date(order.createdAt).getTime() + (order.deliveryTime || 30) * 60_000;
  return order.fulfilled || now >= due ? 'delivered' : 'placed';
}

/** An order with several farmers is only as far along as its slowest farmer. */
export function orderStatus(order, now = Date.now()) {
  if (order.cancelledAt) return 'cancelled';
  const steps = order.items.map((item) => STATUSES.indexOf(itemStatus(order, item, now)));
  return STATUSES[Math.min(...steps)] ?? 'placed';
}

export function orderView(order, now = Date.now()) {
  const plain = typeof order.toObject === 'function' ? order.toObject() : order;
  const status = orderStatus(plain, now);
  return {
    ...plain,
    items: plain.items.map((item) => ({ ...item, status: itemStatus(plain, item, now) })),
    status,
    fulfilled: status === 'delivered',
  };
}

/** Moves one farmer's items (or every item, without a farmer) to a status and closes the order when all are delivered. */
export function moveItems(order, status, farmerId = null, now = new Date()) {
  let moved = 0;
  for (const item of order.items) {
    const current = itemStatus(order, item, now.getTime());
    if (farmerId && item.farmerId.toString() !== farmerId.toString()) {
      item.status = current;
      continue;
    }
    if (current === 'delivered') {
      item.status = current;
      continue;
    }
    item.status = status;
    moved += 1;
  }
  if (order.items.every((item) => item.status === 'delivered')) {
    order.fulfilled = true;
    order.fulfilledAt = order.fulfilledAt || now;
  }
  return moved;
}
