import bcrypt from 'bcrypt';
import request from 'supertest';
import { expect } from 'vitest';
import app from '../../app.js';
import Role from '../../src/models/schemas/roles.js';
import User from '../../src/models/schemas/users.js';

export const TEST_PASSWORD = 'TestPassword123!';

export const createLoggedInAgent = async (roleName) => {
  const role = await Role.findOne({ name: roleName });

  if (!role) {
    throw new Error(`Role "${roleName}" was not found. Check the test database seed.`);
  }

  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);
  const email = `${roleName}@example.com`;

  await User.create({
    displayName: `Test ${roleName}`,
    username: roleName,
    email,
    passwordHash,
    role: role._id
  });

  const agent = request.agent(app);
  const loginResponse = await agent
    .post('/login')
    .type('form')
    .send({ email, password: TEST_PASSWORD });

  expect(loginResponse.status).toBe(302);

  return agent;
};
