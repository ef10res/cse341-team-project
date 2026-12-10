const MAX_SEARCH_LENGTH = 100;
const ALLOWED_ROLES = ['admin', 'customer'];

const parseSearchText = (rawValue) => {
    if (rawValue === undefined) {
        return { value: null };
    }

    if (typeof rawValue !== 'string') {
        return {
            error: {
                field: 'q',
                message: 'q must be a single text value'
            }
        };
    }

    const trimmedValue = rawValue.trim();

    if (trimmedValue.length < 1 ||
        trimmedValue.length > MAX_SEARCH_LENGTH) {
        return {
            error: {
                field: 'q',
                message: `q must be between 1 and ${MAX_SEARCH_LENGTH} characters`
            }
        };
    }

    return { value: trimmedValue };
};

const parseRole = (rawValue) => {
    if (rawValue === undefined) {
        return { value: null };
    }

    if (typeof rawValue !== 'string' ||
        !ALLOWED_ROLES.includes(rawValue)) {
        return {
            error: {
                field: 'role',
                message: `role must be one of: ${ALLOWED_ROLES.join(', ')}`
            }
        };
    }

    return { value: rawValue };
};

export const parseUserFilters = (query) => {
    const roleResult = parseRole(query.role);
    const searchResult = parseSearchText(query.q);

    const errors = [
        roleResult.error,
        searchResult.error
    ].filter(Boolean);

    return {
        filters: {
            role: roleResult.value,
            q: searchResult.value
        },
        errors
    };
};

export const buildUserFilter = ({ q }) => {
    const userFilter = {};

    if (q !== null) {
        userFilter.$text = {
            $search: q
        };
    }

    return userFilter;
};