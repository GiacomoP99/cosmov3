/**
 * @param {import("knex").Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable("entity_inventory", (table) => {
    table.increments("id").primary();
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());

    // Polymorphic many-to-any relation: target collection + target id.
    table
      .enu("entity_collection", ["type_application", "type_asset"], {
        useNative: false,
        enumName: "entity_inventory_collection_type"
      })
      .notNullable();
    table.integer("entity_id").notNullable();

    table.index(["entity_collection", "entity_id"], "entity_inventory_entity_idx");
  });
};

/**
 * @param {import("knex").Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists("entity_inventory");
};
