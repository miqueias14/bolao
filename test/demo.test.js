import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { criarDemo } from "../docs/demo.js";

let d, guardado;
const nova = () => criarDemo({ ler: () => guardado, gravar: (t) => { guardado = t; } });
let tokenAdm;
beforeEach(() => {
  guardado = null; d = nova();
  tokenAdm = d("cadastrar", { nome: "Eu", usuario: "adm", senha: "teste123" }).token;
});
const entrar = (usuario) => d("entrar", { usuario, senha: "teste123" }).token;

test("a primeira conta da versão de teste vira o adm", () => {
  assert.equal(d("ver", { token: tokenAdm }).eu.papel, "adm");
  assert.equal(d("estado").tem_adm, true);
  guardado = null;
  assert.equal(nova()("estado").tem_adm, false);
});
test("já vem com membro, jogos e um pedido esperando", () => {
  assert.equal(d("ver", { token: entrar("adm") }).pendentes, 1);
  const ana = d("ver", { token: entrar("ana") });
  assert.equal(ana.eu.papel, "membro");
  assert.equal(ana.jogos.length, 10);
});
test("cadastro, aprovação e jogos funcionam como no banco de verdade", () => {
  const { token } = d("cadastrar", { nome: "Bia", usuario: " BIA ", senha: "segredo1" });
  assert.equal(d("ver", { token }).jogos, undefined);
  const adm = entrar("adm");
  const { id } = d("membros", { token: adm }).membros.find((m) => m.usuario === "bia");
  d("membro", { token: adm, id, acao: "aprovar" });
  assert.equal(d("ver", { token }).jogos.length, 10);
  d("membro", { token: adm, id, acao: "remover" });
  assert.equal(d("ver", { token }).sair, true);
});
test("membro não consegue ação de adm", () => {
  assert.ok(d("lancar", { token: entrar("ana"), jogos: [[1, 2, 3, 4, 5, 6]] }).erro);
});
test("jogo repetido não salva nenhum da leva", () => {
  const token = entrar("adm");
  assert.match(d("lancar", { token, jogos: [[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]] }).erro, /Jogo 2: já está na lista/);
  assert.equal(d("ver", { token }).jogos.length, 10);
});
test("corrige, apaga, põe resultado e guarda depois de recarregar", () => {
  const token = entrar("adm");
  const [a, b] = d("ver", { token }).jogos;
  d("corrigir", { token, id: a.id, dezenas: [1, 2, 3, 4, 5, 6] });
  d("apagar_jogo", { token, id: b.id });
  d("resultado", { token, dezenas: [1, 2, 3, 4, 5, 6] });
  const r = nova()("ver", { token });
  assert.deepEqual(r.jogos[0].dezenas, [1, 2, 3, 4, 5, 6]);
  assert.equal(r.jogos.length, 9);
  assert.deepEqual(r.resultado, [1, 2, 3, 4, 5, 6]);
});
