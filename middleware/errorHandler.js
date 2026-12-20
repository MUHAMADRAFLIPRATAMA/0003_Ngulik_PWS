// Error teroperasional dengan status HTTP eksplisit.
// Dipakai controller untuk melempar error yang sudah diketahui (400, 401, 409, dst.).
class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// Error handler terpusat. Di Express 5, error yang dilempar dari controller
// async otomatis diteruskan ke middleware ini.
function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    // Email duplikat dari constraint database -> 409.
    if (err.name === "SequelizeUniqueConstraintError") {
        return res.status(409).json({
            message: "Data sudah terdaftar."
        });
    }

    // Validasi model Sequelize gagal -> 400.
    if (err.name === "SequelizeValidationError") {
        return res.status(400).json({
            message: "Validasi data gagal."
        });
    }

    const status = err.status || 500;

    // Error 500: jangan kirim err.message mentah ke client.
    if (status >= 500) {
        console.error(err);
        return res.status(500).json({
            message: "Terjadi kesalahan pada server."
        });
    }

    return res.status(status).json({
        message: err.message
    });
}

module.exports = errorHandler;
module.exports.ApiError = ApiError;
