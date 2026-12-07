import { Op } from "sequelize";
import sequelize from "../config/database";

/**
 * Case-insensitive LIKE that works on every database we run on.
 * Op.iLike is PostgreSQL-only: on MySQL (production) Sequelize writes
 * `ILIKE`, which is a syntax error, so searches and filters failed with 500.
 * MySQL's LIKE (default collation) and SQLite's LIKE are already
 * case-insensitive, so Op.like does the same job there.
 */
export const ILIKE = (sequelize.getDialect() === "postgres" ? Op.iLike : Op.like) as typeof Op.iLike;
