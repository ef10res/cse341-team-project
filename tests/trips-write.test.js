import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import Trip from '../src/models/schemas/trips.js';
import { createLoggedInAgent } from './helpers/auth.js';

const SEEDED_TRIP_COUNT = 21;

const newTrip = {
  id: 'hakone-lake-line',
  name: 'Hakone Lake Line',
  description: 'A gentle lakeside ride with views of Mount Fuji.',
  region: 'central',
  startStation: 'Odawara',
  endStation: 'Hakone-Yumoto',
  duration: '1h 30m',
  distance: 45,
  highlights: ['Lake views', 'Hot springs'],
  bestSeason: 'autumn',
  operatingMonths: [4, 5, 6, 9, 10, 11],
  imageUrl: '/images/routes/alpine-panorama.webp'
};

const tripsCollection = () => getDb().collection('trips');

beforeEach(async () => {
  await Trip.createIndexes();
});

describe('POST /api/trips', () => {
  test('an admin creates a trip and it is saved in the database', async () => {
    const adminAgent = await createLoggedInAgent('admin');

    const response = await adminAgent.post('/api/trips').send(newTrip);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject(newTrip);

    const savedTrip = await tripsCollection().findOne({ id: newTrip.id });
    expect(savedTrip).toMatchObject(newTrip);
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT + 1);
  });

  test('a visitor who is not logged in gets 401 and nothing is saved', async () => {
    const response = await request(app).post('/api/trips').send(newTrip);

    expect(response.status).toBe(401);
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });

  test('a customer gets 403 and nothing is saved', async () => {
    const customerAgent = await createLoggedInAgent('customer');

    const response = await customerAgent.post('/api/trips').send(newTrip);

    expect(response.status).toBe(403);
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });

  test('a trip without a name gets 400 and nothing is saved', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const { name, ...tripWithoutName } = newTrip;

    const response = await adminAgent.post('/api/trips').send(tripWithoutName);

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'name' })])
    );
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });

  test('a trip with an id that already exists gets 409 and nothing is saved', async () => {
    const adminAgent = await createLoggedInAgent('admin');

    const response = await adminAgent
      .post('/api/trips')
      .send({ ...newTrip, id: 'alpine-panorama' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: 'A trip with that id already exists' });
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });
});

describe('PATCH /api/trips/:id', () => {
  const findTrip = (id) => tripsCollection().findOne({ id });

  test('an admin updates some fields and the change is saved in the database', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const originalTrip = await findTrip('alpine-panorama');
    const updates = { name: 'Alpine Panorama Deluxe', distance: 99 };

    const response = await adminAgent.patch('/api/trips/alpine-panorama').send(updates);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject(updates);

    const savedTrip = await findTrip('alpine-panorama');
    expect(savedTrip).toMatchObject(updates);
    expect(savedTrip.region).toBe(originalTrip.region);
    expect(savedTrip.description).toBe(originalTrip.description);
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });

  test('a visitor who is not logged in gets 401 and the trip is unchanged', async () => {
    const originalTrip = await findTrip('alpine-panorama');

    const response = await request(app)
      .patch('/api/trips/alpine-panorama')
      .send({ name: 'Hacked Name' });

    expect(response.status).toBe(401);
    expect(await findTrip('alpine-panorama')).toEqual(originalTrip);
  });

  test('a customer gets 403 and the trip is unchanged', async () => {
    const customerAgent = await createLoggedInAgent('customer');
    const originalTrip = await findTrip('alpine-panorama');

    const response = await customerAgent
      .patch('/api/trips/alpine-panorama')
      .send({ name: 'Hacked Name' });

    expect(response.status).toBe(403);
    expect(await findTrip('alpine-panorama')).toEqual(originalTrip);
  });

  test('an empty body gets 400 and the trip is unchanged', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const originalTrip = await findTrip('alpine-panorama');

    const response = await adminAgent.patch('/api/trips/alpine-panorama').send({});

    expect(response.status).toBe(400);
    expect(await findTrip('alpine-panorama')).toEqual(originalTrip);
  });

  test('trying to change the id gets 400 and the trip is unchanged', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const originalTrip = await findTrip('alpine-panorama');

    const response = await adminAgent
      .patch('/api/trips/alpine-panorama')
      .send({ id: 'renamed-trip' });

    expect(response.status).toBe(400);
    expect(await findTrip('alpine-panorama')).toEqual(originalTrip);
    expect(await findTrip('renamed-trip')).toBeNull();
  });

  test('a region outside the allowed list gets 400 and the trip is unchanged', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const originalTrip = await findTrip('alpine-panorama');

    const response = await adminAgent
      .patch('/api/trips/alpine-panorama')
      .send({ region: 'mars' });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'region' })])
    );
    expect(await findTrip('alpine-panorama')).toEqual(originalTrip);
  });

  test('a distance that is not a number gets 400 and the trip is unchanged', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const originalTrip = await findTrip('alpine-panorama');

    const response = await adminAgent
      .patch('/api/trips/alpine-panorama')
      .send({ distance: 'far' });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'distance' })])
    );
    expect(await findTrip('alpine-panorama')).toEqual(originalTrip);
  });

  test('an unknown trip id gets 404 and nothing is created', async () => {
    const adminAgent = await createLoggedInAgent('admin');

    const response = await adminAgent
      .patch('/api/trips/does-not-exist')
      .send({ name: 'Ghost Trip' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: 'Trip not found' });
    expect(await findTrip('does-not-exist')).toBeNull();
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });
});

