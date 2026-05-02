import { Router } from "express";
import type { JwtPayload } from "jsonwebtoken";
import { authMiddleware } from "../middleware/authMiddleware";
import { db } from "../db/knex";

const router = Router();
const ALLOWED_ROLES = ["ADMIN", "FOCAL_POINT"] as const;

type Role = (typeof ALLOWED_ROLES)[number];

function readRawRows<T>(rawResult: unknown): T[] {
	if (Array.isArray(rawResult)) {
		if (Array.isArray(rawResult[0])) {
			return rawResult[0] as T[];
		}
		return rawResult as T[];
	}

	if (
		rawResult &&
		typeof rawResult === "object" &&
		"rows" in rawResult &&
		Array.isArray((rawResult as { rows?: unknown }).rows)
	) {
		return (rawResult as { rows: T[] }).rows;
	}

	return [];
}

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
			.json({ message: "Only ADMIN users can list collections" });
	}

	const tables = await db("information_schema.tables")
		.select("table_name")
		.where({ table_schema: "public", table_type: "BASE TABLE" })
		.orderBy("table_name", "asc");

	return res.json({
		collections: tables.map((table) => table.table_name),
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
			.json({ message: "Only ADMIN users can create collections" });
	}

	const { name, type } = (req.body ?? {}) as { name?: string; type?: string };
	if (!name) {
		return res.status(400).json({ message: "Collection name is required" });
	}

	const normalizedName = name.trim().toLowerCase();
	const isValidName = /^[a-z][a-z0-9_]*$/.test(normalizedName);
	if (!isValidName) {
		return res.status(400).json({
			message:
				"Collection name must start with a letter and contain only lowercase letters, numbers, and underscores",
		});
	}

	const exists = await db("information_schema.tables")
		.where({
			table_schema: "public",
			table_name: normalizedName,
			table_type: "BASE TABLE",
		})
		.first("table_name");

	if (exists) {
		return res.status(409).json({ message: "Collection already exists" });
	}

	// "type" is intentionally accepted but ignored for now.
	void type;

	await db.schema.createTable(normalizedName, (table) => {
		table.increments("id").primary();
		table.timestamp("created_at").notNullable().defaultTo(db.fn.now());
		table.timestamp("updated_at").notNullable().defaultTo(db.fn.now());
	});

	return res.status(201).json({
		message: "Collection created successfully",
		collection: normalizedName,
	});
});

