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

let clientCompartilhado: ReturnType<typeof createDbClient> | undefined;
export function getDbClient() {
  return clientCompartilhado ??= createDbClient();
}
export function getDb() {
  return drizzle(getDbClient(), { schema });
}

export async function ensureTables() {
  const client = createDbClient();
  try {

    await client.execute(`
      CREATE TABLE IF NOT EXISTS geladeiras (
        id TEXT PRIMARY KEY,
        codigo TEXT NOT NULL,
        descricao TEXT NOT NULL,
        local TEXT NOT NULL,
        criadoEm TEXT NOT NULL,
        ordem INTEGER DEFAULT 0,
        estado TEXT NOT NULL DEFAULT 'ligada',
        estadoDesde TEXT,
        primeiraMedicaoEm TEXT
      )
    `);

    await client.execute(`
      CREATE TABLE IF NOT EXISTS registros_temperatura (
        id TEXT PRIMARY KEY,
        geladeiraId TEXT NOT NULL,
        temperatura REAL NOT NULL,
        origem TEXT NOT NULL DEFAULT 'medicao',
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
    throw error;
  } finally { client.close(); }
}

// Migração aditiva e idempotente. Preserva equipamentos e medições existentes.
let estadoMigration: Promise<void> | undefined;
export function ensureEquipmentStatus(): Promise<void> {
  if (!estadoMigration) estadoMigration = (async () => {
    await ensureTables();
    const client = createDbClient();
    try {
      for (const [campo, ddl] of [
        ["limiteMin", "ALTER TABLE geladeiras ADD COLUMN limiteMin REAL"],
        ["limiteMax", "ALTER TABLE geladeiras ADD COLUMN limiteMax REAL"],
        ["estado", "ALTER TABLE geladeiras ADD COLUMN estado TEXT NOT NULL DEFAULT 'ligada'"],
        ["estadoDesde", "ALTER TABLE geladeiras ADD COLUMN estadoDesde TEXT"],
        ["primeiraMedicaoEm", "ALTER TABLE geladeiras ADD COLUMN primeiraMedicaoEm TEXT"],
      ]) {
        const colunas = await client.execute("PRAGMA table_info(geladeiras)");
        if (colunas.rows.some(r => r.name === campo)) continue;
        try { await client.execute(ddl); }
        catch (error) {
          const verificacao = await client.execute("PRAGMA table_info(geladeiras)");
          if (!verificacao.rows.some(r => r.name === campo)) throw error;
        }
      }
      const colunasRegistro = await client.execute("PRAGMA table_info(registros_temperatura)");
      if (!colunasRegistro.rows.some(r => r.name === "origem")) {
        try { await client.execute("ALTER TABLE registros_temperatura ADD COLUMN origem TEXT NOT NULL DEFAULT 'medicao'"); }
        catch (error) {
          const verificacao = await client.execute("PRAGMA table_info(registros_temperatura)");
          if (!verificacao.rows.some(r => r.name === "origem")) throw error;
        }
      }
      await client.execute("CREATE INDEX IF NOT EXISTS idx_registro_geladeira_data ON registros_temperatura(geladeiraId, dataHora)");
      // O preenchimento legado de datas sem horário gravava meia-noite UTC.
      // Reposiciona a data civil informada para meio-dia em Brasília, sem alterar o valor.
      await client.execute("CREATE TABLE IF NOT EXISTS migracoes_sistema (id TEXT PRIMARY KEY)");
      await client.batch([
        "UPDATE registros_temperatura SET dataHora=substr(dataHora,1,10)||'T15:00:00.000Z' WHERE substr(dataHora,11) IN ('T00:00:00.000Z','T00:00:00Z') AND NOT EXISTS (SELECT 1 FROM migracoes_sistema WHERE id='datas-legadas-brasilia-v1')",
        "INSERT OR IGNORE INTO migracoes_sistema (id) VALUES ('datas-legadas-brasilia-v1')"
      ],"write");
      await client.execute("UPDATE geladeiras SET primeiraMedicaoEm=(SELECT MIN(dataHora) FROM registros_temperatura r WHERE r.geladeiraId=geladeiras.id AND r.origem='medicao') WHERE primeiraMedicaoEm IS NULL");
      await client.execute("CREATE TRIGGER IF NOT EXISTS registrar_primeira_medicao AFTER INSERT ON registros_temperatura WHEN NEW.origem='medicao' BEGIN UPDATE geladeiras SET primeiraMedicaoEm=NEW.dataHora WHERE id=NEW.geladeiraId AND (primeiraMedicaoEm IS NULL OR NEW.dataHora<primeiraMedicaoEm); END");
    } finally { client.close(); }
  })().catch(error => { estadoMigration = undefined; throw error; });
  return estadoMigration;
}
