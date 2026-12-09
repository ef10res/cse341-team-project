// src/controllers/trips.js

import {
    getTripById as findTripById,
    getPaginatedTrips as findPaginatedTrips,
    getTripFilterOptions as findTripFilterOptions,
    createTrip as insertTrip
} from '../models/trips.js';
import { parsePagination } from '../includes/pagination.js';
import { parseTripFilters, buildTripFilter } from '../includes/trip-filters.js';
import {
    CREATABLE_FIELDS,
    isPlainObject,
    buildUnknownFieldErrors,
    formatValidationErrors
} from '../includes/trip-writes.js';

export async function getAllTrips(req, res) {
    try {
        const { page, limit, errors: paginationErrors } = parsePagination(req.query);
        const { filters, errors: filterErrors } = parseTripFilters(req.query, findTripFilterOptions());
        const errors = [...paginationErrors, ...filterErrors];

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }
        const skip = (page - 1) * limit;
        const tripFilter = buildTripFilter(filters);
        const { trips, totalItems } = await findPaginatedTrips({ filter: tripFilter, skip, limit });
        const totalPages = Math.ceil(totalItems / limit);

        return res.status(200).json({
            trips,
            filters,
            pagination: {
                page,
                limit,
                totalItems,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1
            }
        });
    }
    catch (error) {
        console.error('Error fetching trips:', error);

        return res.status(500).json({
            message: 'Failed to fetch trips',
        });
    }
}

export async function getTripById(req, res) {
  try {
    const { id } = req.params;

    const trip = await findTripById(id);

    if (!trip) {
      return res.status(404).json({
        message: 'Trip not found',
      });
    }

    return res.status(200).json(trip);
  }
    catch (error) {
      console.error('Error fetching trip:', error);

      return res.status(500).json({
          message: 'Failed to fetch trip',
      });
    }
}

export const listTripsPage = (req, res) => {
    const { regions, seasons } = findTripFilterOptions();
    
    return res.render('trips/list', { title: 'Trips', regions, seasons });

};

export const tripDetailsPage = async (req, res, next) => {
    const { tripId } = req.params;

    try {
        const details = await findTripById(tripId);

        if (!details) {
            const notFoundError = new Error('Trip not found');
            notFoundError.status = 404;
            return next(notFoundError);
        }

        return res.render('trips/details', { title: 'Trip Details', details });
    } catch (error) {
        console.error('Error fetching trip details:', error);
        return next(error);
    }
};

export async function addTrip(req, res) {
    try {
        if (!isPlainObject(req.body)) {
            return res.status(400).json({
                errors: [{ field: 'body', message: 'Send the trip as a JSON object' }]
            });
        }

        const unknownFieldErrors = buildUnknownFieldErrors(req.body, CREATABLE_FIELDS);

        if (unknownFieldErrors.length > 0) {
            return res.status(400).json({ errors: unknownFieldErrors });
        }

        const createdTrip = await insertTrip(req.body);

        return res.status(201).json(createdTrip);
    }
    catch (error) {
        if (error.name === 'ValidationError') {
            return res.status(400).json({ errors: formatValidationErrors(error) });
        }
        if (error.code === 11000) {
            return res.status(409).json({ message: 'A trip with that id already exists' });
        }

        console.error('Error creating trip:', error);

        return res.status(500).json({ message: 'Failed to create trip' });
    }
}
