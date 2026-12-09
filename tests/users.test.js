import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../src/models/schemas/users.js';
import Role from '../src/models/schemas/roles.js';

let adminAgent;
let customerAgent;

beforeEach(async () => {
    const adminRole = await Role.findOne({ name: 'admin' });
    const customerRole = await Role.findOne({ name: 'customer' });

    const passwordHash = await bcrypt.hash('TestPassword123!', 4);

    await User.create({
        displayName: 'Test Admin',
        username: 'admin',
        email: 'admin@example.com',
        passwordHash,
        role: adminRole._id
    });

    const customers = Array.from({ length: 20 }, (_, index) => {
        const number = String(index + 1).padStart(2, '0');

        return {
            displayName: `Customer ${number}`,
            username: `customer${number}`,
            email: `customer${number}@example.com`,
            passwordHash,
            role: customerRole._id
        };
    });

    await User.insertMany(customers);

    adminAgent = request.agent(app);
    customerAgent = request.agent(app);

    const adminLogin = await adminAgent
        .post('/login')
        .type('form')
        .send({
            email: 'admin@example.com',
            password: 'TestPassword123!'
        });

    expect(adminLogin.status).toBe(302);
    expect(adminLogin.headers.location).toBe('/admin/dashboard');

    const customerLogin = await customerAgent
        .post('/login')
        .type('form')
        .send({
            email: 'customer01@example.com',
            password: 'TestPassword123!'
        });

    expect(customerLogin.status).toBe(302);
    expect(customerLogin.headers.location).toBe('/dashboard');
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('GET /api/users', () => {
    test('returns users with default pagination', async () => {
        const response = await adminAgent.get('/api/users');

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(10);

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 21,
            totalPages: 3,
            hasNextPage: true,
            hasPreviousPage: false
        });
    });

    test('sorts users by username', async () => {
        const response = await adminAgent.get('/api/users');

        expect(response.status).toBe(200);

        const usernames = response.body.users.map(
            (user) => user.username
        );

        expect(usernames).toEqual([...usernames].sort());
        expect(usernames[0]).toBe('admin');
    });

    test('does not expose password hashes', async () => {
        const response = await adminAgent.get('/api/users');

        expect(response.status).toBe(200);

        response.body.users.forEach((user) => {
            expect(user).not.toHaveProperty('passwordHash');
        });
    });

    test('returns 500 when the database fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });

        vi.spyOn(User, 'countDocuments').mockRejectedValue(
            new Error('database is down')
        );

        const response = await adminAgent.get('/api/users');

        expect(response.status).toBe(500);

        expect(response.body).toEqual({
            message: 'Failed to fetch users'
        });
    });
});

