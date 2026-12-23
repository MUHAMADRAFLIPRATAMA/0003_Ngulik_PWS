const jwt = require("jsonwebtoken");
const { ApiError } = require("./errorHandler");

// Middleware ini hanya membaca identitas dari access token, bukan dari body.
function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
        return next(new ApiError(401, "Authorization token tidak ditemukan."));
    }

    const match = /^Bearer\s+(.+)$/i.exec(authHeader);

    if (!match) {
        return next(new ApiError(401, "Format token tidak valid."));
    }

    let decoded;

    try {
        decoded = jwt.verify(match[1], process.env.JWT_SECRET);
    } catch (error) {
        return next(new ApiError(401, "Token tidak valid atau telah kedaluwarsa."));
    }

    if (!decoded.id || !decoded.role) {
        return next(new ApiError(401, "Token tidak valid."));
    }

    req.user = {
        id: decoded.id,
        role: decoded.role
    };

    return next();
}

module.exports = authMiddleware;
