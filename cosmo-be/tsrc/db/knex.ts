import dotenv from "dotenv";
import knex, { Knex } from "knex";

dotenv.config();

const dbConfig: Knex.Config = {
  client: "pg",
  connection: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  }
};

export const db = knex(dbConfig);