describe('GET /api/users pagination', () => {
    test('page 2 returns different users than page 1', async () => {
        const firstPage = await adminAgent.get('/api/users?page=1');
        const secondPage = await adminAgent.get('/api/users?page=2');

        expect(firstPage.status).toBe(200);
        expect(secondPage.status).toBe(200);

        const firstIds = firstPage.body.users.map((user) => user._id);
        const secondIds = secondPage.body.users.map((user) => user._id);

        expect(firstIds).toHaveLength(10);
        expect(secondIds).toHaveLength(10);

        expect(
            secondIds.filter((id) => firstIds.includes(id))
        ).toEqual([]);

        expect(secondPage.body.pagination.hasPreviousPage).toBe(true);
        expect(secondPage.body.pagination.hasNextPage).toBe(true);
    });

    test('returns all users without duplicates across pages', async () => {
        const allUsers = [];

        for (let page = 1; page <= 3; page++) {
            const response = await adminAgent.get(`/api/users?page=${page}&limit=10`);
            expect(response.status).toBe(200);
            allUsers.push(...response.body.users);
        }

        const ids = allUsers.map((user) => user._id);
        const expectedUsers = await User.find({}).select('_id').lean();
        const expectedIds = expectedUsers.map((user) => user._id.toString());

        expect(ids).toHaveLength(21);
        expect(new Set(ids).size).toBe(21);
        expect([...ids].sort()).toEqual(expectedIds.sort());
    });

    test('returns correct metadata for an empty result set', async () => {
        vi.spyOn(User, 'find').mockReturnValue({
            select: vi.fn().mockReturnThis(),
            populate: vi.fn().mockReturnThis(),
            sort: vi.fn().mockReturnThis(),
            skip: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            lean: vi.fn().mockResolvedValue([])
        });
        vi.spyOn(User, 'countDocuments').mockResolvedValue(0);

        const response = await adminAgent.get('/api/users?page=1&limit=10');

        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('returns the remaining user on the last page', async () => {
        const response = await adminAgent.get('/api/users?page=3');

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);
        expect(response.body.pagination.hasNextPage).toBe(false);
        expect(response.body.pagination.hasPreviousPage).toBe(true);
    });

    test('supports a custom limit', async () => {
        const response = await adminAgent.get('/api/users?limit=5');

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(5);
        expect(response.body.pagination.totalPages).toBe(5);
    });

    test('accepts the maximum limit of 50', async () => {
        const response = await adminAgent.get('/api/users?limit=50');

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(21);
        expect(response.body.pagination.totalPages).toBe(1);
    });

    test.each([
        ['page=0', 'page'],
        ['page=-1', 'page'],
        ['page=abc', 'page'],
        ['page=1.5', 'page'],
        ['page=', 'page'],
        ['page=1000001', 'page'],
        ['page=1&page=2', 'page'],
        ['limit=0', 'limit'],
        ['limit=51', 'limit'],
        ['limit=abc', 'limit'],
        ['limit=1.5', 'limit'],
        ['limit=', 'limit'],
        ['limit=5&limit=10', 'limit']
    ])('returns 400 for ?%s', async (queryString, field) => {
        const response = await adminAgent.get(
            `/api/users?${queryString}`
        );

        expect(response.status).toBe(400);
        expect(response.body.errors[0].field).toBe(field);
    });

    test('reports multiple invalid parameters together', async () => {
        const response = await adminAgent.get(
            '/api/users?page=0&limit=51'
        );

        expect(response.status).toBe(400);

        const fields = response.body.errors.map(
            (error) => error.field
        );

        expect(fields).toEqual(['page', 'limit']);
    });

    test('invalid pagination does not query the user model', async () => {
        const findSpy = vi.spyOn(User, 'find');

        const response = await adminAgent.get('/api/users?page=0');

        expect(response.status).toBe(400);
        expect(findSpy).not.toHaveBeenCalled();
    });

    test('a page past the end returns an empty list', async () => {
        const response = await adminAgent.get('/api/users?page=999');

        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(21);
        expect(response.body.pagination.hasNextPage).toBe(false);
        expect(response.body.pagination.hasPreviousPage).toBe(true);
    });
});

describe('GET /api/users authorization', () => {
    test('returns 401 when the user is not logged in', async () => {
        const response = await request(app).get('/api/users');

        expect(response.status).toBe(401);
    });

    test('an administrator can access all users', async () => {
        const response = await adminAgent.get('/api/users?limit=50');

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(21);
        expect(response.body.pagination.totalItems).toBe(21);
    });

    test('a customer can only access their own account', async () => {
        const response = await customerAgent.get('/api/users');

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);
        expect(response.body.users[0].username).toBe('customer01');

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('a customer cannot access other users on page 2', async () => {
        const response = await customerAgent.get('/api/users?page=2');

        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(1);
    });
});

describe('Users API read response validation', () => {
    test('administrator receives accurate seeded user data', async () => {
        // Arrange
        const expectedUser = await User.findOne({
            username: 'customer01'
        }).populate('role').lean();

        // Act
        const response = await adminAgent.get('/api/users');

        // Assert
        expect(response.status).toBe(200);

        const user = response.body.users.find(
            (user) => user.username === 'customer01'
        );

        expect(user).toBeDefined();

        expect(user).toMatchObject({
            _id: expectedUser._id.toString(),
            username: 'customer01',
            displayName: 'Customer 01',
            email: 'customer01@example.com',
            role: {
                name: 'customer'
            }
        });
    });

    test('customer receives accurate information about their own account', async () => {
        // Arrange
        const expectedUser = await User.findOne({
            username: 'customer01'
        }).lean();

        // Act
        const response = await customerAgent.get('/api/users');

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0]).toMatchObject({
            _id: expectedUser._id.toString(),
            username: 'customer01',
            displayName: 'Customer 01',
            email: 'customer01@example.com',
            role: {
                name: 'customer'
            }
        });
    });

    test('administrator response excludes private authentication data for every user', async () => {
        // Act
        const response = await adminAgent.get('/api/users?limit=50');

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(21);

        for (const user of response.body.users) {
            expect(user).not.toHaveProperty('passwordHash');
            expect(user).not.toHaveProperty('password');
        }
    });

    test('customer response excludes private authentication data', async () => {
        // Act
        const response = await customerAgent.get('/api/users');

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        const user = response.body.users[0];

        expect(user).not.toHaveProperty('passwordHash');
        expect(user).not.toHaveProperty('password');
    });

    test('unauthenticated request returns the expected error response', async () => {
        // Act
        const response = await request(app).get('/api/users');

        // Assert
        expect(response.status).toBe(401);
        expect(response.body).toEqual({
            message: 'Log in first'
        });

        expect(response.body).not.toHaveProperty('users');
    });
});

