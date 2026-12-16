const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");

const User = db.User;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ["klien", "penyedia"];

function normalizeEmail(email) {
    return String(email).trim().toLowerCase();
}

// Bentuk response user secara eksplisit agar password/hash tidak pernah ikut.
function userResponse(user) {
    return {
        id: user.id,
        nama: user.nama,
        email: user.email,
        role: user.role
    };
}

async function register(req, res) {
    const { nama, email, password, role } = req.body;

    if (!nama || !email || !password || !role) {
        throw new ApiError(400, "Nama, email, password, dan role wajib diisi.");
    }

    if (!EMAIL_REGEX.test(email)) {
        throw new ApiError(400, "Format email tidak valid.");
    }

    if (String(password).length < 8) {
        throw new ApiError(400, "Password minimal 8 karakter.");
    }

    if (!ROLES.includes(role)) {
        throw new ApiError(400, "Role harus berupa 'klien' atau 'penyedia'.");
    }

    const normalizedEmail = normalizeEmail(email);

    const existingUser = await User.findOne({
        where: { email: normalizedEmail }
    });

    if (existingUser) {
        throw new ApiError(409, "Email sudah terdaftar.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
