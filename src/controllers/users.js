import {
    getPaginatedUsers,
    findUserById,
    updateUserById,
    deleteUserById,
    findRoleByName
} from '../models/users.js';

import mongoose from 'mongoose';
import { parsePagination } from '../includes/pagination.js';

import {
    parseUserFilters,
    buildUserFilter
} from '../includes/user-filters.js';

export async function getAllUsers(req, res) {
    try {
        const {
            page,
            limit,
            errors: paginationErrors
        } = parsePagination(req.query);

        const {
            filters,
            errors: filterErrors
        } = parseUserFilters(req.query);

        const errors = [...paginationErrors, ...filterErrors];

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const skip = (page - 1) * limit;

        const filter = buildUserFilter(filters);

        if (req.user.role !== 'admin') {
            filter._id = req.user.id;
        }

        if (filters.role !== null) {
            const role = await findRoleByName(filters.role);

            filter.role = role ? role._id : { $in: [] };
        }

        const { users, totalItems } = await getPaginatedUsers({
            filter,
            skip,
            limit
        });

        const totalPages = Math.ceil(totalItems / limit);

        return res.status(200).json({
            users,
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
    } catch (error) {
        console.error('Error fetching users:', error);

        return res.status(500).json({
            message: 'Failed to fetch users'
        });
    }
}

export const listUsersPage = (req, res) => {
    return res.render('users', { title: 'User Admin' });
};

export async function getUserById(req, res) {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: 'Invalid user ID'
            });
        }

        if (
            req.user.role !== 'admin' &&
            String(req.user.id) !== id.toLowerCase()
        ) {
            return res.status(403).json({
                message: 'You do not have permission.'
            });
        }

        const user = await findUserById(id);

        if (!user) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        return res.status(200).json({ user });

    } catch (error) {
        console.error('Error fetching user:', error);

        return res.status(500).json({
            message: 'Failed to fetch user'
        });
    }
}

export async function updateUser(req, res) {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: 'Invalid user ID'
            });
        }

        if (
            req.user.role !== 'admin' &&
            String(req.user.id) !== id.toLowerCase()
        ) {
            return res.status(403).json({
                message: 'You do not have permission.'
            });
        }

        const allowedFields = [
            'displayName',
            'username',
            'email'
        ];

        const body = req.body;

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                message: 'Invalid update data'
            });
        }

        const fields = Object.keys(body);

        if (
            fields.length === 0 ||
            fields.some(field => !allowedFields.includes(field))
        ) {
            return res.status(400).json({
                message: 'Invalid update fields'
            });
        }

        const updates = {};

        for (const field of fields) {
            if (
                typeof body[field] !== 'string' ||
                body[field].trim() === ''
            ) {
                return res.status(400).json({
                    message: `Invalid ${field}`
                });
            }

            updates[field] = body[field].trim();
        }

        const user = await updateUserById(id, updates);

        if (!user) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        return res.status(200).json({ user });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: 'That email or username is already registered.'
            });
        }

        if (error.name === 'ValidationError') {
            return res.status(400).json({
                message: 'Invalid update data'
            });
        }

        console.error('Error updating user:', error);

        return res.status(500).json({
            message: 'Failed to update user'
        });
    }
}

export async function deleteUser(req, res) {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                message: 'Invalid user ID'
            });
        }

        if (req.user.role !== 'admin') {
            return res.status(403).json({
                message: 'You do not have permission.'
            });
        }

        const user = await findUserById(id);

        if (!user) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        if (user.role.name === 'admin') {
            return res.status(403).json({
                message: 'Administrator accounts cannot be deleted.'
            });
        }

        const deletedUser = await deleteUserById(id);

        if (!deletedUser) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        return res.status(204).send();

    } catch (error) {
        console.error('Error deleting user:', error);

        return res.status(500).json({
            message: 'Failed to delete user'
        });
    }
}