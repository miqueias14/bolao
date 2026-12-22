import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const SQL = readFileSync(new URL("../banco/banco.sql", import.meta.url), "utf8");

// Um Postgres de verdade, com os mesmos papéis que o Supabase já traz prontos.
// Monta o Postgres vazio uma vez por arquivo; cada teste começa de uma cópia dele.
let vazio;
async function postgresVazio() {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  const copia = await db.dumpDataDir("none");
  await db.close();
  return copia;
}

export async function abrirBanco() {
  vazio ??= postgresVazio();
  const db = await PGlite.create({ extensions: { pgcrypto }, loadDataDir: await vazio });
  await db.exec("create role anon; create role authenticated; create schema extensions; grant usage on schema extensions to anon;" +
    // O Supabase pode liberar sozinho tudo o que nasce no esquema public.
    "grant usage on schema public to anon; alter default privileges in schema public grant all on tables to anon; alter default privileges in schema public grant all on functions to anon;");
  await db.exec(SQL);
  // Chama como o site chama: papel anon, pela função pública.
  const chamar = async (fn, args = {}) => {
    const nomes = Object.keys(args);
    const lista = nomes.map((n, i) => `${n} => $${i + 1}`).join(", ");
    return db.transaction(async (tx) => {
      await tx.query("set local role anon");
      const r = await tx.query(`select public.${fn}(${lista}) as r`, nomes.map((n) => args[n]));
      return r.rows[0].r;
    });
  };
  return { db, chamar, sql: SQL, fechar: () => db.close() };
}

// A primeira conta de um banco vazio vira o adm.
export async function criarAdm(b) {
  return (await b.chamar("bolao_cadastrar", { nome: "Chefe", usuario: "chefe", senha: "senha-do-adm", telefone: "85988887777" })).token;
}
export async function cadastrar(b, nome = "Ana Souza", usuario = "ana", senha = "segredo1", telefone = "(85) 99999-1234") {
  return (await b.chamar("bolao_cadastrar", { nome, usuario, senha, telefone })).token;
}
export async function idDe(b, adm, usuario) {
  return (await b.chamar("bolao_membros", { token: adm })).membros.find((m) => m.usuario === usuario)?.id;
}
export async function mudar(b, adm, usuario, acao, { senha = null, valor = acao === "aprovar" ? 60 : null } = {}) {
  return b.chamar("bolao_membro", { token: adm, id: await idDe(b, adm, usuario), acao, senha, valor });
}
export async function membro(b, adm, usuario = "ana") {
  const t = await cadastrar(b, "Ana Souza", usuario);
  await mudar(b, adm, usuario, "aprovar");
  return t;
}
