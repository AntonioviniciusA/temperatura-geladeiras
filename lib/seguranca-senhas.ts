import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
const derivar = promisify(scrypt);
export function senhaValida(senha: unknown): senha is string {
  return typeof senha === "string" && senha.length >= 8 && senha.length <= 256 && senha.trim().length >= 8;
}
export async function hashSenha(senha: string) {
  const sal = randomBytes(16).toString("hex");
  const hash = await derivar(senha, sal, 64) as Buffer;
  return `scrypt:${sal}:${hash.toString("hex")}`;
}
export async function conferirSenha(senha: unknown, hash: string | null) {
  if (typeof senha !== "string" || senha.length > 256 || !hash) return false;
  const [alg, sal, valor] = hash.split(":");
  if (alg !== "scrypt" || !/^[a-f0-9]{32}$/.test(sal || "") || !/^[a-f0-9]{128}$/.test(valor || "")) return false;
  const calculado = await derivar(senha, sal, 64) as Buffer;
  return timingSafeEqual(calculado, Buffer.from(valor,"hex"));
}
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
