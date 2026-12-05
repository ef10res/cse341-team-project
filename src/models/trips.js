// src/models/trips.js
import trip from './schemas/trips.js';

export async function getAllTrips() {
    return trip.find({}).lean();
}

export async function getTripById(id) {
    return trip.findOne({ id }).lean();
}

export const getPaginatedTrips = async ({ filter, skip, limit }) => {
    const [trips, totalItems] = await Promise.all([
        trip.find(filter).sort({ name: 1, id: 1 }).skip(skip).limit(limit).lean(),
        trip.countDocuments(filter)
    ]);

    return { trips, totalItems };
};

export const getTripFilterOptions = () => {
    return {
        regions: trip.schema.path('region').enumValues,
        seasons: trip.schema.path('bestSeason').enumValues
    };
};