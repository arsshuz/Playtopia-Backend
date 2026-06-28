import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true,
    unique: true
  },
  password: {
    type: String,
    default: null   // null for Google-only accounts
  },
  role: {
    type: String,
    enum: ["user", "admin"],
    default: "user"
  },
  isBlocked: {
    type: Boolean,
    default: false
  },
  googleId: {
    type: String,
    default: null,
    sparse: true   // sparse index allows multiple nulls without unique conflict
  },
  avatar: {
    type: String,
    default: null
  }
}, { timestamps: true });

export default mongoose.model("User", userSchema);