router.post("/:name/columns", async (req, res) => {
	const userId = getUserIdFromRequest(req);
	if (!userId) {
		return res.status(401).json({ message: "Invalid token payload" });
	}

	const admin = await isCurrentUserAdmin(userId);
	if (!admin) {
		return res
			.status(403)
			.json({ message: "Only ADMIN users can add columns" });
	}

	const collectionName = req.params.name;
	if (!collectionName) {
		return res.status(400).json({ message: "Collection name is required" });
	}

	const exists = await db("information_schema.tables")
		.where({
			table_schema: "public",
			table_name: collectionName,
			table_type: "BASE TABLE",
		})
		.first("table_name");

	if (!exists) {
		return res.status(404).json({ message: "Collection not found" });
	}

	const { name, type, nullable, unique, defaultValue, relation } = (req.body ?? {}) as {
		name?: string;
		type?:
			| "text"
			| "string"
			| "integer"
			| "bigInteger"
			| "relation"
			| "boolean"
			| "timestamp"
			| "date"
			| "jsonb"
			| "uuid"
			| "decimal";
		nullable?: boolean;
		unique?: boolean;
		defaultValue?: string;
		relation?: { table?: string; column?: string };
	};

	if (!name || !type) {
		return res.status(400).json({ message: "Column name and type are required" });
	}

	const normalizedColumnName = name.trim().toLowerCase();
	const isValidColumnName = /^[a-z][a-z0-9_]*$/.test(normalizedColumnName);
	if (!isValidColumnName) {
		return res.status(400).json({
			message:
				"Column name must start with a letter and contain only lowercase letters, numbers, and underscores",
		});
	}

	const existingColumn = await db("information_schema.columns")
		.where({
			table_schema: "public",
			table_name: collectionName,
			column_name: normalizedColumnName,
		})
		.first("column_name");

	if (existingColumn) {
		return res.status(409).json({ message: "Column already exists" });
	}

	if (relation) {
		if (!relation.table || !relation.column) {
			return res
				.status(400)
				.json({ message: "Relation requires both table and column" });
		}

		const relationTableExists = await db("information_schema.tables")
			.where({
				table_schema: "public",
				table_name: relation.table,
				table_type: "BASE TABLE",
			})
			.first("table_name");

		if (!relationTableExists) {
			return res.status(400).json({ message: "Relation table does not exist" });
		}

		const relationColumnExists = await db("information_schema.columns")
			.where({
				table_schema: "public",
				table_name: relation.table,
				column_name: relation.column,
			})
			.first("column_name");

		if (!relationColumnExists) {
			return res.status(400).json({ message: "Relation column does not exist" });
		}
	}

	await db.schema.alterTable(collectionName, (table) => {
		let columnBuilder:
			| ReturnType<typeof table.text>
			| ReturnType<typeof table.string>
			| ReturnType<typeof table.integer>
			| ReturnType<typeof table.bigInteger>
			| ReturnType<typeof table.integer>
			| ReturnType<typeof table.boolean>
			| ReturnType<typeof table.timestamp>
			| ReturnType<typeof table.date>
			| ReturnType<typeof table.jsonb>
			| ReturnType<typeof table.uuid>
			| ReturnType<typeof table.decimal>;

		switch (type) {
			case "text":
				columnBuilder = table.text(normalizedColumnName);
				break;
			case "string":
				columnBuilder = table.string(normalizedColumnName, 255);
				break;
			case "integer":
				columnBuilder = table.integer(normalizedColumnName);
				break;
			case "bigInteger":
				columnBuilder = table.bigInteger(normalizedColumnName);
				break;
			case "boolean":
				columnBuilder = table.boolean(normalizedColumnName);
				break;
			case "relation":
				columnBuilder = table.integer(normalizedColumnName);
				break;
			case "timestamp":
				columnBuilder = table.timestamp(normalizedColumnName);
				break;
			case "date":
				columnBuilder = table.date(normalizedColumnName);
				break;
			case "jsonb":
				columnBuilder = table.jsonb(normalizedColumnName);
				break;
			case "uuid":
				columnBuilder = table.uuid(normalizedColumnName);
				break;
			case "decimal":
				columnBuilder = table.decimal(normalizedColumnName, 14, 2);
				break;
			default:
				columnBuilder = table.text(normalizedColumnName);
		}

		if (nullable === false) {
			columnBuilder.notNullable();
		} else {
			columnBuilder.nullable();
		}

		if (unique) {
			columnBuilder.unique();
		}

		if (defaultValue !== undefined && defaultValue !== null && defaultValue !== "") {
			if (type === "integer" || type === "bigInteger" || type === "decimal") {
				const numericValue = Number(defaultValue);
				if (!Number.isNaN(numericValue)) {
					columnBuilder.defaultTo(numericValue);
				}
			} else if (type === "boolean") {
				const normalized = defaultValue.toLowerCase();
				if (normalized === "true" || normalized === "false") {
					columnBuilder.defaultTo(normalized === "true");
				}
			} else {
				columnBuilder.defaultTo(defaultValue);
			}
		}

		if (relation?.table && relation?.column) {
			columnBuilder.references(relation.column).inTable(relation.table);
		}
	});

	return res.status(201).json({
		message: "Column added successfully",
		column: normalizedColumnName,
	});
});

router.delete("/:name/columns/:column", async (req, res) => {
	const userId = getUserIdFromRequest(req);
	if (!userId) {
		return res.status(401).json({ message: "Invalid token payload" });
	}

	const admin = await isCurrentUserAdmin(userId);
	if (!admin) {
		return res
			.status(403)
			.json({ message: "Only ADMIN users can delete columns" });
	}

	const collectionName = req.params.name;
	const columnName = req.params.column;
	if (!collectionName || !columnName) {
		return res
			.status(400)
			.json({ message: "Collection name and column name are required" });
	}

	const exists = await db("information_schema.tables")
		.where({
			table_schema: "public",
			table_name: collectionName,
			table_type: "BASE TABLE",
		})
		.first("table_name");

	if (!exists) {
		return res.status(404).json({ message: "Collection not found" });
	}

	const protectedColumns = new Set(["id", "created_at", "updated_at"]);
	if (protectedColumns.has(columnName)) {
		return res
			.status(400)
			.json({ message: `Column ${columnName} is protected and cannot be deleted` });
	}

	const existingColumn = await db("information_schema.columns")
		.where({
			table_schema: "public",
			table_name: collectionName,
			column_name: columnName,
		})
		.first("column_name");

	if (!existingColumn) {
		return res.status(404).json({ message: "Column not found" });
	}

	await db.schema.alterTable(collectionName, (table) => {
		table.dropColumn(columnName);
	});

	return res.json({ message: "Column deleted successfully" });
});

