const MAX_SEARCH_LENGTH = 100;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseSearchText = (rawValue) => {
    if (rawValue === undefined) {
        return { value: null };
    }
    if (typeof rawValue !== 'string') {
        return { error: { field: 'q', message: 'q must be a single text value' } };
    }
    const trimmedValue = rawValue.trim();
    if (trimmedValue.length < 1 || trimmedValue.length > MAX_SEARCH_LENGTH) {
        return { error: { field: 'q', message: `q must be between 1 and ${MAX_SEARCH_LENGTH} characters` } };
    }
    return { value: trimmedValue };
};

const parseAllowedValue = (rawValue, fieldName, allowedValues) => {
    if (rawValue === undefined) {
        return { value: null };
    }
    /*catches the repeated-param case *//*case-sensitive allowlist check*/
    if (typeof rawValue !== 'string' || !allowedValues.includes(rawValue))  {
        return {
            error: {
                field: fieldName,
                message: `${fieldName} must be one of: ${allowedValues.join(', ')}`
            }
        };
    }
    return { value: rawValue };
};

export const parseTripFilters = (query, { regions, seasons }) => {
    const regionResult = parseAllowedValue(query.region, 'region', regions);
    const seasonResult = parseAllowedValue(query.season, 'season', seasons);
    const searchResult = parseSearchText(query.q);
    const errors = [regionResult.error, seasonResult.error, searchResult.error].filter(Boolean);
    return {
        filters: {
            region: regionResult.value,
            season: seasonResult.value,
            q: searchResult.value
        },
        errors
    };
};

export const buildTripFilter = ({ region, season, q }) => {
    const tripFilter = {};

    if (region !== null) {
        tripFilter.region = region;
    }
    if (season !== null) {
        tripFilter.bestSeason = season;
    }
    if (q !== null) {
        const pattern = escapeRegex(q);
        tripFilter.$or = [
            { name: { $regex: pattern, $options: 'i' } },
            { description: { $regex: pattern, $options: 'i' } }
        ];
    }

    return tripFilter;
};