/**
 * @param {import("knex").Knex} knex
 */
exports.up = async function up(knex) {
	await knex.schema.createTable("fields", (table) => {
		table.increments("id").primary();
		table.string("name").notNullable();
		table.string("type").notNullable();
		table.string("collection").notNullable();
		table.jsonb("translations").nullable();
		table.integer("order").notNullable();
	});
};

/**
 * @param {import("knex").Knex} knex
 */
exports.down = async function down(knex) {
	await knex.schema.dropTableIfExists("fields");
};
