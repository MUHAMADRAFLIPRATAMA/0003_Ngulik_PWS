const express = require("express");
const connectDatabase = require("./config/db");

const app = express();

const cors = require("cors");
app.use(cors({ origin: process.env.FRONTEND_URL }));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Status publik tanpa koneksi database.
app.get("/", (req, res) => {
    res.status(200).json({
        status: "ok",
        message: "Ngulik API aktif.",
        docs: "/api-docs"
    });
});

// Dokumentasi dapat diakses tanpa login dan tanpa koneksi database.
app.use(require("./docs/swagger"));

let databaseReady = false;
let databasePromise = null;

app.use(async (req, res, next) => {
    try {
        if (!databaseReady) {
            if (!databasePromise) {
                databasePromise = connectDatabase();
            }

            await databasePromise;
            databaseReady = true;
        }

        next();
    } catch (error) {
        console.error("Database initialization failed:", error.message);

        databasePromise = null;

        return res.status(500).json({
            message: "Database initialization failed."
        });
    }
});

app.use("/api", require("./routes/api"));

// Error handler terpusat ditempatkan setelah semua route.
app.use(require("./middleware/errorHandler"));

// Jalankan server ketika index.js dieksekusi langsung di komputer lokal.
// Vercel tetap dapat mengimpor app tanpa membuka port tambahan.
if (require.main === module && !process.env.VERCEL) {
    const port = process.env.PORT || 3000;
    app.listen(port, () => {
        console.log(`Server running at http://localhost:${port}`);
        console.log(`Swagger UI: http://localhost:${port}/api-docs`);
    });
}

module.exports = app;
