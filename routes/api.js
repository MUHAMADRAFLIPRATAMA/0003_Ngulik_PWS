const express = require("express");
const router = express.Router();
const userController = require("../controller/userController");
const serviceController = require("../controller/serviceController");
const portfolioController = require("../controller/portfolioController");
const orderController = require("../controller/orderController");
const milestoneController = require("../controller/milestoneController");
const reviewController = require("../controller/reviewController");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");

// Autentikasi (publik, tanpa access token)
router.post("/register", userController.register);
router.post("/login", userController.login);
router.post("/refresh", userController.refresh);
router.post("/logout", userController.logout);

// Service: GET publik, perubahan hanya untuk penyedia pemilik.
router.get("/services", serviceController.list);
router.get("/services/:id", serviceController.detail);
router.post("/services", authMiddleware, roleMiddleware("penyedia"), serviceController.create);
router.put("/services/:id", authMiddleware, roleMiddleware("penyedia"), serviceController.update);
router.delete("/services/:id", authMiddleware, roleMiddleware("penyedia"), serviceController.remove);

// Portfolio: GET publik, perubahan hanya untuk penyedia pemilik.
router.get("/portfolios", portfolioController.list);
router.get("/portfolios/:id", portfolioController.detail);
router.post("/portfolios", authMiddleware, roleMiddleware("penyedia"), portfolioController.create);
router.put("/portfolios/:id", authMiddleware, roleMiddleware("penyedia"), portfolioController.update);
router.delete("/portfolios/:id", authMiddleware, roleMiddleware("penyedia"), portfolioController.remove);

// Order: hanya klien dan penyedia terkait yang dapat melihat.
router.post("/orders", authMiddleware, roleMiddleware("klien"), orderController.create);
router.get("/orders", authMiddleware, orderController.list);
router.get("/orders/:id", authMiddleware, orderController.detail);
router.put("/orders/:id", authMiddleware, orderController.update);
router.delete("/orders/:id", authMiddleware, roleMiddleware("klien"), orderController.remove);

// Milestone: penyedia mengelola, klien menyetujui atau meminta revisi.
router.post("/milestones", authMiddleware, roleMiddleware("penyedia"), milestoneController.create);
router.get("/milestones", authMiddleware, milestoneController.list);
router.get("/milestones/:id", authMiddleware, milestoneController.detail);
router.put("/milestones/:id", authMiddleware, milestoneController.update);
router.delete("/milestones/:id", authMiddleware, roleMiddleware("penyedia"), milestoneController.remove);

// Review: hanya klien pemilik order selesai yang dapat mengakses dan mengelolanya.
router.post("/reviews", authMiddleware, roleMiddleware("klien"), reviewController.create);
router.get("/reviews", authMiddleware, roleMiddleware("klien"), reviewController.list);
router.get("/reviews/:id", authMiddleware, roleMiddleware("klien"), reviewController.detail);
router.put("/reviews/:id", authMiddleware, roleMiddleware("klien"), reviewController.update);
router.delete("/reviews/:id", authMiddleware, roleMiddleware("klien"), reviewController.remove);

module.exports = router;
