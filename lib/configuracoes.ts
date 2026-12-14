import { getDbClient } from "./db";
import { hashSenha } from "./seguranca-senhas";

export type ConfiguracaoDb = {
  senhaAcessoHash: string; senhaMestreHash: string | null; versaoSessao: number;
  historicoDias: number | null; historicoInicio: string | null; logsDias: number | null; ultimaLimpeza: string | null;
};
let inicializacao: Promise<void> | undefined;
export function iniciarConfiguracoes() {
  if (!inicializacao) inicializacao = (async () => {
    const db = getDbClient();
    await db.batch([
      "CREATE TABLE IF NOT EXISTS configuracoes_sistema (id INTEGER PRIMARY KEY CHECK(id=1), senhaAcessoHash TEXT NOT NULL, senhaMestreHash TEXT, versaoSessao INTEGER NOT NULL DEFAULT 1, historicoDias INTEGER, historicoInicio TEXT, logsDias INTEGER DEFAULT 30, ultimaLimpeza TEXT)",
      "CREATE TABLE IF NOT EXISTS sessoes_sistema (tokenHash TEXT PRIMARY KEY, versao INTEGER NOT NULL, expiraEm TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS tentativas_sistema (escopo TEXT PRIMARY KEY, quantidade INTEGER NOT NULL, inicio INTEGER NOT NULL)"
    ], "write");
    if (!(await db.execute("PRAGMA table_info(configuracoes_sistema)")).rows.some(r=>r.name==="historicoInicio")) {
      try { await db.execute("ALTER TABLE configuracoes_sistema ADD COLUMN historicoInicio TEXT"); }
      catch(e) { if(!(await db.execute("PRAGMA table_info(configuracoes_sistema)")).rows.some(r=>r.name==="historicoInicio")) throw e; }
    }
    if (!(await db.execute("SELECT id FROM configuracoes_sistema WHERE id=1")).rows.length) {
      const acesso = await hashSenha(process.env.ADMIN_PASSWORD || "admin123");
      const mestre = process.env.MASTER_PASSWORD ? await hashSenha(process.env.MASTER_PASSWORD) : null;
      await db.execute({sql:"INSERT OR IGNORE INTO configuracoes_sistema (id, senhaAcessoHash, senhaMestreHash) VALUES (1,?,?)",args:[acesso,mestre]});
    }
  })().catch(e => { inicializacao=undefined; throw e; });
  return inicializacao;
}
export async function lerConfiguracoes(): Promise<ConfiguracaoDb> {
  await iniciarConfiguracoes();
  const result = await getDbClient().execute("SELECT senhaAcessoHash, senhaMestreHash, versaoSessao, historicoDias, historicoInicio, logsDias, ultimaLimpeza FROM configuracoes_sistema WHERE id=1");
  return result.rows[0] as unknown as ConfiguracaoDb;
}
// Limite persistente: dez tentativas por janela de cinco minutos para cada operação sensível.
export async function permitirTentativa(escopo: string) {
  await iniciarConfiguracoes();
  const agora = Date.now();
  const r = await getDbClient().execute({
    sql: "INSERT INTO tentativas_sistema (escopo, quantidade, inicio) VALUES (?,1,?) ON CONFLICT(escopo) DO UPDATE SET quantidade=CASE WHEN inicio<=? THEN 1 ELSE quantidade+1 END, inicio=CASE WHEN inicio<=? THEN excluded.inicio ELSE inicio END WHERE inicio<=? OR quantidade<10 RETURNING quantidade",
    args:[escopo,agora,agora-300000,agora-300000,agora-300000],
  });
  return r.rows.length > 0;
}
export async function limparTentativas(escopo: string) {
  await getDbClient().execute({sql:"DELETE FROM tentativas_sistema WHERE escopo=?",args:[escopo]});
}
