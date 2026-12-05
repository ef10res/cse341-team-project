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
      filters: { region: null, season: null, q: null },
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

describe('GET /api/trips filters', () => {
  test('without filters, every trip is available and filters are null', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.body.filters).toEqual({ region: null, season: null, q: null });
    expect(response.body.pagination.totalItems).toBe(21);
  });

  test('filters by region', async () => {
    const response = await request(app).get('/api/trips?region=kansai');

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(6);
    expect(response.body.trips.every((item) => item.region === 'kansai')).toBe(true);
    expect(response.body.filters).toEqual({ region: 'kansai', season: null, q: null });
  });

  test('filters by season using the bestSeason field', async () => {
    const response = await request(app).get('/api/trips?season=autumn');

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(7);
    expect(response.body.trips.every((item) => item.bestSeason === 'autumn')).toBe(true);
  });

  test('combines region and season', async () => {
    const response = await request(app).get('/api/trips?region=kansai&season=autumn');

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(2);
    expect(
      response.body.trips.every((item) => item.region === 'kansai' && item.bestSeason === 'autumn')
    ).toBe(true);
  });

  test('keyword search matches the trip name, ignoring case', async () => {
    const response = await request(app).get('/api/trips?q=ALPINE');

    expect(response.status).toBe(200);
    expect(response.body.trips.map((item) => item.id)).toEqual(['alpine-panorama']);
    expect(response.body.filters.q).toBe('ALPINE');
  });

  test('keyword search also matches the description', async () => {
    const response = await request(app).get('/api/trips?q=gorge');
    const ids = response.body.trips.map((item) => item.id);

    expect(response.status).toBe(200);
    // romantic-gorge has no "gorge" in its name, so this match comes from the description
    expect(ids).toContain('romantic-gorge');
    expect(ids).toContain('gorge-explorer');
  });

  test('keyword is trimmed before searching', async () => {
    const response = await request(app).get('/api/trips?q=%20alpine%20');

    expect(response.status).toBe(200);
    expect(response.body.filters.q).toBe('alpine');
    expect(response.body.pagination.totalItems).toBe(1);
  });

  test('filtered results are still paginated with the filtered total', async () => {
    const response = await request(app).get('/api/trips?region=kansai&limit=2&page=2');

    expect(response.status).toBe(200);
    expect(response.body.trips).toHaveLength(2);
    expect(response.body.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 6,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true
    });
  });

  test('no matches returns 200 with an empty list and zero totals', async () => {
    const response = await request(app).get('/api/trips?q=zzzzzz');

    expect(response.status).toBe(200);
    expect(response.body.trips).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(0);
    expect(response.body.pagination.totalPages).toBe(0);
  });

  test.each([
    ['q=('],
    ['q=.*'],
    ['q=%5Bunclosed']
  ])('regex characters are searched as plain text for ?%s', async (queryString) => {
    const response = await request(app).get(`/api/trips?${queryString}`);

    expect(response.status).toBe(200);
    expect(response.body.trips).toEqual([]);
  });

  test.each([
    ['season=Autumn', 'season'],
    ['season=monsoon', 'season'],
    ['season=all', 'season'],
    ['season=', 'season'],
    ['season=autumn&season=winter', 'season'],
    ['region=mars', 'region'],
    ['region=Kansai', 'region'],
    ['q=', 'q'],
    ['q=%20%20%20', 'q'],
    [`q=${'a'.repeat(101)}`, 'q']
  ])('returns 400 for ?%s', async (queryString, field) => {
    const response = await request(app).get(`/api/trips?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.errors[0].field).toBe(field);
  });

  test('reports every invalid parameter together in one 400', async () => {
    const response = await request(app).get('/api/trips?page=0&region=mars&season=all');
    const fields = response.body.errors.map((error) => error.field);

    expect(response.status).toBe(400);
    expect(fields).toEqual(['page', 'region', 'season']);
  });

  test('a 400 for a bad filter does not touch the database', async () => {
    const findSpy = vi.spyOn(trip, 'find');

    await request(app).get('/api/trips?season=all');

    expect(findSpy).not.toHaveBeenCalled();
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
