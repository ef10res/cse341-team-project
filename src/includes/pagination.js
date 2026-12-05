const DEFAULT_PAGE = 1;
const MAX_PAGE = 1000000;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const parseWholeNumber = (rawValue, fieldName, defaultValue, maxValue) => {
    if (rawValue === undefined) {
        return { value: defaultValue };
    }
    if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue) || Number(rawValue) < 1 || Number(rawValue) > maxValue) {
        return { error: { field: fieldName, message: `${fieldName} must be a whole number between 1 and ${maxValue}` } };
    }

    return { value: Number(rawValue) };
};

export const parsePagination = (query) => {
    const pageResult = parseWholeNumber(query.page, 'page', DEFAULT_PAGE, MAX_PAGE);
    const limitResult = parseWholeNumber(query.limit, 'limit', DEFAULT_LIMIT, MAX_LIMIT);

    const errors = [pageResult.error, limitResult.error].filter(Boolean);

    return {
        page: pageResult.value,
        limit: limitResult.value,
        errors
    };
};