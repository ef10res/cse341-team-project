export const CREATABLE_FIELDS = [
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

export const UPDATABLE_FIELDS = CREATABLE_FIELDS.filter((field) => field !== 'id');

export const isPlainObject = (value) => {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
};

export const buildUnknownFieldErrors = (body, allowedFields) => {
    return Object.keys(body)
        .filter((field) => !allowedFields.includes(field))
        .map((field) => ({ field, message: `${field} is not an allowed field` }));
};

export const formatValidationErrors = (validationError) => {
    return Object.values(validationError.errors).map((fieldError) => ({
        field: fieldError.path,
        message: fieldError.message
    }));
};
