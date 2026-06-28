import express from "express";
import { register, login, logout, googleLogin, getUserProfile } from "../controllers/authController.js";
import { verifyToken } from "../middlewares/authMiddleware.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/google", googleLogin);          // Google OAuth
router.post("/logout", verifyToken, logout);  // Fixed: was missing!
router.get("/profile", verifyToken, getUserProfile);

export default router;