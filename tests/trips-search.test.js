import request from 'supertest';
import { describe, expect, test } from 'vitest';
import app from '../app.js';
import seedTrips from '../src/db/seeds/trips.json' with { type: 'json' };

const TOTAL_TRIPS = seedTrips.length;
const seedTripIds = seedTrips.map((trip) => trip.id);

const getTrips = (query = {}) => request(app).get('/api/trips').query(query);

describe('GET /api/trips pagination', () => {
  test('the default request returns the first 10 trips and the page details', async () => {
    const response = await getTrips();

    expect(response.status).toBe(200);
    expect(response.body.trips).toHaveLength(10);
    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 10,
      totalItems: TOTAL_TRIPS,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: false
    });
  });

  test('the last page holds only the trips that are left', async () => {
    const response = await getTrips({ page: 3 });

    expect(response.status).toBe(200);
    expect(response.body.trips).toHaveLength(1);
    expect(response.body.pagination).toEqual({
      page: 3,
      limit: 10,
      totalItems: TOTAL_TRIPS,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true
    });
  });

  test.each([
    { limit: 5, expectedTripCount: 5, expectedTotalPages: 5 },
    { limit: 50, expectedTripCount: TOTAL_TRIPS, expectedTotalPages: 1 }
  ])(
    'limit=$limit returns $expectedTripCount trips on $expectedTotalPages page(s)',
    async ({ limit, expectedTripCount, expectedTotalPages }) => {
      const response = await getTrips({ limit });

      expect(response.status).toBe(200);
      expect(response.body.trips).toHaveLength(expectedTripCount);
      expect(response.body.pagination.limit).toBe(limit);
      expect(response.body.pagination.totalPages).toBe(expectedTotalPages);
    }
  );

  test('all the pages together contain every seeded trip exactly once', async () => {
    const pageNumbers = [1, 2, 3];
    const responses = await Promise.all(pageNumbers.map((page) => getTrips({ page })));

    const returnedIds = responses.flatMap((response) =>
      response.body.trips.map((trip) => trip.id)
    );

    expect(returnedIds).toHaveLength(TOTAL_TRIPS);
    expect([...returnedIds].sort()).toEqual([...seedTripIds].sort());
  });
});

describe('GET /api/trips filters', () => {
  test.each([
    { region: 'central', expectedCount: 6 },
    { region: 'northern', expectedCount: 6 },
    { region: 'kansai', expectedCount: 6 },
    { region: 'hokkaido', expectedCount: 3 }
  ])('region=$region returns only its $expectedCount trips', async ({ region, expectedCount }) => {
    const response = await getTrips({ region, limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.trips).toHaveLength(expectedCount);
    expect(response.body.trips.every((trip) => trip.region === region)).toBe(true);
    expect(response.body.pagination.totalItems).toBe(expectedCount);
    expect(response.body.filters.region).toBe(region);
  });

  test.each([
    { season: 'spring', expectedCount: 3 },
    { season: 'summer', expectedCount: 6 },
    { season: 'autumn', expectedCount: 7 },
    { season: 'winter', expectedCount: 5 }
  ])('season=$season returns only its $expectedCount trips', async ({ season, expectedCount }) => {
    const response = await getTrips({ season, limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.trips).toHaveLength(expectedCount);
    expect(response.body.trips.every((trip) => trip.bestSeason === season)).toBe(true);
    expect(response.body.pagination.totalItems).toBe(expectedCount);
    expect(response.body.filters.season).toBe(season);
  });

  test('region and season together return only the trips that match both', async () => {
    const response = await getTrips({ region: 'central', season: 'autumn' });

    const returnedIds = response.body.trips.map((trip) => trip.id);

    expect(response.status).toBe(200);
    expect([...returnedIds].sort()).toEqual([
      'alpine-panorama',
      'gorge-explorer',
      'takayama-highlands'
    ]);
  });
});

describe('GET /api/trips keyword search', () => {
  test('part of a trip name finds the trip', async () => {
    const response = await getTrips({ q: 'alp' });

    const returnedIds = response.body.trips.map((trip) => trip.id);

    expect(response.status).toBe(200);
    expect(returnedIds).toContain('alpine-panorama');
  });

  test('the search ignores upper and lower case', async () => {
    const lowerCaseResponse = await getTrips({ q: 'alpine' });
    const upperCaseResponse = await getTrips({ q: 'ALPINE' });

    expect(upperCaseResponse.status).toBe(200);
    expect(upperCaseResponse.body.trips.length).toBeGreaterThan(0);
    expect(upperCaseResponse.body.trips).toEqual(lowerCaseResponse.body.trips);
  });

  test('a word that is only in the description still finds the trip', async () => {
    const response = await getTrips({ q: 'gorge' });

    const returnedIds = response.body.trips.map((trip) => trip.id);

    expect(response.status).toBe(200);
    expect([...returnedIds].sort()).toEqual(['gorge-explorer', 'romantic-gorge']);
  });
});

describe('GET /api/trips filters with pagination', () => {
  test('the page details describe the filtered trips, not all trips', async () => {
    const firstPageResponse = await getTrips({ region: 'kansai', limit: 4, page: 1 });
    const secondPageResponse = await getTrips({ region: 'kansai', limit: 4, page: 2 });

    const kansaiIds = seedTrips
      .filter((trip) => trip.region === 'kansai')
      .map((trip) => trip.id);
    const returnedIds = [...firstPageResponse.body.trips, ...secondPageResponse.body.trips]
      .map((trip) => trip.id);

    expect(secondPageResponse.status).toBe(200);
    expect(secondPageResponse.body.trips).toHaveLength(2);
    expect(secondPageResponse.body.pagination).toEqual({
      page: 2,
      limit: 4,
      totalItems: 6,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true
    });
    expect([...returnedIds].sort()).toEqual([...kansaiIds].sort());
  });

  test('a valid filter combination with no trips returns an empty list', async () => {
    const response = await getTrips({ region: 'hokkaido', season: 'spring' });

    expect(response.status).toBe(200);
    expect(response.body.trips).toEqual([]);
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

describe('GET /api/trips invalid filters', () => {
  test.each([
    { description: 'a region that does not exist', query: { region: 'mars' }, field: 'region' },
    { description: 'a season with the wrong case', query: { season: 'Autumn' }, field: 'season' },
    { description: 'an empty keyword', query: { q: '' }, field: 'q' }
  ])('$description gets 400 and names the field', async ({ query, field }) => {
    const response = await getTrips(query);

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })])
    );
  });
});
