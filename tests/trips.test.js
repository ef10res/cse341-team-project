import { afterEach, describe, expect, test, vi } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import trip from '../src/models/schemas/trips.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/trips', () => {
  test('returns the trips from the starter data', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.body.trips).toHaveLength(10);
    expect(response.body.pagination.totalItems).toBe(21);
  });

  test('returns 200 with an empty list when there are no trips', async () => {
    await getDb().collection('trips').deleteMany({});

    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      trips: [],
      pagination: {
        page: 1,
        limit: 10,
        totalItems: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false
      }
    });
  });

  test('returns 500 with a safe message when the database fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(trip, 'countDocuments').mockRejectedValue(new Error('database is down'));

    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: 'Failed to fetch trips' });
  });
});

describe('GET /api/trips pagination', () => {
  test('page 2 returns different trips than page 1', async () => {
    const firstPage = await request(app).get('/api/trips?limit=2&page=1');
    const secondPage = await request(app).get('/api/trips?limit=2&page=2');

    const firstIds = firstPage.body.trips.map((item) => item.id);
    const secondIds = secondPage.body.trips.map((item) => item.id);

    expect(firstPage.status).toBe(200);
    expect(secondPage.status).toBe(200);
    expect(firstIds).toHaveLength(2);
    expect(secondIds).toHaveLength(2);
    expect(secondIds.filter((id) => firstIds.includes(id))).toEqual([]);
  });

  test.each([
    ['page=0', 'page'],
    ['page=abc', 'page'],
    ['page=1.5', 'page'],
    ['page=', 'page'],
    ['limit=0', 'limit'],
    ['limit=51', 'limit'],
    ['limit=abc', 'limit']
  ])('returns 400 for ?%s', async (queryString, field) => {
    const response = await request(app).get(`/api/trips?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.errors[0].field).toBe(field);
  });

  test('a page past the end returns 200 with an empty list', async () => {
    const response = await request(app).get('/api/trips?page=999');

    expect(response.status).toBe(200);
    expect(response.body.trips).toEqual([]);
    expect(response.body.pagination.hasNextPage).toBe(false);
    expect(response.body.pagination.hasPreviousPage).toBe(true);
  });
});

describe('GET /api/trips/:id', () => {
  test('returns one trip', async () => {
    const response = await request(app).get('/api/trips/alpine-panorama');

    expect(response.status).toBe(200);
    expect(response.body.id).toBe('alpine-panorama');
  });

  test('returns 404 for an unknown id', async () => {
    const response = await request(app).get('/api/trips/xyz');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: 'Trip not found' });
  });
});
