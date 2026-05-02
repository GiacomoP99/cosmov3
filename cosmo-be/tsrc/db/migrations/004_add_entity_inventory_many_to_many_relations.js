/**
 * @param {import("knex").Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable("entity_inventory_over_entities", (table) => {
    table.increments("id").primary();
    table
      .integer("entity_inventory_id")
      .notNullable()
      .references("id")
      .inTable("entity_inventory")
      .onDelete("CASCADE");
    table
      .integer("related_entity_inventory_id")
      .notNullable()
      .references("id")
      .inTable("entity_inventory")
      .onDelete("CASCADE");

    table.unique(
      ["entity_inventory_id", "related_entity_inventory_id"],
      "entity_inventory_over_entities_unique"
    );
  });

  await knex.schema.createTable("entity_inventory_same_level_entities", (table) => {
    table.increments("id").primary();
    table
      .integer("entity_inventory_id")
      .notNullable()
      .references("id")
      .inTable("entity_inventory")
      .onDelete("CASCADE");
    table
      .integer("related_entity_inventory_id")
      .notNullable()
      .references("id")
      .inTable("entity_inventory")
      .onDelete("CASCADE");

    table.unique(
      ["entity_inventory_id", "related_entity_inventory_id"],
      "entity_inventory_same_level_entities_unique"
    );
  });

  await knex.schema.createTable("entity_inventory_under_entities", (table) => {
    table.increments("id").primary();
    table
      .integer("entity_inventory_id")
      .notNullable()
      .references("id")
      .inTable("entity_inventory")
      .onDelete("CASCADE");
    table
      .integer("related_entity_inventory_id")
      .notNullable()
      .references("id")
      .inTable("entity_inventory")
      .onDelete("CASCADE");

    table.unique(
      ["entity_inventory_id", "related_entity_inventory_id"],
      "entity_inventory_under_entities_unique"
    );
  });
};

/**
 * @param {import("knex").Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists("entity_inventory_under_entities");
  await knex.schema.dropTableIfExists("entity_inventory_same_level_entities");
  await knex.schema.dropTableIfExists("entity_inventory_over_entities");
};
