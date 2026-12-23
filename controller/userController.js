const crypto = require("crypto");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");

const User = db.User;
const RefreshToken = db.RefreshToken;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ["klien", "penyedia"];
const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

function hashRefreshToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

function refreshTokenExpiresAt() {
    const value = process.env.JWT_REFRESH_EXPIRES || "7d";
    const match = /^(\d+)([smhd])$/.exec(value);
    const units = {
        s: 1000,
        m: 60 * 1000,
        h: 60 * 60 * 1000,
        d: 24 * 60 * 60 * 1000
    };
    const ttl = match
        ? Number(match[1]) * units[match[2]]
        : DEFAULT_REFRESH_TTL_MS;

    return new Date(Date.now() + ttl);
}

function signAccessToken(user) {
    return jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES || "15m" }
    );
}

// Token refresh yang dikirim ke client adalah token acak; hanya hash-nya disimpan.
async function createAuthTokens(user, transaction) {
    const refreshToken = crypto.randomBytes(48).toString("base64url");

    await RefreshToken.create({
        user_id: user.id,
        hash: hashRefreshToken(refreshToken),
        expires_at: refreshTokenExpiresAt()
    }, { transaction });

    return {
        accessToken: signAccessToken(user),
        refreshToken
    };
}

function readRefreshToken(body) {
    const { refreshToken } = body || {};

    if (typeof refreshToken !== "string" || !refreshToken) {
        throw new ApiError(400, "Refresh token wajib diisi.");
    }

    return refreshToken;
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

    const tokens = await createAuthTokens(user);

    return res.status(200).json({
        message: "Login berhasil.",
        ...tokens,
        user: userResponse(user)
    });
}

async function refresh(req, res) {
    const refreshToken = readRefreshToken(req.body);
    const hash = hashRefreshToken(refreshToken);

    // Rotasi dilakukan dalam transaction agar token lama tidak bisa dipakai dua kali.
    const result = await db.sequelize.transaction(async (transaction) => {
        const storedToken = await RefreshToken.findOne({
            where: { hash },
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (!storedToken) {
            throw new ApiError(401, "Refresh token tidak valid atau telah kedaluwarsa.");
        }

        const expiresAt = new Date(storedToken.expires_at).getTime();

        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            throw new ApiError(401, "Refresh token tidak valid atau telah kedaluwarsa.");
        }

        const user = await User.findByPk(storedToken.user_id, { transaction });

        if (!user) {
            throw new ApiError(401, "Refresh token tidak valid atau telah kedaluwarsa.");
        }

        await storedToken.destroy({ transaction });
        const tokens = await createAuthTokens(user, transaction);

        return { tokens, user };
    });

    return res.status(200).json({
        message: "Token berhasil diperbarui.",
        ...result.tokens,
        user: userResponse(result.user)
    });
}

async function logout(req, res) {
    const refreshToken = readRefreshToken(req.body);

    // Logout idempotent: token yang sudah tidak ada tetap menghasilkan logout berhasil.
    await RefreshToken.destroy({
        where: { hash: hashRefreshToken(refreshToken) }
    });

    return res.status(200).json({
        message: "Logout berhasil."
    });
}

module.exports = {
    register,
    login,
    refresh,
    logout
};
