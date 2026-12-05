// src/controllers/trips.js

import {
    getTripById as findTripById,
    getPaginatedTrips as findPaginatedTrips,
    getTripFilterOptions as findTripFilterOptions
} from '../models/trips.js';
import { parsePagination } from '../includes/pagination.js';
import { parseTripFilters, buildTripFilter } from '../includes/trip-filters.js';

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