router.get("/:name/columns", async (req, res) => {
	const userId = getUserIdFromRequest(req);
	if (!userId) {
		return res.status(401).json({ message: "Invalid token payload" });
	}

	const admin = await isCurrentUserAdmin(userId);
	if (!admin) {
		return res
			.status(403)
			.json({ message: "Only ADMIN users can inspect collections" });
	}

	const collectionName = req.params.name;
	if (!collectionName) {
		return res.status(400).json({ message: "Collection name is required" });
	}

	const exists = await db("information_schema.tables")
		.where({
			table_schema: "public",
			table_name: collectionName,
			table_type: "BASE TABLE",
		})
		.first("table_name");

	if (!exists) {
		return res.status(404).json({ message: "Collection not found" });
	}

	const columnInfo = await db(collectionName).columnInfo();
	const primaryKeyResult = await db.raw(
		`
      select a.attname as column_name
      from pg_index i
      join pg_class t on t.oid = i.indrelid
      join pg_namespace n on n.oid = t.relnamespace
      join unnest(i.indkey) with ordinality as cols(attnum, ord) on true
      join pg_attribute a on a.attrelid = t.oid and a.attnum = cols.attnum
      where i.indisprimary = true
        and n.nspname = 'public'
        and t.relname = ?
    `,
		[collectionName],
	);

	const foreignKeyResult = await db.raw(
		`
      select
        src_attr.attname as column_name,
        target_table.relname as foreign_table,
        target_attr.attname as foreign_column
      from pg_constraint c
      join pg_class src_table on src_table.oid = c.conrelid
      join pg_namespace src_ns on src_ns.oid = src_table.relnamespace
      join pg_class target_table on target_table.oid = c.confrelid
      join pg_namespace target_ns on target_ns.oid = target_table.relnamespace
      join unnest(c.conkey) with ordinality as src_cols(attnum, ord) on true
      join unnest(c.confkey) with ordinality as target_cols(attnum, ord)
        on target_cols.ord = src_cols.ord
      join pg_attribute src_attr on src_attr.attrelid = src_table.oid and src_attr.attnum = src_cols.attnum
      join pg_attribute target_attr on target_attr.attrelid = target_table.oid and target_attr.attnum = target_cols.attnum
      where c.contype = 'f'
        and src_ns.nspname = 'public'
        and target_ns.nspname = 'public'
        and src_table.relname = ?
    `,
		[collectionName],
	);

	const primaryKeyRows = readRawRows<{ column_name: unknown }>(
		primaryKeyResult,
	);
	const foreignKeyRows = readRawRows<{
		column_name: unknown;
		foreign_table: unknown;
		foreign_column: unknown;
	}>(foreignKeyResult);

	const primaryKeySet = new Set(
		primaryKeyRows.map((row) => String(row.column_name)),
	);
	const foreignKeyMap = new Map(
		foreignKeyRows.map((row) => [
			String(row.column_name),
			{
				table: String(row.foreign_table),
				column: String(row.foreign_column),
			},
		]),
	);

	const columns = Object.entries(columnInfo).map(([name, info]) => ({
		name,
		dataType: info.type,
		nullable: info.nullable,
		defaultValue: info.defaultValue,
		maxLength: info.maxLength,
		isPrimaryKey: primaryKeySet.has(name),
		isForeignKey: foreignKeyMap.has(name),
		foreignKeyTarget: foreignKeyMap.has(name) ? foreignKeyMap.get(name) : null,
	}));

	return res.json({
		collection: collectionName,
		columns,
	});
});

export default router;
