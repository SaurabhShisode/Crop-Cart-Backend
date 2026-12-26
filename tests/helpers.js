import { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import { createApp } from '../app.js';

/**
 * Starts the app on a throwaway database. No .env file is read here, so tests cannot reach the real database,
 * send email or use paid services. Set MONGOD_BINARY to use a mongod that is already on this machine.
 */
export async function startTestApp() {
  process.env.JWT_SECRET = 'only-for-tests';
  for (const key of ['MONGO_URI', 'EMAIL_USER', 'EMAIL_PASSWORD', 'GROQ_API_KEY']) delete process.env[key];

  const systemBinary = process.env.MONGOD_BINARY;
  const mongo = await MongoMemoryServer.create({
    binary: systemBinary ? { systemBinary, checkMD5: false } : { version: '7.0.21' },
  });
  await mongoose.connect(mongo.getUri('cropcart-test'));
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://localhost:${server.address().port}`;

  const call = async (method, path, { token, body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  return {
    call,
    async signUp(name, role = 'user') {
      const { body } = await call('POST', '/api/auth/register', {
        body: { name, email: `${name.toLowerCase().replace(/\s+/g, '.')}@test.example`, password: 'throwaway-pass', role },
      });
      return { token: body.token, ...body.user };
    },
    async stop() {
      server.close();
      server.closeAllConnections();
      await mongoose.disconnect();
      await mongo.stop();
    },
  };
}

export const cropFields = (over = {}) => ({
  name: 'Tomato',
  price: 30,
  availability: 'Available now',
  regionPincodes: ['425401'],
  type: 'vegetable',
  quantity: '1 kg',
  location: { latitude: 21.05, longitude: 75.08 },
  ...over,
});

export const contact = { name: 'Asha Rao', email: 'asha@test.example', phone: '9000000000', address: '12 Market Road' };
