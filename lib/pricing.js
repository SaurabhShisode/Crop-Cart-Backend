export const TAX_RATE = 0.18;
export const DELIVERY_FEE = 50;
export const FREE_DELIVERY_ABOVE = 299;

const toPaise = (rupees) => Math.round(rupees * 100);

/** Works in paise so that adding up many small prices never drifts by a paisa. */
export function priceOrder(items) {
  const subtotal = items.reduce((sum, item) => sum + toPaise(item.price) * item.quantityInCart, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  const deliveryFee = subtotal > toPaise(FREE_DELIVERY_ABOVE) ? 0 : toPaise(DELIVERY_FEE);
  return {
    subtotal: subtotal / 100,
    tax: tax / 100,
    deliveryFee: deliveryFee / 100,
    total: (subtotal + tax + deliveryFee) / 100,
  };
}
