const express = require("express");
const router = express.Router();
const userController = require("../controller/userController");

// Autentikasi (publik, tanpa token)
router.post("/register", userController.register);
router.post("/login", userController.login);

// Route akan ditambahkan pada tahap-tahap berikutnya:
// - Tahap 3: POST /refresh, POST /logout, middleware auth & role
// - Tahap 4-8: /services, /portfolios, /orders, /milestones, /reviews

module.exports = router;
