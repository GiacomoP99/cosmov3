import { Router } from "express";
import type { JwtPayload } from "jsonwebtoken";
import { db } from "../db/knex";
import { authMiddleware } from "../middleware/authMiddleware";

const router = Router();
const ALLOWED_ROLES = ["ADMIN", "FOCAL_POINT"] as const;

type Role = (typeof ALLOWED_ROLES)[number];

function normalizeRoles(rawRoles: unknown): Role[] {
  if (!Array.isArray(rawRoles)) {
    return [];
  }

  const roles = rawRoles
    .filter((role): role is string => typeof role === "string")
    .map((role) => role.toUpperCase());

  const uniqueRoles = [...new Set(roles)];
  return uniqueRoles.filter((role): role is Role =>
    ALLOWED_ROLES.includes(role as Role)
  );
}

function getUserIdFromRequest(req: { user?: string | JwtPayload }): number | null {
  const sub = req.user && typeof req.user !== "string" ? req.user.sub : undefined;

  if (typeof sub === "number") {
    return sub;
  }
  if (typeof sub === "string") {
    const parsed = Number(sub);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

async function isCurrentUserAdmin(userId: number): Promise<boolean> {
  const currentUser = await db("users").where({ id: userId }).first(["roles"]);
  if (!currentUser) {
    return false;
  }
  return normalizeRoles(currentUser.roles).includes("ADMIN");
}

router.use(authMiddleware);

router.get("/", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const admin = await isCurrentUserAdmin(userId);
  if (!admin) {
    return res.status(403).json({ message: "Only ADMIN users can list fields" });
  }

  const fields = await db("fields").select("*").orderBy("id", "asc");

  return res.json({ fields });
});

router.post("/", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const admin = await isCurrentUserAdmin(userId);
  if (!admin) {
    return res.status(403).json({ message: "Only ADMIN users can create fields" });
  }

  const { collection, name, type, order, translations, used_for_dashboard, used_for_page } = (req.body ?? {}) as {
    collection?: string;
    name?: string;
    type?: "string" | "number" | "date" | "json";
    order?: number;
    translations?: Record<string, string>;
    used_for_dashboard?: boolean;
    used_for_page?: boolean;
  };

  if (
    !collection ||
    !name ||
    !type ||
    order === undefined ||
    !translations ||
    typeof used_for_dashboard !== "boolean" ||
    typeof used_for_page !== "boolean"
  ) {
    return res.status(400).json({
      message:
        "collection, name, type, order, translations, used_for_dashboard and used_for_page are required"
    });
  }

  if (!["string", "number", "date", "json"].includes(type)) {
    return res.status(400).json({ message: "type must be string, number, date or json" });
  }

  const tableExists = await db("information_schema.tables")
    .where({
      table_schema: "public",
      table_name: collection,
      table_type: "BASE TABLE"
    })
    .first("table_name");

  if (!tableExists) {
    return res.status(400).json({ message: "collection does not exist" });
  }

  const columnExists = await db("information_schema.columns")
    .where({
      table_schema: "public",
      table_name: collection,
      column_name: name
    })
    .first("column_name");

  if (!columnExists) {
    return res.status(400).json({ message: "name must be a valid column of selected collection" });
  }

  const [createdField] = await db("fields")
    .insert({
      collection,
      name,
      type,
      order,
      translations,
      used_for_dashboard,
      used_for_page
    })
    .returning("*");

  return res.status(201).json({
    message: "Field created successfully",
    field: createdField
  });
});

router.patch("/:id", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const admin = await isCurrentUserAdmin(userId);
  if (!admin) {
    return res.status(403).json({ message: "Only ADMIN users can update fields" });
  }

  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ message: "Invalid field id" });
  }

  const { collection, name, type, order, translations, used_for_dashboard, used_for_page } = (req.body ?? {}) as {
    collection?: string;
    name?: string;
    type?: "string" | "number" | "date" | "json";
    order?: number;
    translations?: Record<string, string>;
    used_for_dashboard?: boolean;
    used_for_page?: boolean;
  };

  if (
    !collection ||
    !name ||
    !type ||
    order === undefined ||
    !translations ||
    typeof used_for_dashboard !== "boolean" ||
    typeof used_for_page !== "boolean"
  ) {
    return res.status(400).json({
      message:
        "collection, name, type, order, translations, used_for_dashboard and used_for_page are required"
    });
  }

  if (!["string", "number", "date", "json"].includes(type)) {
    return res.status(400).json({ message: "type must be string, number, date or json" });
  }

  const tableExists = await db("information_schema.tables")
    .where({
      table_schema: "public",
      table_name: collection,
      table_type: "BASE TABLE"
    })
    .first("table_name");

  if (!tableExists) {
    return res.status(400).json({ message: "collection does not exist" });
  }

  const columnExists = await db("information_schema.columns")
    .where({
      table_schema: "public",
      table_name: collection,
      column_name: name
    })
    .first("column_name");

  if (!columnExists) {
    return res.status(400).json({ message: "name must be a valid column of selected collection" });
  }

  const [updatedField] = await db("fields")
    .where({ id })
    .update({
      collection,
      name,
      type,
      order,
      translations,
      used_for_dashboard,
      used_for_page
    })
    .returning("*");

  if (!updatedField) {
    return res.status(404).json({ message: "Field not found" });
  }

  return res.json({
    message: "Field updated successfully",
    field: updatedField
  });
});

export default router;
