import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { JwtPayload } from "jsonwebtoken";
import { authMiddleware } from "../middleware/authMiddleware";
import { db } from "../db/knex";

const router = Router();
const ALLOWED_ROLES = ["ADMIN", "FOCAL_POINT"] as const;

function normalizeRoles(rawRoles: unknown): string[] {
  if (!Array.isArray(rawRoles)) {
    return [];
  }
  const roles = rawRoles
    .filter((role): role is string => typeof role === "string")
    .map((role) => role.toUpperCase());
  const uniqueRoles = [...new Set(roles)];
  return uniqueRoles.filter((role): role is (typeof ALLOWED_ROLES)[number] =>
    ALLOWED_ROLES.includes(role as (typeof ALLOWED_ROLES)[number])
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

router.post("/register", async (req, res) => {
  const { email, password, username } = (req.body ?? {}) as {
    email?: string;
    password?: string;
    username?: string;
  };

  if (!email || !password || !username) {
    return res.status(400).json({ message: "Email, username and password are required" });
  }

  const existingByEmail = await db("users").where({ email }).first();
  if (existingByEmail) {
    return res.status(409).json({ message: "User with this email already exists" });
  }

  const existingByUsername = await db("users").where({ username }).first();
  if (existingByUsername) {
    return res.status(409).json({ message: "Username already exists" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const defaultRoles = ["FOCAL_POINT"];

  const [createdUser] = await db("users")
    .insert({ email, username, password_hash: passwordHash, roles: defaultRoles })
    .returning(["id", "email", "username", "roles"]);

  return res.status(201).json({
    message: "User registered successfully",
    user: createdUser
  });
});

router.post("/login", async (req, res) => {
  const { email, password } = (req.body ?? {}) as { email?: string; password?: string };

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  const user = await db("users").where({ email }).first();
  if (!user) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const token = jwt.sign(
    { sub: user.id, email: user.email, username: user.username, roles: normalizeRoles(user.roles) },
    process.env.JWT_SECRET as string,
    { expiresIn: "1h" }
  );

  return res.json({
    message: "Login successful",
    token
  });
});

router.get("/me", authMiddleware, async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const user = await db("users")
    .where({ id: userId })
    .first(["id", "email", "username", "roles", "created_at"]);

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  return res.json({
    message: "Protected route accessed",
    user: {
      ...user,
      roles: normalizeRoles(user.roles)
    }
  });
});

export default router;
