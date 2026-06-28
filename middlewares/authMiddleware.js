import jwt from "jsonwebtoken";

// Optimized: decode JWT only — no extra DB round-trip.
// This eliminates the "login lag" caused by a second DB query on every request.
export const verifyToken = (req, res, next) => {
  let token = null;

  if (req.cookies?.token) {
    token = req.cookies.token;
  }

  if (!token && req.headers.authorization?.startsWith("Bearer ")) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required"
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Attach decoded payload as req.user — contains id and role
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: "Token invalid or expired. Please login again."
    });
  }
};