describe('GET /api/users/:id', () => {
    test('administrator can retrieve an individual user', async () => {
        // Arrange
        const expectedUser = await User.findOne({
            username: 'customer02'
        }).lean();

        // Act
        const response = await adminAgent.get(
            `/api/users/${expectedUser._id}`
        );

        // Assert
        expect(response.status).toBe(200);

        expect(response.body.user).toMatchObject({
            _id: expectedUser._id.toString(),
            username: 'customer02',
            displayName: 'Customer 02',
            email: 'customer02@example.com',
            role: {
                name: 'customer'
            }
        });
    });

    test('customer can retrieve their own account', async () => {
        // Arrange
        const customer = await User.findOne({
            username: 'customer01'
        }).lean();

        // Act
        const response = await customerAgent.get(
            `/api/users/${customer._id}`
        );

        // Assert
        expect(response.status).toBe(200);

        expect(response.body.user).toMatchObject({
            _id: customer._id.toString(),
            username: 'customer01',
            displayName: 'Customer 01',
            email: 'customer01@example.com',
            role: {
                name: 'customer'
            }
        });
    });

    test('customer cannot retrieve another user', async () => {
        // Arrange
        const otherUser = await User.findOne({
            username: 'customer02'
        }).lean();

        // Act
        const response = await customerAgent.get(
            `/api/users/${otherUser._id}`
        );

        // Assert
        expect(response.status).toBe(403);
        expect(response.body).toEqual({
            message: 'You do not have permission.'
        });

        expect(response.body).not.toHaveProperty('user');
    });

    test('unauthenticated user cannot retrieve an individual user', async () => {
        // Arrange
        const customer = await User.findOne({
            username: 'customer01'
        }).lean();

        // Act
        const response = await request(app).get(
            `/api/users/${customer._id}`
        );

        // Assert
        expect(response.status).toBe(401);
        expect(response.body).toEqual({
            message: 'Log in first'
        });
    });

    test('returns 400 for an invalid user ID', async () => {
        // Act
        const response = await adminAgent.get(
            '/api/users/invalid-id'
        );

        // Assert
        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            message: 'Invalid user ID'
        });
    });

    test('returns 404 when the requested user does not exist', async () => {
        // Arrange
        const missingId = new User()._id;

        // Act
        const response = await adminAgent.get(
            `/api/users/${missingId}`
        );

        // Assert
        expect(response.status).toBe(404);
        expect(response.body).toEqual({
            message: 'User not found'
        });
    });

    test('individual user responses exclude private authentication data', async () => {
        // Arrange
        const customer = await User.findOne({
            username: 'customer01'
        }).lean();

        // Act
        const adminResponse = await adminAgent.get(
            `/api/users/${customer._id}`
        );

        const customerResponse = await customerAgent.get(
            `/api/users/${customer._id}`
        );

        // Assert
        expect(adminResponse.status).toBe(200);
        expect(customerResponse.status).toBe(200);

        for (const response of [adminResponse, customerResponse]) {
            expect(response.body.user).not.toHaveProperty('passwordHash');
            expect(response.body.user).not.toHaveProperty('password');
        }
    });
});

describe('POST /register', () => {
    const registrationData = {
        displayName: 'New Customer',
        username: 'newcustomer',
        email: 'newcustomer@example.com',
        password: 'NewPassword123!'
    };

    test('successfully registers a new user', async () => {
        // Arrange
        const initialCount = await User.countDocuments();

        // Act
        const response = await request(app)
            .post('/register')
            .type('form')
            .send(registrationData);

        // Assert
        expect(response.status).toBe(302);
        expect(response.headers.location).toBe('/login');

        const createdUser = await User.findOne({
            username: registrationData.username
        }).populate('role');

        expect(createdUser).not.toBeNull();

        expect(createdUser.displayName).toBe(
            registrationData.displayName
        );

        expect(createdUser.email).toBe(
            registrationData.email
        );

        expect(createdUser.username).toBe(
            registrationData.username
        );

        expect(createdUser.role.name).toBe('customer');

        expect(createdUser.passwordHash).not.toBe(
            registrationData.password
        );

        expect(
            await bcrypt.compare(
                registrationData.password,
                createdUser.passwordHash
            )
        ).toBe(true);

        expect(await User.countDocuments()).toBe(
            initialCount + 1
        );
    });

    test.each([
        'displayName',
        'username',
        'email',
        'password'
    ])('rejects registration when %s is missing', async (field) => {
        // Arrange
        const invalidData = { ...registrationData };
        delete invalidData[field];

        const initialCount = await User.countDocuments();

        // Act
        const response = await request(app)
            .post('/register')
            .type('form')
            .send(invalidData);

        // Assert
        expect(response.status).toBe(400);

        expect(await User.countDocuments()).toBe(
            initialCount
        );
    });

    test('rejects passwords shorter than eight characters', async () => {
        // Arrange
        const initialCount = await User.countDocuments();

        // Act
        const response = await request(app)
            .post('/register')
            .type('form')
            .send({
                ...registrationData,
                password: 'short'
            });

        // Assert
        expect(response.status).toBe(400);

        expect(await User.countDocuments()).toBe(
            initialCount
        );
    });

    test('rejects registration with a duplicate email', async () => {
        // Arrange
        const initialCount = await User.countDocuments();

        // Act
        const response = await request(app)
            .post('/register')
            .type('form')
            .send({
                ...registrationData,
                email: 'customer01@example.com'
            });

        // Assert
        expect(response.status).toBe(409);

        expect(await User.countDocuments()).toBe(
            initialCount
        );

        expect(await User.findOne({
            username: registrationData.username
        })).toBeNull();
    });

    test('rejects registration with a duplicate username', async () => {
        // Arrange
        const initialCount = await User.countDocuments();

        // Act
        const response = await request(app)
            .post('/register')
            .type('form')
            .send({
                ...registrationData,
                username: 'customer01'
            });

        // Assert
        expect(response.status).toBe(409);

        expect(await User.countDocuments()).toBe(
            initialCount
        );

        expect(await User.findOne({
            email: registrationData.email
        })).toBeNull();
    });
});

