import nodemailer from 'nodemailer';

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escapes[char]);

const itemList = (items) =>
  items
    .map((item) => `<li>${escapeHtml(item.name)}: ${item.quantityInCart} × ${escapeHtml(item.quantity)}</li>`)
    .join('');

export const orderPlacedMail = (order) => ({
  to: order.email,
  subject: 'Your CropCart order is placed',
  html: `
    <h2>Thank you, ${escapeHtml(order.name)}!</h2>
    <p>Your order number is <b>${order._id}</b>.</p>
    <p><b>Delivery address:</b> ${escapeHtml(order.address)}</p>
    <p><b>Phone:</b> ${escapeHtml(order.phone)}</p>
    <ul>${itemList(order.items)}</ul>
    <p><b>Total:</b> ₹${order.total.toFixed(2)}</p>
    <p>We will write again when it is on its way. You can also follow it under My orders.</p>
  `,
});

export const onTheWayMail = (order, items) => ({
  to: order.email,
  subject: 'Your CropCart order is on its way',
  html: `
    <h2>It is on its way, ${escapeHtml(order.name)}!</h2>
    <p>From order <b>${order._id}</b>:</p>
    <ul>${itemList(items)}</ul>
    <p>Going to: ${escapeHtml(order.address)}</p>
  `,
});

let transporter;

/** Mail is a courtesy: a failure is logged and never fails the order. */
export function sendMail(message) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) return;
  transporter ??= nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD },
  });
  transporter
    .sendMail({ from: process.env.EMAIL_USER, ...message })
    .catch((error) => console.error('Could not send email:', error.message));
}
