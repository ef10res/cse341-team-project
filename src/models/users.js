import User from './schemas/users.js';
import bcrypt from 'bcrypt';
import Role from './schemas/roles.js';


export const findUserByEmail = async (email) => {
    return User.findOne({ email }).populate('role');
};

export const verifyPassword = async (password, passwordHash) => {
    return bcrypt.compare(password, passwordHash);
};

export const createUser = async ({ displayName, username, email, password })=> {
    const customerRole = await Role.findOne({ name: 'customer' });

    if (!customerRole) {
        throw new Error('Customer role not found. Run npm run db:import to seed the roles.');
    };

    const passwordHash = await bcrypt.hash(password, 12);

    const newUser = await User.create({
        displayName,
        username,
        email,
        passwordHash,
        role: customerRole._id
    });

    return newUser._id.toString();
}

export const getPaginatedUsers = async ({ filter, skip, limit }) => {
    const [users, totalItems] = await Promise.all([
        User.find(filter)
            .select('-passwordHash')
            .populate('role')
            .sort({ username: 1, _id: 1 })
            .skip(skip)
            .limit(limit)
            .lean(),
        User.countDocuments(filter)
    ]);

    return { users, totalItems };
};

export const findUserById = async (id) => {
    return User.findById(id)
        .select('-passwordHash')
        .populate('role')
        .lean();
};

export const updateUserById = async (id, updates) => {
    return User.findByIdAndUpdate(
        id,
        { $set: updates },
        {
            returnDocument: 'after',
            runValidators: true
        }
    )
        .select('-passwordHash')
        .populate('role')
        .lean();
};

export const deleteUserById = async (id) => {
    return User.findByIdAndDelete(id);
};

export const findRoleByName = async (roleName) => {
    return Role.findOne({ name: roleName }).lean();
};