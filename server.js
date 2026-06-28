// IMPORTANT: env.js MUST be the first import — it calls dotenv.config()
// before any other module reads process.env
import "./src/env.js";

import app from "./app.js";
import connectDB from "./config/db.js";

connectDB();

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});