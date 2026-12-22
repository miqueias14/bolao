import { test } from "node:test";
import assert from "node:assert/strict";
import { juntarJogos, novosJogos } from "../docs/leitor.js";

const p = (texto, x, y, larg = texto.length * 11, alt = 20) => ({ texto, x0: x, y0: y, x1: x + larg, y1: y + alt });
// Um item do carrinho do app da Caixa: números em duas linhas, com concurso e preço em volta.
const item = (y, cima, baixo) => [p("mega", 29, y + 7), p("da", 115, y), p(cima, 260, y), p("R$", 577, y + 2), p("6,00", 615, y + 4),
  p("virada", 28, y + 25), ...baixo.split(" ").reduce((l, t) => [...l, p(t, l.length ? l.at(-1).x1 + 10 : 259, y + 36)], []), p("Concurso", 29, y + 61), p("3100", 150, y + 61)];
const dezenas = (ps) => juntarJogos(ps).jogos.map((j) => j.dezenas);

test("junta as duas linhas de cada jogo do app da Caixa e ignora concurso, preço e relógio", () => {
  const tela = [p("15:39", 48, 28), p("56", 640, 28), ...item(172, "05-08-22-24", "- 40-47"), ...item(334, "05-09-25-44", "-48-59"),
    ...item(496, "05-11-18-29", "53_55"), p("R$", 17, 1525), p("612,00", 60, 1527), p("102", 680, 1517)];
  assert.deepEqual(dezenas(tela), [[5, 8, 22, 24, 40, 47], [5, 9, 25, 44, 48, 59], [5, 11, 18, 29, 53, 55]]);
});
test("jogo cortado na borda do print não entra e é contado", () => {
  const tela = [p("-40-47", 259, 170), ...item(300, "05-09-25-44", "-48-59"), p("05-11-18-29", 260, 462)];
  const r = juntarJogos(tela);
  assert.deepEqual(r.jogos.map((j) => j.dezenas), [[5, 9, 25, 44, 48, 59]]);
  assert.equal(r.cortados, 2);
});
test("aposta com mais de 6 números em duas ou três linhas", () => {
  assert.deepEqual(dezenas([p("01-02-03-04", 260, 100), p("-05-06-07-08", 259, 135), p("-09", 259, 170)]), [[1, 2, 3, 4, 5, 6, 7, 8, 9]]);
});
test("bilhete com um jogo por linha e números soltos", () => {
  const linha = (y, ns) => ns.map((n, i) => p(n, 40 + i * 60, y, 24));
  assert.deepEqual(dezenas([p("A", 10, 50), ...linha(50, ["04", "11", "23", "35", "47", "58"]), p("B", 10, 80), ...linha(80, ["01", "02", "03", "10", "20", "30"])]),
    [[4, 11, 23, 35, 47, 58], [1, 2, 3, 10, 20, 30]]);
});
test("número fora de 1 a 60 ou repetido não vira jogo", () => {
  assert.deepEqual(dezenas([p("02-08-22-94", 260, 100), p("-40-47", 259, 135), p("02-08-22-22", 260, 300), p("-40-47", 259, 335)]), []);
});
test("pula os repetidos e marca para conferir os que parecem erro de leitura", () => {
  const r = novosJogos([
    { dezenas: [1, 2, 3, 4, 5, 6] }, { dezenas: [1, 2, 3, 4, 5, 6] }, { dezenas: [10, 20, 30, 40, 50, 60] },
    { dezenas: [7, 12, 19, 20, 35, 51] }, { dezenas: [7, 12, 19, 20, 35, 57] },
    { dezenas: [8, 9, 11, 13, 15, 17], duvida: true }, { dezenas: [21, 22, 23, 24, 25, 26] },
  ], [[10, 20, 30, 40, 50, 60]]);
  assert.equal(r.repetidos, 2);
  assert.deepEqual(r.novos, [[1, 2, 3, 4, 5, 6], [7, 12, 19, 20, 35, 51], [7, 12, 19, 20, 35, 57], [8, 9, 11, 13, 15, 17], [21, 22, 23, 24, 25, 26]]);
  assert.deepEqual(r.conferir, [[7, 12, 19, 20, 35, 51], [7, 12, 19, 20, 35, 57], [8, 9, 11, 13, 15, 17]]);
});
