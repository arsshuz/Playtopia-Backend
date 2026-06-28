import express from "express";
import { 
  checkout, 
  getMyOrders, 
  getOrderById, 
  getAllOrders, 
  updateOrderStatus 
} from "../controllers/orderController.js";
import { verifyToken } from "../middlewares/authMiddleware.js";

const router = express.Router();

router.use(verifyToken);

router.post("/", checkout);
router.get("/myorders", getMyOrders);

// IMPORTANT: Specific routes MUST come before dynamic /:id routes
// Otherwise Express matches "admin" as an id and /admin/all is never reached
router.get("/admin/all", getAllOrders);
router.put("/admin/:id", updateOrderStatus);

router.get("/:id", getOrderById);

export default router;