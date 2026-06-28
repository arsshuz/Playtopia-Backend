// ⚠️ This MUST be the very first file imported by server.js
// In ES modules, all imports are hoisted before module body runs,
// so dotenv.config() in server.js would run AFTER all controllers
// have already tried to read process.env — causing STRIPE_SECRET_KEY=undefined.
// By importing this module first, dotenv is configured before anything else loads.

import dotenv from "dotenv";
dotenv.config();
