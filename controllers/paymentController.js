import Stripe from "stripe";
import mongoose from "mongoose";
import Cart from "../models/Cart.js";
import Address from "../models/Address.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import Payment from "../models/Payment.js";

// Stripe is initialized lazily so env vars are always loaded before this runs
const getStripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not set in environment variables");
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY);
};

// Helper: only include image if it's a valid absolute HTTPS URL
// Stripe rejects non-HTTPS or relative URLs and throws 500
const safeImages = (imageUrl) => {
  if (imageUrl && typeof imageUrl === "string" && imageUrl.startsWith("https://")) {
    return [imageUrl];
  }
  return []; // send empty array instead of crashing
};

// ── Create Stripe Checkout Session ───────────────────────────────────────────
export const createCheckoutSession = async (req, res) => {
  try {
    const stripe = getStripe();
    const { addressId } = req.body;
    const userId = req.user.id;

    if (!addressId) {
      return res.status(400).json({ success: false, message: "Address ID is required" });
    }

    // Verify address belongs to user
    const address = await Address.findOne({ _id: addressId, userId });
    if (!address) {
      return res.status(404).json({ success: false, message: "Address not found" });
    }

    const cart = await Cart.findOne({ user: userId }).populate("items.product");

    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: "Cart is empty" });
    }

    // Filter out any items where the product was deleted from the DB
    const validItems = cart.items.filter((item) => item.product != null);

    if (validItems.length === 0) {
      return res.status(400).json({ success: false, message: "All cart items are unavailable. Please refresh your cart." });
    }

    const lineItems = validItems.map((item) => ({
      price_data: {
        currency: "inr",
        product_data: {
          name: item.product.name || "Product",
          images: safeImages(item.product.image),
        },
        unit_amount: Math.round((item.product.price || 0) * 100),
      },
      quantity: item.qty,
    }));

    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      success_url: `${clientUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/checkout`,
      metadata: {
        userId: userId.toString(),
        addressId: addressId.toString(),
      },
    });

    res.status(200).json({
      success: true,
      id: session.id,
      url: session.url,
    });
  } catch (err) {
    // Log the REAL Stripe error — not just "Payment initiation failed"
    console.error("Stripe Session Error:", err?.message || err);
    res.status(500).json({
      success: false,
      message: err?.message || "Payment initiation failed. Please try again.",
    });
  }
};

// ── Verify Payment After Stripe Redirect ─────────────────────────────────────
export const verifyPayment = async (req, res) => {
  try {
    const stripe = getStripe();
    const { sessionId } = req.body;

    if (!sessionId) {
      return res.status(400).json({ success: false, message: "Session ID is required" });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== "paid") {
      return res.status(400).json({ success: false, message: "Payment not completed" });
    }

    const { userId, addressId } = session.metadata;

    // Check if order already created (idempotency — prevents double orders on retry)
    const existingOrder = await Order.findOne({ "payment.transactionId": session.id });
    if (existingOrder) {
      return res.status(200).json({
        success: true,
        message: "Order already placed",
        orderId: existingOrder._id,
      });
    }

    // userId from metadata is a string — convert to ObjectId for mongoose queries
    const userObjectId = new mongoose.Types.ObjectId(userId);

    const addressDoc = await Address.findOne({ _id: addressId, userId });
    if (!addressDoc) {
      return res.status(400).json({ success: false, message: "Address not found" });
    }

    const cart = await Cart.findOne({ user: userObjectId }).populate("items.product");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: "Cart not found or empty" });
    }

    // Only process valid (non-deleted) items
    const validItems = cart.items.filter((item) => item.product != null);

    const totalAmount = validItems.reduce(
      (acc, item) => acc + item.product.price * item.qty,
      0
    );

    const orderItems = validItems.map((item) => ({
      product: item.product._id,
      qty: item.qty,
      priceAtPurchase: item.product.price,
      image: item.product.image,
    }));

    const newOrder = await Order.create({
      user: userObjectId,
      items: orderItems,
      total: totalAmount,
      shippingAddress: {
        fullName: addressDoc.fullName,
        mobile: addressDoc.mobile,
        street: addressDoc.street,
        city: addressDoc.city,
        state: addressDoc.state,
        zipCode: addressDoc.zipCode,
      },
      payment: {
        method: "Online",
        status: "paid",
        transactionId: session.id,
      },
      status: "created",
    });

    await Payment.create({
      orderId: newOrder._id,
      userId: userObjectId,
      amount: totalAmount,
      currency: "INR",
      status: "success",
      paymentMethod: "Stripe",
      transactionId: session.id,
    });

    // Decrement stock for each item
    await Promise.all(
      validItems.map((item) =>
        Product.findByIdAndUpdate(item.product._id, { $inc: { stock: -item.qty } })
      )
    );

    // Clear the user's cart
    await Cart.deleteOne({ user: userObjectId });

    res.status(200).json({
      success: true,
      message: "Order placed successfully",
      orderId: newOrder._id,
    });
  } catch (err) {
    console.error("Verify Payment Error:", err?.message || err);
    res.status(500).json({
      success: false,
      message: err?.message || "Server error during payment verification",
    });
  }
};