describe('DELETE /api/trips/:id', () => {
  const findTrip = (id) => tripsCollection().findOne({ id });
  const countSchedulesForTrip = (tripId) =>
    getDb().collection('schedules').countDocuments({ tripId });

  test('an admin deletes a trip with no schedules and it is removed from the database', async () => {
    const adminAgent = await createLoggedInAgent('admin');

    const response = await adminAgent.delete('/api/trips/kyoto-temple-circuit');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(await findTrip('kyoto-temple-circuit')).toBeNull();
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT - 1);
  });

  test('deleting the same trip twice gets 204 and then 404', async () => {
    const adminAgent = await createLoggedInAgent('admin');

    const firstResponse = await adminAgent.delete('/api/trips/kyoto-temple-circuit');
    const secondResponse = await adminAgent.delete('/api/trips/kyoto-temple-circuit');

    expect(firstResponse.status).toBe(204);
    expect(secondResponse.status).toBe(404);
    expect(secondResponse.body).toEqual({ message: 'Trip not found' });
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT - 1);
  });

  test('a trip that still has schedules gets 409 and trip and schedules are kept', async () => {
    const adminAgent = await createLoggedInAgent('admin');
    const schedulesBefore = await countSchedulesForTrip('romantic-gorge');

    const response = await adminAgent.delete('/api/trips/romantic-gorge');

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      message: 'This trip still has schedules. Remove them first.'
    });
    expect(schedulesBefore).toBeGreaterThan(0);
    expect(await findTrip('romantic-gorge')).not.toBeNull();
    expect(await countSchedulesForTrip('romantic-gorge')).toBe(schedulesBefore);
  });

  test('an unknown trip id gets 404 and no trip is deleted', async () => {
    const adminAgent = await createLoggedInAgent('admin');

    const response = await adminAgent.delete('/api/trips/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: 'Trip not found' });
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT);
  });

  test('a visitor who is not logged in gets 401 and the trip is kept', async () => {
    const response = await request(app).delete('/api/trips/kyoto-temple-circuit');

    expect(response.status).toBe(401);
    expect(await findTrip('kyoto-temple-circuit')).not.toBeNull();
  });

  test('a customer gets 403 and the trip is kept', async () => {
    const customerAgent = await createLoggedInAgent('customer');

    const response = await customerAgent.delete('/api/trips/kyoto-temple-circuit');

    expect(response.status).toBe(403);
    expect(await findTrip('kyoto-temple-circuit')).not.toBeNull();
  });
});
