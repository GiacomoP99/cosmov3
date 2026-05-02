import { Router } from "express";
import bcrypt from "bcryptjs";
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

router.get("/me", async (req, res) => {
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
    user: {
      ...user,
      roles: normalizeRoles(user.roles)
    }
  });
});

router.patch("/me", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const { email, username, roles } = (req.body ?? {}) as {
    email?: string;
    username?: string;
    roles?: string[];
  };

  if (!email && !username && roles === undefined) {
    return res.status(400).json({ message: "Provide at least one field to update" });
  }

  const updates: Record<string, unknown> = {};

  if (email) {
    const existingEmail = await db("users").where({ email }).whereNot({ id: userId }).first();
    if (existingEmail) {
      return res.status(409).json({ message: "Email already in use" });
    }
    updates.email = email;
  }

  if (username) {
    const existingUsername = await db("users")
      .where({ username })
      .whereNot({ id: userId })
      .first();
    if (existingUsername) {
      return res.status(409).json({ message: "Username already in use" });
    }
    updates.username = username;
  }

  if (roles !== undefined) {
    const admin = await isCurrentUserAdmin(userId);
    if (!admin) {
      return res.status(403).json({ message: "Only ADMIN users can update roles" });
    }
    const normalizedRoles = normalizeRoles(roles);
    if (normalizedRoles.length === 0) {
      return res
        .status(400)
        .json({ message: "Roles must include ADMIN or FOCAL_POINT" });
    }
    updates.roles = normalizedRoles;
  }

  const [updatedUser] = await db("users")
    .where({ id: userId })
    .update(updates)
    .returning(["id", "email", "username", "roles", "created_at"]);

  if (!updatedUser) {
    return res.status(404).json({ message: "User not found" });
  }

  return res.json({
    message: "User updated successfully",
    user: {
      ...updatedUser,
      roles: normalizeRoles(updatedUser.roles)
    }
  });
});

router.patch("/me/password", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const { currentPassword, newPassword } = (req.body ?? {}) as {
    currentPassword?: string;
    newPassword?: string;
  };

  if (!currentPassword || !newPassword) {
    return res
      .status(400)
      .json({ message: "Current password and new password are required" });
  }

  if (newPassword.length < 8) {
    return res.status(400).json({ message: "New password must be at least 8 characters" });
  }

  const user = await db("users").where({ id: userId }).first(["id", "password_hash"]);
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  const matches = await bcrypt.compare(currentPassword, user.password_hash);
  if (!matches) {
    return res.status(401).json({ message: "Current password is incorrect" });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);

  await db("users").where({ id: userId }).update({ password_hash: passwordHash });

  return res.json({ message: "Password changed successfully" });
});

router.get("/", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const admin = await isCurrentUserAdmin(userId);
  if (!admin) {
    return res.status(403).json({ message: "Only ADMIN users can list users" });
  }

  const users = await db("users")
    .select(["id", "email", "username", "roles", "created_at"])
    .orderBy("id", "asc");

  return res.json({
    users: users.map((user) => ({ ...user, roles: normalizeRoles(user.roles) }))
  });
});

router.patch("/:id", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const admin = await isCurrentUserAdmin(userId);
  if (!admin) {
    return res.status(403).json({ message: "Only ADMIN users can edit users" });
  }

  const targetId = Number(req.params.id);
  if (Number.isNaN(targetId)) {
    return res.status(400).json({ message: "Invalid user id" });
  }

  const { email, username, roles } = (req.body ?? {}) as {
    email?: string;
    username?: string;
    roles?: string[];
  };

  if (!email && !username && roles === undefined) {
    return res.status(400).json({ message: "Provide at least one field to update" });
  }

  const updates: Record<string, unknown> = {};

  if (email) {
    const existingEmail = await db("users").where({ email }).whereNot({ id: targetId }).first();
    if (existingEmail) {
      return res.status(409).json({ message: "Email already in use" });
    }
    updates.email = email;
  }

  if (username) {
    const existingUsername = await db("users")
      .where({ username })
      .whereNot({ id: targetId })
      .first();
    if (existingUsername) {
      return res.status(409).json({ message: "Username already in use" });
    }
    updates.username = username;
  }

  if (roles !== undefined) {
    const normalizedRoles = normalizeRoles(roles);
    if (normalizedRoles.length === 0) {
      return res
        .status(400)
        .json({ message: "Roles must include ADMIN or FOCAL_POINT" });
    }
    updates.roles = normalizedRoles;
  }

  const [updatedUser] = await db("users")
    .where({ id: targetId })
    .update(updates)
    .returning(["id", "email", "username", "roles", "created_at"]);

  if (!updatedUser) {
    return res.status(404).json({ message: "User not found" });
  }

  return res.json({
    message: "User updated successfully",
    user: {
      ...updatedUser,
      roles: normalizeRoles(updatedUser.roles)
    }
  });
});

router.delete("/:id", async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ message: "Invalid token payload" });
  }

  const admin = await isCurrentUserAdmin(userId);
  if (!admin) {
    return res.status(403).json({ message: "Only ADMIN users can delete users" });
  }

  const targetId = Number(req.params.id);
  if (Number.isNaN(targetId)) {
    return res.status(400).json({ message: "Invalid user id" });
  }

  if (targetId === userId) {
    return res.status(400).json({ message: "You cannot delete your own account" });
  }

  const deletedCount = await db("users").where({ id: targetId }).del();
  if (!deletedCount) {
    return res.status(404).json({ message: "User not found" });
  }

  return res.json({ message: "User deleted successfully" });
});

export default router;
