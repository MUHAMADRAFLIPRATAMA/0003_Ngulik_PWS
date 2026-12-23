const { ApiError } = require("./errorHandler");

// Digunakan setelah authMiddleware, contoh: roleMiddleware("klien").
// Array juga didukung: roleMiddleware(["klien", "penyedia"]).
function roleMiddleware(...allowedRoles) {
    const roles = allowedRoles.flat();

    return (req, res, next) => {
        if (!req.user) {
            return next(new ApiError(401, "Autentikasi diperlukan."));
        }

        if (!roles.includes(req.user.role)) {
            return next(new ApiError(403, "Role tidak diizinkan untuk endpoint ini."));
        }

        return next();
    };
}

module.exports = roleMiddleware;
