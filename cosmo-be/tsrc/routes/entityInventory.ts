import { Router } from "express";
import type { JwtPayload } from "jsonwebtoken";
import { authMiddleware } from "../middleware/authMiddleware";
import { db } from "../db/knex";

const router = Router();
const ALLOWED_ROLES = ["ADMIN", "FOCAL_POINT"] as const;
const ALLOWED_ENTITY_COLLECTIONS = ["type_application", "type_asset"] as const;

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
		ALLOWED_ROLES.includes(role as Role),
	);
}

function getUserIdFromRequest(req: {
	user?: string | JwtPayload;
}): number | null {
	const sub =
		req.user && typeof req.user !== "string" ? req.user.sub : undefined;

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

async function getRelatedEntities(
	relationTable: string,
	entityInventoryId: number,
) {
	const relatedItems = await db(`${relationTable} as rel`)
		.join(
			"entity_inventory as related",
			"related.id",
			"rel.related_entity_inventory_id",
		)
		.where("rel.entity_inventory_id", entityInventoryId)
		.select([
			"related.id",
			"related.created_at",
			"related.entity_collection",
			"related.entity_id",
		])
		.orderBy("related.id", "asc");

	return Promise.all(
		relatedItems.map(async (item) => {
			const collection = String(item.entity_collection);
			const entityId = Number(item.entity_id);

			if (
				!ALLOWED_ENTITY_COLLECTIONS.includes(
					collection as (typeof ALLOWED_ENTITY_COLLECTIONS)[number],
				) ||
				Number.isNaN(entityId)
			) {
				return {
					...item,
					entity_id: null,
				};
			}

			const entityData = await db(collection).where({ id: entityId }).first();
			return {
				...item,
				entity_id: entityData ?? null,
			};
		}),
	);
}

router.use(authMiddleware);

router.get("/", async (req, res) => {
	const userId = getUserIdFromRequest(req);
	if (!userId) {
		return res.status(401).json({ message: "Invalid token payload" });
	}

	const admin = await isCurrentUserAdmin(userId);
	if (!admin) {
		return res
			.status(403)
			.json({ message: "Only ADMIN users can list entity inventory" });
	}

	const items = await db("entity_inventory").select("*").orderBy("id", "asc");

	const fields = await db("fields")
		.select(["id", "name", "type", "collection", "order", "translations"])
		.where("collection", "=", "entity_inventory");
	return res.json({
		items,
		fields: fields,
	});
});

router.post("/", async (req, res) => {
	const userId = getUserIdFromRequest(req);
	if (!userId) {
		return res.status(401).json({ message: "Invalid token payload" });
	}

	const admin = await isCurrentUserAdmin(userId);
	if (!admin) {
		return res
			.status(403)
			.json({ message: "Only ADMIN users can create entity inventory" });
	}

	const { entity_collection, entity_data } = (req.body ?? {}) as {
		entity_collection?: string;
		entity_data?: Record<string, unknown>;
	};

	if (
		!entity_collection ||
		!ALLOWED_ENTITY_COLLECTIONS.includes(
			entity_collection as (typeof ALLOWED_ENTITY_COLLECTIONS)[number],
		)
	) {
		return res.status(400).json({ message: "Invalid entity collection" });
	}

	if (!entity_data || typeof entity_data !== "object" || Array.isArray(entity_data)) {
		return res.status(400).json({ message: "entity_data must be an object" });
	}

	const item = await db.transaction(async (trx) => {
		const createdEntity = await trx(entity_collection)
			.insert(entity_data)
			.returning("*");
		const createdEntityRow = createdEntity[0];
		if (!createdEntityRow || typeof createdEntityRow.id !== "number") {
			throw new Error("Failed to create target entity");
		}

		const [createdInventory] = await trx("entity_inventory")
			.insert({
				entity_collection,
				entity_id: createdEntityRow.id,
			})
			.returning(["id", "created_at", "entity_collection", "entity_id"]);

		return {
			...createdInventory,
			entity_id: createdEntityRow,
		};
	});

	return res.status(201).json({
		message: "Entity inventory created successfully",
		item,
	});
});

router.get("/:id", async (req, res) => {
	const userId = getUserIdFromRequest(req);
	if (!userId) {
		return res.status(401).json({ message: "Invalid token payload" });
	}

	const admin = await isCurrentUserAdmin(userId);
	if (!admin) {
		return res
			.status(403)
			.json({ message: "Only ADMIN users can read entity inventory details" });
	}

	const id = Number(req.params.id);
	if (Number.isNaN(id)) {
		return res.status(400).json({ message: "Invalid entity inventory id" });
	}

	const item = await db("entity_inventory")
		.where({ id })
		.first(["id", "created_at", "entity_collection", "entity_id"]);
	const entityData = await db(item.entity_collection)
		.where({ id: item.entity_id })
		.first();
	if (!item) {
		return res.status(404).json({ message: "Entity inventory item not found" });
	}

	const [overEntities, sameLevelEntities, underEntities] = await Promise.all([
		getRelatedEntities("entity_inventory_over_entities", id),
		getRelatedEntities("entity_inventory_same_level_entities", id),
		getRelatedEntities("entity_inventory_under_entities", id),
	]);

	return res.json({
		item: {
			...item,
			entity_id: entityData,
		},
		relations: {
			over_entities: overEntities,
			same_level_entities: sameLevelEntities,
			under_entities: underEntities,
		},
	});
});

export default router;
