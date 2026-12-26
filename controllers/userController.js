import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { firebaseAuth } from '../firebaseAdmin.js';
import { HttpError } from '../lib/httpError.js';

const ROLES = ['user', 'farmer'];

const session = (user) => ({
  token: jwt.sign({ id: user._id, email: user.email, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1d' }),
  user: { id: user._id, name: user.name, email: user.email, role: user.role, createdAt: user.createdAt },
});

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** Older accounts were saved with whatever capitals were typed, so the exact address is tried first. */
const findByEmail = async (email) =>
  (await User.findOne({ email })) || (await User.findOne({ email: email.toLowerCase() }));

export const registerUser = async (req, res) => {
  const name = text(req.body?.name);
  const email = text(req.body?.email).toLowerCase();
  const password = req.body?.password;
  const role = req.body?.role ?? 'user';

  if (!name || name.length > 100) throw new HttpError(400, 'Enter your name');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Use a password of at least 8 characters');
  }
  if (!ROLES.includes(role)) throw new HttpError(400, 'Unknown account type');
  if (await findByEmail(text(req.body.email))) throw new HttpError(400, 'User already exists');

  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10), role });
  res.status(201).json({ message: 'User registered successfully', ...session(user) });
};

export const loginUser = async (req, res) => {
  const email = text(req.body?.email);
  const password = req.body?.password;
  const user = email && typeof password === 'string' ? await findByEmail(email) : null;
  if (!user?.password || !(await bcrypt.compare(password, user.password))) {
    throw new HttpError(400, 'Invalid email or password');
  }
  res.json(session(user));
};

export const googleLogin = async (req, res) => {
  let decoded;
  try {
    decoded = await firebaseAuth().verifyIdToken(req.body?.token);
  } catch (error) {
    console.error('Google Login Error:', error.message);
    throw new HttpError(401, 'Invalid or expired Google token');
  }
  const { email, name } = decoded;
  if (!email) throw new HttpError(400, 'This Google account has no email address');

  // The role is only used for a new account. It never changes an existing one.
  const user =
    (await findByEmail(email)) ||
    (await User.create({
      name: name || email.split('@')[0],
      email,
      role: ROLES.includes(req.body.role) ? req.body.role : 'user',
      password: '',
    }));
  res.json(session(user));
};

export const getMe = async (req, res) => {
  res.json(req.user);
};