describe('PATCH /api/users/:id', () => {
    test('administrator can update an existing user', async () => {
        // Arrange
        const user = await User.findOne({
            username: 'customer02'
        });

        const updates = {
            displayName: 'Updated Customer',
            username: 'updatedcustomer',
            email: 'updated@example.com'
        };

        // Act
        const response = await adminAgent
            .patch(`/api/users/${user._id}`)
            .send(updates);

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.user).toMatchObject(updates);
        expect(response.body.user._id).toBe(user._id.toString());
        expect(response.body.user).not.toHaveProperty('passwordHash');

        const updatedUser = await User.findById(user._id);

        expect(updatedUser.displayName).toBe(updates.displayName);
        expect(updatedUser.username).toBe(updates.username);
        expect(updatedUser.email).toBe(updates.email);
        expect(updatedUser.passwordHash).toBe(user.passwordHash);
        expect(updatedUser.role.toString()).toBe(user.role.toString());
    });

    test('customer can update their own account', async () => {
        const user = await User.findOne({
            username: 'customer01'
        });

        const response = await customerAgent
            .patch(`/api/users/${user._id}`)
            .send({
                displayName: 'Updated Name'
            });

        expect(response.status).toBe(200);
        expect(response.body.user.displayName).toBe('Updated Name');
        expect(response.body.user).not.toHaveProperty('passwordHash');

        const updatedUser = await User.findById(user._id);

        expect(updatedUser.displayName).toBe('Updated Name');
        expect(updatedUser.username).toBe(user.username);
        expect(updatedUser.email).toBe(user.email);
    });

    test('customer cannot update another user', async () => {
        const user = await User.findOne({
            username: 'customer02'
        });

        const response = await customerAgent
            .patch(`/api/users/${user._id}`)
            .send({
                displayName: 'Unauthorized Update'
            });

        expect(response.status).toBe(403);
        expect(response.body.message).toBe(
            'You do not have permission.'
        );

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
    });

    test('unauthenticated user cannot update an account', async () => {
        const user = await User.findOne({
            username: 'customer01'
        });

        const response = await request(app)
            .patch(`/api/users/${user._id}`)
            .send({
                displayName: 'Unauthorized Update'
            });

        expect(response.status).toBe(401);
        expect(response.body.message).toBe('Log in first');

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
    });

    test('returns 400 for an invalid user ID', async () => {
        const response = await adminAgent
            .patch('/api/users/invalid-id')
            .send({
                displayName: 'Updated Name'
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe('Invalid user ID');
    });

    test('returns 404 when the user does not exist', async () => {
        const nonexistentId = new User()._id;

        const response = await adminAgent
            .patch(`/api/users/${nonexistentId}`)
            .send({
                displayName: 'Updated Name'
            });

        expect(response.status).toBe(404);
        expect(response.body.message).toBe('User not found');

        expect(await User.findById(nonexistentId)).toBeNull();
    });

    test.each([
        ['empty request', {}],
        ['empty display name', { displayName: '' }],
        ['whitespace username', { username: '   ' }],
        ['invalid email type', { email: 123 }],
        ['unsupported field', { unknownField: 'value' }],
        ['password hash update', { passwordHash: 'newhash' }]
    ])('rejects invalid update data: %s', async (description, updates) => {
        const user = await User.findOne({
            username: 'customer01'
        });

        const response = await adminAgent
            .patch(`/api/users/${user._id}`)
            .send(updates);

        expect(response.status).toBe(400);

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
    });

    test('customer cannot change their role to administrator', async () => {
        const user = await User.findOne({
            username: 'customer01'
        });

        const adminRole = await Role.findOne({
            name: 'admin'
        });

        const response = await customerAgent
            .patch(`/api/users/${user._id}`)
            .send({
                role: adminRole._id.toString()
            });

        expect(response.status).toBe(400);

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
    });

    test.each([
        ['email', 'customer02@example.com'],
        ['username', 'customer02']
    ])('rejects an update with a duplicate %s', async (field, value) => {
        const user = await User.findOne({
            username: 'customer01'
        });

        const response = await adminAgent
            .patch(`/api/users/${user._id}`)
            .send({
                [field]: value
            });

        expect(response.status).toBe(409);
        expect(response.body.message).toBe(
            'That email or username is already registered.'
        );

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
    });
});

describe('DELETE /api/users/:id', () => {
    test('administrator can delete a customer', async () => {
        // Arrange
        const user = await User.findOne({
            username: 'customer02'
        });

        const initialCount = await User.countDocuments();

        // Act
        const response = await adminAgent
            .delete(`/api/users/${user._id}`);

        // Assert
        expect(response.status).toBe(204);
        expect(response.text).toBe('');

        expect(await User.findById(user._id)).toBeNull();

        expect(await User.countDocuments()).toBe(
            initialCount - 1
        );
    });

    test('customer cannot delete their own account', async () => {
        const user = await User.findOne({
            username: 'customer01'
        });

        const initialCount = await User.countDocuments();

        const response = await customerAgent
            .delete(`/api/users/${user._id}`);

        expect(response.status).toBe(403);
        expect(response.body.message).toBe(
            'You do not have permission.'
        );

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
        expect(await User.countDocuments()).toBe(initialCount);
    });

    test('customer cannot delete another user', async () => {
        const user = await User.findOne({
            username: 'customer02'
        });

        const initialCount = await User.countDocuments();

        const response = await customerAgent
            .delete(`/api/users/${user._id}`);

        expect(response.status).toBe(403);
        expect(response.body.message).toBe(
            'You do not have permission.'
        );

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
        expect(await User.countDocuments()).toBe(initialCount);
    });

    test('unauthenticated user cannot delete an account', async () => {
        const user = await User.findOne({
            username: 'customer02'
        });

        const initialCount = await User.countDocuments();

        const response = await request(app)
            .delete(`/api/users/${user._id}`);

        expect(response.status).toBe(401);
        expect(response.body.message).toBe('Log in first');

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.toObject()).toEqual(user.toObject());
        expect(await User.countDocuments()).toBe(initialCount);
    });

    test('administrator cannot delete their own account', async () => {
        const admin = await User.findOne({
            username: 'admin'
        });

        const initialCount = await User.countDocuments();

        const response = await adminAgent
            .delete(`/api/users/${admin._id}`);

        expect(response.status).toBe(403);
        expect(response.body.message).toBe(
            'Administrator accounts cannot be deleted.'
        );

        const unchangedUser = await User.findById(admin._id);

        expect(unchangedUser.toObject()).toEqual(admin.toObject());
        expect(await User.countDocuments()).toBe(initialCount);
    });

    test('administrator cannot delete another administrator', async () => {
        const adminRole = await Role.findOne({
            name: 'admin'
        });

        const passwordHash = await bcrypt.hash(
            'TestPassword123!',
            4
        );

        const secondAdmin = await User.create({
            displayName: 'Second Administrator',
            username: 'admin02',
            email: 'admin02@example.com',
            passwordHash,
            role: adminRole._id
        });

        const initialCount = await User.countDocuments();

        const response = await adminAgent
            .delete(`/api/users/${secondAdmin._id}`);

        expect(response.status).toBe(403);
        expect(response.body.message).toBe(
            'Administrator accounts cannot be deleted.'
        );

        const unchangedUser = await User.findById(secondAdmin._id);

        expect(unchangedUser.toObject()).toEqual(
            secondAdmin.toObject()
        );

        expect(await User.countDocuments()).toBe(initialCount);
    });

    test('returns 400 for an invalid user ID', async () => {
        const initialCount = await User.countDocuments();

        const response = await adminAgent
            .delete('/api/users/invalid-id');

        expect(response.status).toBe(400);
        expect(response.body.message).toBe('Invalid user ID');

        expect(await User.countDocuments()).toBe(initialCount);
    });

    test('returns 404 when the user does not exist', async () => {
        const nonexistentId = new User()._id;
        const initialCount = await User.countDocuments();

        const response = await adminAgent
            .delete(`/api/users/${nonexistentId}`);

        expect(response.status).toBe(404);
        expect(response.body.message).toBe('User not found');

        expect(await User.countDocuments()).toBe(initialCount);
    });
});

