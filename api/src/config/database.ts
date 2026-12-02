import { Sequelize, Dialect } from "sequelize";
import dotenv from "dotenv";

dotenv.config();

/**
 * Dialect selection:
 * Supports SQLite (for tests), DATABASE_URL connection string,
 * PostgreSQL (e.g. Supabase), or MySQL (default).
 */
const envDialect =
  process.env.DB_DIALECT ||
  (process.env.DB_PORT === "3306"
    ? "mysql"
    : process.env.DB_PORT === "5432" ||
      process.env.DB_HOST?.includes("supabase") ||
      process.env.DATABASE_URL?.startsWith("postgres")
    ? "postgres"
    : "mysql");
const dialect: Dialect = (process.env.TEST_DIALECT as Dialect) || (envDialect as Dialect);
const isSqlite = dialect === "sqlite";
const isMysql = dialect === "mysql";
const isPostgres = dialect === "postgres";

const DB_HOST = process.env.DB_HOST;
const DB_USER = process.env.DB_USER;
const DB_PASS = process.env.DB_PASS; // never default a credential in source
const DB_NAME = process.env.DB_NAME || "postgres";
const DB_PORT = Number(process.env.DB_PORT) || 5432;

if (!isSqlite && !process.env.DATABASE_URL && (!DB_HOST || !DB_USER || !DB_PASS)) {
  throw new Error(
    "Database configuration error: Missing required database environment variables (DATABASE_URL or DB_HOST, DB_USER, DB_PASS). Please configure them in environment variables or your hosting provider's secret store."
  );
}

/**
 * Slow-query log: only queries slower than DB_SLOW_QUERY_MS (default 1000 ms)
 * are printed, with quoted values replaced by ? so no customer data, amounts
 * or passwords reach the logs. Set DB_SLOW_QUERY_MS=0 to turn it off.
 */
const SLOW_QUERY_MS = process.env.DB_SLOW_QUERY_MS === undefined ? 1000 : Number(process.env.DB_SLOW_QUERY_MS);
const slowQueryLog =
  SLOW_QUERY_MS > 0
    ? (sql: string, ms?: number) => {
        if (typeof ms !== "number" || ms < SLOW_QUERY_MS) return;
        const shape = sql
          .replace(/^Executed \([^)]*\):\s*/, "")
          .replace(/'(?:[^'\\]|\\.)*'/g, "?")
          .replace(/\d+(\.\d+)?/g, "?")
          .slice(0, 200);
        console.warn(`🐢 Slow query ${ms} ms: ${shape}`);
      }
    : false;

/** Connection pool; DB_POOL_MAX lets you lower it if the MySQL host limits connections. */
const POOL = {
  max: Number(process.env.DB_POOL_MAX) || 10,
  min: 0,
  acquire: 30000,
  idle: 10000,
  evict: 10000,
};

export const sequelize = isSqlite
  ? new Sequelize({
      dialect: "sqlite",
      storage: process.env.DB_STORAGE || ":memory:",
      logging: false,
      define: { underscored: true, timestamps: true },
      pool: { max: 1, min: 1, idle: Infinity, acquire: 60000 },
    })
  : process.env.DATABASE_URL
  ? new Sequelize(process.env.DATABASE_URL, {
      dialect: "postgres",
      logging: slowQueryLog,
      benchmark: SLOW_QUERY_MS > 0,
      dialectOptions: {
        ssl: process.env.DB_SSL === "false"
          ? false
          : {
              require: true,
              rejectUnauthorized: false,
            },
      },
      define: {
        underscored: true,
        timestamps: true,
      },
      pool: POOL,
    })
  : new Sequelize(
      DB_NAME,
      DB_USER!,
      DB_PASS!,
      {
        host: DB_HOST,
        port: DB_PORT,
        dialect: isMysql ? "mysql" : "postgres",
        logging: slowQueryLog,
        benchmark: SLOW_QUERY_MS > 0,
        dialectOptions: isPostgres
          ? {
              ssl: process.env.DB_SSL === "false"
                ? false
                : {
                    require: true,
                    rejectUnauthorized: false,
                  },
            }
          : (process.env.DB_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {}),
        define: {
          underscored: true, // created_at / updated_at, owner_id / shop_id etc.
          timestamps: true,
        },
        pool: POOL,
      }
    );

export default sequelize;

