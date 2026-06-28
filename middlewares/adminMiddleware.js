// req.user is set by verifyToken (JWT decoded payload).
// No extra DB query needed — role is already in the token.
const admin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied. Admins only."
    });
  }
  next();
};

export default admin;