describe('GET /api/users filtering and search', () => {
    test('returns default filter metadata', async () => {
        const response = await adminAgent.get('/api/users');

        expect(response.status).toBe(200);

        expect(response.body.filters).toEqual({
            role: null,
            q: null
        });
    });

    test('filters users by admin role', async () => {
        const response = await adminAgent.get(
            '/api/users?role=admin'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);
        expect(response.body.users[0].role.name).toBe('admin');
        expect(response.body.pagination.totalItems).toBe(1);
        expect(response.body.filters.role).toBe('admin');
    });

    test('filters users by customer role', async () => {
        const response = await adminAgent.get(
            '/api/users?role=customer'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(10);

        expect(
            response.body.users.every(
                (user) => user.role.name === 'customer'
            )
        ).toBe(true);

        expect(response.body.pagination.totalItems).toBe(20);
    });

    test('searches users by display name', async () => {
        const response = await adminAgent.get(
            '/api/users?q=Customer'
        );

        expect(response.status).toBe(200);
        expect(response.body.pagination.totalItems).toBe(20);
        expect(response.body.filters.q).toBe('Customer');
    });

    test('searches users by username', async () => {
        await User.updateOne(
            { username: 'customer01' },
            { username: 'uniqueusername' }
        );

        const response = await adminAgent.get(
            '/api/users?q=uniqueusername'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0].username)
            .toBe('uniqueusername');
    });

    test('searches users by email address', async () => {
        await User.updateOne(
            { username: 'customer01' },
            { email: 'uniqueemail@example.com' }
        );

        const response = await adminAgent.get(
            '/api/users?q=uniqueemail'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0].email)
            .toBe('uniqueemail@example.com');
    });

    test('search is case insensitive', async () => {
        const response = await adminAgent.get(
            '/api/users?q=CUSTOMER01'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0].username)
            .toBe('customer01');
    });

    test('trims the search keyword', async () => {
        const response = await adminAgent
            .get('/api/users')
            .query({
                q: '  customer01  '
            });

        expect(response.status).toBe(200);
        expect(response.body.filters.q).toBe('customer01');
    });

    test('combines role filtering and keyword search', async () => {
        const response = await adminAgent.get(
            '/api/users?role=customer&q=Customer'
        );

        expect(response.status).toBe(200);

        expect(response.body.filters).toEqual({
            role: 'customer',
            q: 'Customer'
        });

        expect(response.body.pagination.totalItems).toBe(20);

        expect(
            response.body.users.every(
                (user) => user.role.name === 'customer'
            )
        ).toBe(true);
    });

    test('paginates filtered results', async () => {
        const response = await adminAgent.get(
            '/api/users?role=customer&q=Customer&page=2&limit=5'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(5);

        expect(response.body.pagination).toEqual({
            page: 2,
            limit: 5,
            totalItems: 20,
            totalPages: 4,
            hasNextPage: true,
            hasPreviousPage: true
        });

        expect(response.body.users.map(
            (user) => user.username
        )).toEqual([
            'customer06',
            'customer07',
            'customer08',
            'customer09',
            'customer10'
        ]);
    });

    test('returns empty results when no users match', async () => {
        const response = await adminAgent.get(
            '/api/users?q=zzzznonexistent'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(0);
        expect(response.body.pagination.totalPages).toBe(0);
    });

    test('returns empty results for conflicting filters', async () => {
        const response = await adminAgent.get(
            '/api/users?role=admin&q=customer01'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(0);
    });

    test.each([
        ['role=manager', 'role'],
        ['role=ADMIN', 'role'],
        ['role=', 'role'],
        ['role=admin&role=customer', 'role'],
        ['q=', 'q'],
        ['q=%20%20', 'q'],
        ['q=first&q=second', 'q'],
        [`q=${'a'.repeat(101)}`, 'q']
    ])('returns 400 for invalid filter ?%s', async (
        queryString,
        field
    ) => {
        const response = await adminAgent.get(
            `/api/users?${queryString}`
        );

        expect(response.status).toBe(400);
        expect(response.body.errors[0].field).toBe(field);
    });

    test('combines pagination and filter validation errors', async () => {
        const response = await adminAgent.get(
            '/api/users?page=0&role=manager&q='
        );

        expect(response.status).toBe(400);

        const fields = response.body.errors.map(
            (error) => error.field
        );

        expect(fields).toEqual(['page', 'role', 'q']);
    });

    test('invalid filters do not query the database', async () => {
        const findSpy = vi.spyOn(User, 'find');
        const roleSpy = vi.spyOn(Role, 'findOne');

        const response = await adminAgent.get(
            '/api/users?role=manager'
        );

        expect(response.status).toBe(400);
        expect(findSpy).not.toHaveBeenCalled();
        expect(roleSpy).not.toHaveBeenCalled();
    });

    test('customers can only search their own account', async () => {
        const response = await customerAgent.get(
            '/api/users?role=customer&q=Customer'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0].username)
            .toBe('customer01');

        expect(response.body.pagination.totalItems).toBe(1);
    });

    test('customers cannot retrieve administrators', async () => {
        const response = await customerAgent.get(
            '/api/users?role=admin'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(0);
    });

    test('filtered results do not expose password hashes', async () => {
        const response = await adminAgent.get(
            '/api/users?role=customer'
        );

        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(10);

        response.body.users.forEach((user) => {
            expect(user).not.toHaveProperty('passwordHash');
        });
    });

    test('unauthenticated users cannot search users', async () => {
        const response = await request(app).get(
            '/api/users?q=Customer'
        );

        expect(response.status).toBe(401);
    });
});

describe('W06 Users API keyword search', () => {
    test('returns the correct user when searching by a unique display name', async () => {
        // Arrange
        const user = await User.findOneAndUpdate(
            { username: 'customer01' },
            { displayName: 'Orchid Navigator' },
            { returnDocument: 'after' }
        );

        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({ q: 'Orchid' });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0]).toMatchObject({
            _id: user._id.toString(),
            displayName: 'Orchid Navigator',
            username: 'customer01',
            email: 'customer01@example.com',
            role: {
                name: 'customer'
            }
        });

        expect(response.body.filters).toEqual({
            role: null,
            q: 'Orchid'
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('returns the correct user when searching by a unique username', async () => {
        // Arrange
        const user = await User.findOneAndUpdate(
            { username: 'customer01' },
            { username: 'railusername' },
            { returnDocument: 'after' }
        );

        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({ q: 'railusername' });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0]).toMatchObject({
            _id: user._id.toString(),
            displayName: 'Customer 01',
            username: 'railusername',
            email: 'customer01@example.com',
            role: {
                name: 'customer'
            }
        });

        expect(response.body.filters).toEqual({
            role: null,
            q: 'railusername'
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('returns the correct user when searching by a unique email address', async () => {
        // Arrange
        const user = await User.findOneAndUpdate(
            { username: 'customer01' },
            { email: 'railmail@example.com' },
            { returnDocument: 'after' }
        );

        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({ q: 'railmail' });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0]).toMatchObject({
            _id: user._id.toString(),
            displayName: 'Customer 01',
            username: 'customer01',
            email: 'railmail@example.com',
            role: {
                name: 'customer'
            }
        });

        expect(response.body.filters).toEqual({
            role: null,
            q: 'railmail'
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });
});

describe('W06 Users API role filtering', () => {
    test('returns the correct administrator with complete filter and pagination metadata', async () => {
        // Arrange
        const admin = await User.findOne({
            username: 'admin'
        }).lean();

        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({ role: 'admin' });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0]).toMatchObject({
            _id: admin._id.toString(),
            displayName: 'Test Admin',
            username: 'admin',
            email: 'admin@example.com',
            role: {
                name: 'admin'
            }
        });

        expect(response.body.filters).toEqual({
            role: 'admin',
            q: null
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('filters customers correctly with a custom pagination limit', async () => {
        // Arrange
        const expectedUsernames = [
            'customer01',
            'customer02',
            'customer03',
            'customer04',
            'customer05'
        ];

        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({
                role: 'customer',
                limit: 5
            });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(5);

        expect(response.body.users.map(
            user => user.username
        )).toEqual(expectedUsernames);

        for (const user of response.body.users) {
            expect(user.role.name).toBe('customer');
        }

        expect(response.body.filters).toEqual({
            role: 'customer',
            q: null
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 5,
            totalItems: 20,
            totalPages: 4,
            hasNextPage: true,
            hasPreviousPage: false
        });
    });

    test('returns every customer exactly once across role-filtered pages', async () => {
        // Arrange
        const customerRole = await Role.findOne({
            name: 'customer'
        });

        const expectedCustomers = await User.find({
            role: customerRole._id
        }).select('_id').lean();

        const expectedIds = expectedCustomers.map(
            user => user._id.toString()
        );

        const allCustomers = [];

        // Act
        for (let page = 1; page <= 4; page++) {
            const response = await adminAgent
                .get('/api/users')
                .query({
                    role: 'customer',
                    page,
                    limit: 5
                });

            // Assert each page
            expect(response.status).toBe(200);
            expect(response.body.users).toHaveLength(5);

            expect(response.body.filters).toEqual({
                role: 'customer',
                q: null
            });

            expect(response.body.pagination).toEqual({
                page,
                limit: 5,
                totalItems: 20,
                totalPages: 4,
                hasNextPage: page < 4,
                hasPreviousPage: page > 1
            });

            for (const user of response.body.users) {
                expect(user.role.name).toBe('customer');
            }

            allCustomers.push(...response.body.users);
        }

        // Assert complete results
        const returnedIds = allCustomers.map(
            user => user._id
        );

        expect(returnedIds).toHaveLength(20);
        expect(new Set(returnedIds).size).toBe(20);

        expect([...returnedIds].sort()).toEqual(
            [...expectedIds].sort()
        );

        expect(allCustomers.map(
            user => user.username
        )).not.toContain('admin');
    });
});

describe('W06 Users API pagination with combined filters', () => {
    test('returns all matching users exactly once across filtered search pages', async () => {
        // Arrange
        const expectedUsernames = Array.from(
            { length: 20 },
            (_, index) => `customer${String(index + 1).padStart(2, '0')}`
        );

        const allUsers = [];

        // Act
        for (let page = 1; page <= 4; page++) {
            const response = await adminAgent
                .get('/api/users')
                .query({
                    role: 'customer',
                    q: 'Customer',
                    page,
                    limit: 5
                });

            // Assert each page
            expect(response.status).toBe(200);
            expect(response.body.users).toHaveLength(5);

            expect(response.body.filters).toEqual({
                role: 'customer',
                q: 'Customer'
            });

            expect(response.body.pagination).toEqual({
                page,
                limit: 5,
                totalItems: 20,
                totalPages: 4,
                hasNextPage: page < 4,
                hasPreviousPage: page > 1
            });

            for (const user of response.body.users) {
                expect(user.role.name).toBe('customer');
            }

            allUsers.push(...response.body.users);
        }

        // Assert complete results
        const usernames = allUsers.map(
            user => user.username
        );

        const ids = allUsers.map(
            user => user._id
        );

        expect(allUsers).toHaveLength(20);
        expect(new Set(ids).size).toBe(20);
        expect(usernames).toEqual(expectedUsernames);
    });

    test('returns the remaining matching users on the last filtered page', async () => {
        // Arrange
        const expectedUsernames = [
            'customer19',
            'customer20'
        ];

        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({
                role: 'customer',
                q: 'Customer',
                page: 4,
                limit: 6
            });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(2);

        expect(response.body.users.map(
            user => user.username
        )).toEqual(expectedUsernames);

        expect(response.body.filters).toEqual({
            role: 'customer',
            q: 'Customer'
        });

        expect(response.body.pagination).toEqual({
            page: 4,
            limit: 6,
            totalItems: 20,
            totalPages: 4,
            hasNextPage: false,
            hasPreviousPage: true
        });
    });

    test('returns empty results when requesting a page beyond filtered search results', async () => {
        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({
                role: 'customer',
                q: 'Customer',
                page: 5,
                limit: 5
            });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);

        expect(response.body.filters).toEqual({
            role: 'customer',
            q: 'Customer'
        });

        expect(response.body.pagination).toEqual({
            page: 5,
            limit: 5,
            totalItems: 20,
            totalPages: 4,
            hasNextPage: false,
            hasPreviousPage: true
        });
    });
});

describe('W06 Users API empty search results', () => {
    test('returns complete metadata when no users match the search', async () => {
        // Act
        const response = await adminAgent
            .get('/api/users')
            .query({
                q: 'zzzznonexistent'
            });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);

        expect(response.body.filters).toEqual({
            role: null,
            q: 'zzzznonexistent'
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });
});

describe('W06 Users API search authorization', () => {
    test('customer cannot find another customer through keyword search', async () => {
        // Act
        const response = await customerAgent
            .get('/api/users')
            .query({
                q: 'customer02'
            });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);

        expect(response.body.filters).toEqual({
            role: null,
            q: 'customer02'
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('customer can find their own account with accurate search metadata', async () => {
        // Arrange
        const customer = await User.findOne({
            username: 'customer01'
        }).lean();

        // Act
        const response = await customerAgent
            .get('/api/users')
            .query({
                q: 'customer01'
            });

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);

        expect(response.body.users[0]).toMatchObject({
            _id: customer._id.toString(),
            displayName: 'Customer 01',
            username: 'customer01',
            email: 'customer01@example.com',
            role: {
                name: 'customer'
            }
        });

        expect(response.body.filters).toEqual({
            role: null,
            q: 'customer01'
        });

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });
});

describe('W06 Users API search data privacy', () => {
    test('search results exclude private authentication data for administrators and customers', async () => {
        // Act
        const adminResponse = await adminAgent
            .get('/api/users')
            .query({
                role: 'customer',
                q: 'Customer',
                limit: 50
            });

        const customerResponse = await customerAgent
            .get('/api/users')
            .query({
                q: 'customer01'
            });

        // Assert
        expect(adminResponse.status).toBe(200);
        expect(customerResponse.status).toBe(200);

        expect(adminResponse.body.users).toHaveLength(20);
        expect(customerResponse.body.users).toHaveLength(1);

        for (const response of [
            adminResponse,
            customerResponse
        ]) {
            for (const user of response.body.users) {
                expect(user).not.toHaveProperty('passwordHash');
                expect(user).not.toHaveProperty('password');
            }
        }
    });
});