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
    const { nama, email, password, role } = req.body || {};

    if (!nama || !email || !password || !role) {
        throw new ApiError(400, "Nama, email, password, dan role wajib diisi.");
    }

    if (typeof nama !== "string" || !nama.trim()) {
        throw new ApiError(400, "Nama wajib diisi.");
    }

    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
        throw new ApiError(400, "Format email tidak valid.");
    }

    if (typeof password !== "string" || password.length < 8) {
        throw new ApiError(400, "Password minimal 8 karakter.");
    }

    if (typeof role !== "string" || !ROLES.includes(role)) {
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

    const user = await User.create({
        nama: String(nama).trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role
    });

    return res.status(201).json({
        message: "Registrasi berhasil.",
        data: userResponse(user)
    });
}

async function login(req, res) {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
        throw new ApiError(400, "Email dan password wajib diisi.");
    }

    const user = await User.findOne({
        where: { email: normalizeEmail(email) }
    });

    // Pesan yang sama untuk email tidak ditemukan dan password salah,
    // agar tidak bocor informasi akun mana yang terdaftar.
    if (!user) {
        throw new ApiError(401, "Email atau password salah.");
    }

    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
        throw new ApiError(401, "Email atau password salah.");
    }

    // Identitas dan role diambil dari database, bukan dari body request.
    const token = jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES || "15m" }
    );

    return res.status(200).json({
        message: "Login berhasil.",
        token,
        user: userResponse(user)
    });
}

module.exports = {
    register,
    login
};
