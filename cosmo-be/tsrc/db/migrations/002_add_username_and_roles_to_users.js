/**
 * @param {import("knex").Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable("users", (table) => {
    table.string("username", 100).unique();
    table.specificType("roles", "text[]").notNullable().defaultTo("{FOCAL_POINT}");
  });
};

/**
 * @param {import("knex").Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable("users", (table) => {
    table.dropColumn("roles");
    table.dropColumn("username");
  });
};
