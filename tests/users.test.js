import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../src/models/schemas/users.js';
import Role from '../src/models/schemas/roles.js';

let adminAgent;
let customerAgent;

beforeEach(async () => {
    await User.createIndexes();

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
