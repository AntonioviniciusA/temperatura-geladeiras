import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';

function createDbClient() {
  const url =
    process.env.TURSO_CONNECTION_URL ??
    process.env.TURSO_DATABASE_URL ??
    process.env.DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN ?? process.env.AUTH_TOKEN;

  if (!url || !authToken) {
    throw new Error(
      'TURSO_CONNECTION_URL, TURSO_DATABASE_URL or DATABASE_URL and TURSO_AUTH_TOKEN or AUTH_TOKEN must be provided in the environment',
    );
  }

  return createClient({ url, authToken });
}

export function getDb() {
  return drizzle(createDbClient(), { schema });
}

export async function ensureTables() {
  try {
    const client = createDbClient();

    await client.execute(`
      CREATE TABLE IF NOT EXISTS geladeiras (
        id TEXT PRIMARY KEY,
        codigo TEXT NOT NULL,
        descricao TEXT NOT NULL,
        local TEXT NOT NULL,
        criadoEm TEXT NOT NULL,
        ordem INTEGER DEFAULT 0,
        estado TEXT NOT NULL DEFAULT 'ligada',
        estadoDesde TEXT
      )
    `);

    await client.execute(`
      CREATE TABLE IF NOT EXISTS registros_temperatura (
        id TEXT PRIMARY KEY,
        geladeiraId TEXT NOT NULL,
        temperatura REAL NOT NULL,
        dataHora TEXT NOT NULL,
        FOREIGN KEY (geladeiraId) REFERENCES geladeiras(id)
      )
    `);

    await client.execute(`
      CREATE TABLE IF NOT EXISTS logs (
        id TEXT PRIMARY KEY,
        acao TEXT NOT NULL,
        detalhes TEXT NOT NULL,
        dataHora TEXT NOT NULL
      )
    `);

    try {
      await client.execute('ALTER TABLE geladeiras ADD COLUMN ordem INTEGER DEFAULT 0');
    } catch (error) {
      // coluna já existe ou não aplicável
    }
  } catch (error) {
    console.error('Erro ao criar/migrar tabelas:', error);
  }
}

// Migração aditiva e idempotente. Preserva equipamentos e medições existentes.
let estadoMigration: Promise<void> | undefined;
export function ensureEquipmentStatus(): Promise<void> {
  if (!estadoMigration) estadoMigration = (async () => {
    await ensureTables();
    const client = createDbClient();
    try {
      for (const [campo, ddl] of [
        ["estado", "ALTER TABLE geladeiras ADD COLUMN estado TEXT NOT NULL DEFAULT 'ligada'"],
        ["estadoDesde", "ALTER TABLE geladeiras ADD COLUMN estadoDesde TEXT"],
      ]) {
        const colunas = await client.execute("PRAGMA table_info(geladeiras)");
        if (colunas.rows.some(r => r.name === campo)) continue;
        try { await client.execute(ddl); }
        catch (error) {
          const verificacao = await client.execute("PRAGMA table_info(geladeiras)");
          if (!verificacao.rows.some(r => r.name === campo)) throw error;
        }
      }
    } finally { client.close(); }
  })().catch(error => { estadoMigration = undefined; throw error; });
  return estadoMigration;
}
