const express = require("express");
const router = express.Router();
const userController = require("../controller/userController");

// Autentikasi (publik, tanpa access token)
router.post("/register", userController.register);
router.post("/login", userController.login);
router.post("/refresh", userController.refresh);
router.post("/logout", userController.logout);

// Route akan ditambahkan pada tahap-tahap berikutnya:
// - Tahap 4: /services
// - Tahap 5: /portfolios
// - Tahap 6-8: /orders, /milestones, /reviews

module.exports = router;
