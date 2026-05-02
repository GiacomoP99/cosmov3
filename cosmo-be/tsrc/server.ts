import dotenv from "dotenv";
import app from "./app";

dotenv.config();

const port = Number(process.env.PORT || 4000);

if (!process.env.JWT_SECRET) {
  // Keep startup checks explicit for required secrets.
  console.error("Missing JWT_SECRET. Add it to your .env file.");
  process.exit(1);
}

const requiredDbVars = ["DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME"];
for (const key of requiredDbVars) {
  if (!process.env[key]) {
    console.error(`Missing ${key}. Add it to your .env file.`);
    process.exit(1);
  }
}

app.listen(port, () => {
  console.log(`cosmo-be auth API running on port ${port}`);
});
