const express = require("express");
const connectDatabase = require("./config/db");

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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
