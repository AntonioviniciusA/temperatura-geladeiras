import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { getDbClient } from "./db";
import { iniciarConfiguracoes } from "./configuracoes";
import { hashToken } from "./seguranca-senhas";

const COOKIE = "auth_session";
const DURACAO = 7*24*60*60;
export async function sessaoValida() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  await iniciarConfiguracoes();
  const r = await getDbClient().execute({
    sql: "SELECT s.tokenHash FROM sessoes_sistema s JOIN configuracoes_sistema c ON c.id=1 AND c.versaoSessao=s.versao WHERE s.tokenHash=? AND s.expiraEm>?",
    args:[hashToken(token),new Date().toISOString()],
  });
  return r.rows.length===1;
}
export async function criarSessao(versao: number, senhaHash: string) {
  const token = randomBytes(32).toString("hex");
  const agora = new Date().toISOString();
  const expira = new Date(Date.now()+DURACAO*1000).toISOString();
  const resultados = await getDbClient().batch([
    {sql:"DELETE FROM sessoes_sistema WHERE expiraEm<=? OR versao<> (SELECT versaoSessao FROM configuracoes_sistema WHERE id=1)",args:[agora]},
    {sql:"INSERT INTO sessoes_sistema (tokenHash,versao,expiraEm) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM configuracoes_sistema WHERE id=1 AND versaoSessao=? AND senhaAcessoHash=?)",args:[hashToken(token),versao,expira,versao,senhaHash]},
  ],"write");
  if (!resultados[1].rowsAffected) return false;
  (await cookies()).set(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:DURACAO});
  return true;
}
export async function encerrarSessao() {
  const store=await cookies(), token=store.get(COOKIE)?.value;
  if(token && /^[a-f0-9]{64}$/.test(token)) {
    await iniciarConfiguracoes();
    await getDbClient().execute({sql:"DELETE FROM sessoes_sistema WHERE tokenHash=?",args:[hashToken(token)]});
  }
  store.delete(COOKIE);
}
