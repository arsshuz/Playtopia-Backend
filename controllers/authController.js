import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import {
  registerValidation,
  loginValidation
} from "../validations/authValidation.js";

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Helper: build cookie options that work cross-origin on Vercel → Render
const cookieOptions = () => {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,               // HTTPS only in prod (Render uses HTTPS)
    sameSite: isProd ? "none" : "lax", // "none" required for cross-origin prod
    maxAge: 7 * 24 * 60 * 60 * 1000   // 7 days
  };
};

// Helper: sign JWT + send cookie + respond
const sendTokenResponse = (res, user, statusCode = 200, message = "Success") => {
  const token = jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.cookie("token", token, cookieOptions());

  res.status(statusCode).json({
    success: true,
    message,
    token,   // also send in body so frontend can store in localStorage as fallback
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  });
};

// ─── Register ────────────────────────────────────────────────────────────────
export const register = async (req, res, next) => {
  try {
    const { error } = registerValidation(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "Email already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword });

    res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: { userId: user._id }
    });
  } catch (err) {
    next(err);
  }
};

// ─── Login ───────────────────────────────────────────────────────────────────
export const login = async (req, res, next) => {
  try {
    const { error } = loginValidation(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked by admin! Please contact support."
      });
    }

    // Google-only users have no password
    if (!user.password) {
      return res.status(401).json({
        success: false,
        message: "This email is registered via Google. Please use Google Sign-In."
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    sendTokenResponse(res, user, 200, "Login successful");
  } catch (err) {
    next(err);
  }
};

// ─── Google Login / Register ──────────────────────────────────────────────────
export const googleLogin = async (req, res, next) => {
  try {
    const { credential } = req.body;

    if (!credential) {
      return res.status(400).json({ success: false, message: "Google credential is required" });
    }

    // Verify the Google ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;

    // Find existing user or create new one
    let user = await User.findOne({ $or: [{ googleId }, { email }] });

    if (user) {
      // If user exists via email but didn't have googleId, link it
      if (!user.googleId) {
        user.googleId = googleId;
        await user.save();
      }

      if (user.isBlocked) {
        return res.status(403).json({
          success: false,
          message: "Your account has been blocked by admin! Please contact support."
        });
      }
    } else {
      // Create new user — no password for Google users
      user = await User.create({
        name,
        email,
        googleId,
        avatar: picture,
        password: null   // Google users have no password
      });
    }

    sendTokenResponse(res, user, 200, "Google login successful");
  } catch (err) {
    console.error("Google auth error:", err.message);
    next(err);
  }
};

// ─── Logout ──────────────────────────────────────────────────────────────────
export const logout = (req, res) => {
  res.clearCookie("token", cookieOptions());
  res.status(200).json({ success: true, message: "Logged out successfully" });
};

// ─── Get User Profile ─────────────────────────────────────────────────────────
export const getUserProfile = async (req, res, next) => {
  try {
    // req.user is already attached by authMiddleware (no extra DB query needed)
    const user = req.user;

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.isBlocked) {
      return res.status(403).json({ success: false, message: "Account is blocked" });
    }

    res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
};