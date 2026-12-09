import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { closeDb, connectToDb, getDb } from '../src/db/connect.js';
import { initializeDatabase } from '../src/db/initialize.js';
import User from '../src/models/schemas/users.js';

const connectionString = inject('MONGODB_TEST_URI');
process.env.SESSION_SECRET = 'test-session-secret';

beforeAll(async () => {
  await connectToDb({
    connectionString,
    databaseName: 'kizuna-rail-test'
  });
});

beforeEach(async () => {
  const db = getDb();
  await db.dropDatabase();
  await initializeDatabase(db);
  await User.createIndexes();
});

afterAll(async () => {
  await closeDb();
});