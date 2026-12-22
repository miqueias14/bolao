import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// O Supabase recusa, pela API, UPDATE e DELETE sem WHERE, mesmo dentro das funções.
// O Postgres dos testes não recusa, então a conferência é pelo texto.
test("nenhum update ou delete do banco fica sem where", () => {
  const sql = readFileSync(new URL("../banco/banco.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
  const ruins = sql.split(";").map((c) => c.match(/(^|\s)((update\s+bolao\.|delete\s+from\s+)[\s\S]*)$/i)?.[2]).filter((c) => c && !/\bwhere\b/i.test(c));
  assert.deepEqual(ruins, []);
});
