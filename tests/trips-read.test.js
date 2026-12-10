import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import seedTrips from '../src/db/seeds/trips.json' with { type: 'json' };

const tripFields = [
  'id',
  'name',
  'description',
  'region',
  'startStation',
  'endStation',
  'duration',
  'distance',
  'highlights',
  'bestSeason',
  'operatingMonths',
  'imageUrl'
];

const pickTripFields = (trip) => {
  return Object.fromEntries(tripFields.map((field) => [field, trip[field]]));
};

describe('GET /api/trips (read)', () => {
  test('returns 200 and JSON with trips, filters and pagination', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toHaveProperty('trips');
    expect(response.body).toHaveProperty('filters');
    expect(response.body).toHaveProperty('pagination');
  });

  test('returns the first 10 of the seeded trips, sorted by name', async () => {
    const expectedNames = seedTrips
      .map((seedTrip) => seedTrip.name)
      .sort()
      .slice(0, 10);

    const response = await request(app).get('/api/trips');
    const returnedNames = response.body.trips.map((trip) => trip.name);

    expect(response.body.pagination.totalItems).toBe(seedTrips.length);
    expect(returnedNames).toEqual(expectedNames);
  });

  test('every listed trip has the important fields', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.body.trips).toHaveLength(10);

    response.body.trips.forEach((trip) => {
      expect(trip).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          region: expect.any(String),
          bestSeason: expect.any(String)
        })
      );
    });
  });

  test('includes known seeded trips by id on the first page', async () => {
    const response = await request(app).get('/api/trips');
    const returnedIds = response.body.trips.map((trip) => trip.id);

    expect(returnedIds).toContain('alpine-panorama');
    expect(returnedIds).toContain('coastal-breeze');
  });
});

describe('GET /api/trips/:id (read)', () => {
  test.each(['alpine-panorama', 'winter-wetlands'])(
    'returns the full seeded trip for %s',
    async (tripId) => {
      const seedTrip = seedTrips.find((trip) => trip.id === tripId);

      const response = await request(app).get(`/api/trips/${tripId}`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('application/json');
      expect(pickTripFields(response.body)).toEqual(pickTripFields(seedTrip));
    }
  );

  test('returns 404 with a message for an unknown id', async () => {
    const response = await request(app).get('/api/trips/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: 'Trip not found' });
  });

  test('trip ids are case-sensitive', async () => {
    const response = await request(app).get('/api/trips/ALPINE-PANORAMA');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: 'Trip not found' });
  });
});
