const express = require("express");
const router = express.Router();
const userController = require("../controller/userController");

// Autentikasi (publik, tanpa token)
router.post("/register", userController.register);
