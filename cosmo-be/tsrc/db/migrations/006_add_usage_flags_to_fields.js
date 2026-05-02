/**
 * @param {import("knex").Knex} knex
 */
exports.up = async function up(knex) {
	await knex.schema.alterTable("fields", (table) => {
		table.boolean("used_for_dashboard").notNullable().defaultTo(false);
		table.boolean("used_for_page").notNullable().defaultTo(false);
	});
};

/**
 * @param {import("knex").Knex} knex
 */
exports.down = async function down(knex) {
	await knex.schema.alterTable("fields", (table) => {
		table.dropColumn("used_for_dashboard");
		table.dropColumn("used_for_page");
	});
};
