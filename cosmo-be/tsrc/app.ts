import cors from "cors";
import express from "express";
import authRoutes from "./routes/authRoutes";
import collectionsRoutes from "./routes/collections";
import entityInventoryRoutes from "./routes/entityInventory";
import fieldsRoutes from "./routes/fields";
import usersRoutes from "./routes/users";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/collections", collectionsRoutes);
app.use("/api/entity-inventory", entityInventoryRoutes);
app.use("/api/fields", fieldsRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
