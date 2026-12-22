import { test } from "node:test";
import assert from "node:assert/strict";
import { lerJogos, lerDezenas } from "../docs/dezenas.js";

test("lê um jogo por linha, em qualquer formato comum", () => {
  const r = lerJogos("Jogo 1: 58 04 11 23 35 47\n\n2) 01-02-03-04-05-06\n60, 59, 58, 57, 56, 55, 54");
  assert.deepEqual(r, { erros: [], jogos: [[4, 11, 23, 35, 47, 58], [1, 2, 3, 4, 5, 6], [54, 55, 56, 57, 58, 59, 60]] });
});
test("não confunde a primeira dezena com numeração", () => {
  assert.deepEqual(lerJogos("01. 05. 12. 20. 30. 40. 50").jogos, [[1, 5, 12, 20, 30, 40, 50]]);
});
for (const [nome, linha, aviso] of [
  ["com 5 números", "1 2 3 4 5", /5 números/],
  ["com número repetido", "1 2 3 4 5 5", /5 está repetido/],
  ["com número acima de 60", "1 2 3 4 5 61", /61/],
  ["com zero", "0 1 2 3 4 5", /entre 1 e 60/],
  ["com mais de 20 números", Array.from({ length: 21 }, (_, i) => i + 1).join(" "), /20/],
]) test(`recusa jogo ${nome} e diz a linha`, () => {
  const r = lerJogos(`1 2 3 4 5 6\n${linha}`);
  assert.equal(r.erros.length, 1);
  assert.match(r.erros[0], /^Linha 2:/);
  assert.match(r.erros[0], aviso);
});
test("o resultado precisa de exatamente 6 dezenas", () => {
  assert.deepEqual(lerDezenas("6 5 4 3 2 1", 6, 6).dezenas, [1, 2, 3, 4, 5, 6]);
  assert.match(lerDezenas("1 2 3 4 5 6 7", 6, 6).erro, /7 números/);
});
