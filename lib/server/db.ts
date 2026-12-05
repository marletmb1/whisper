import "server-only";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "@/lib/db/schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// Pool por WebSocket: soporta transacciones (Better Auth las usa al registrar usuarios).
const pool = new Pool({ connectionString: url });

export const db = drizzle({ client: pool, schema });
export { schema };
