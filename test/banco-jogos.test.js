import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco, criarAdm, cadastrar, membro, mudar, idDe } from "./ajuda.js";

let b;
beforeEach(async () => { b = await abrirBanco(); });
afterEach(async () => { await b.fechar(); });
const J = [4, 11, 23, 35, 47, 58];
const lancar = (token, ...jogos) => b.chamar("bolao_lancar", { token, jogos: JSON.stringify(jogos) });
const ver = (token) => b.chamar("bolao_ver", { token });
const dezenas = async (token) => (await ver(token)).jogos?.map((j) => j.dezenas);

// ---- quem pode o quê
test("quem não é adm não consegue nenhuma ação de adm", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  const jogo = (await ver(adm)).jogos[0].id;
  await cadastrar(b, "Bia", "bia");
  const bia = await idDe(b, adm, "bia");
  for (const token of [await membro(b, adm), "token-inventado", null]) {
    for (const [fn, args] of [
      ["bolao_membros", {}], ["bolao_membro", { id: bia, acao: "aprovar", senha: null }],
      ["bolao_lancar", { jogos: "[[1,2,3,4,5,6]]" }], ["bolao_corrigir", { id: jogo, dezenas: [1, 2, 3, 4, 5, 6] }],
      ["bolao_apagar_jogo", { id: jogo }], ["bolao_resultado", { dezenas: [1, 2, 3, 4, 5, 6] }],
      ["bolao_foto_salvar", { dados: "data:image/jpeg;base64,AAAA" }], ["bolao_foto_apagar", { id: 1 }],
    ]) assert.deepEqual(Object.keys(await b.chamar(fn, { token, ...args })).filter((k) => k !== "sair"), ["erro"], fn);
  }
  assert.deepEqual(await dezenas(adm), [J]);
  assert.equal((await ver(adm)).resultado, null);
});
test("o site não alcança as tabelas direto", async () => {
  for (const t of ["pessoas", "sessoes", "jogos", "config", "fotos"])
    await assert.rejects(b.db.transaction(async (tx) => { await tx.query("set local role anon"); await tx.query(`select * from bolao.${t}`); }), /permission denied/);
});

// ---- jogos
test("jogo inválido não salva nenhum da leva", async () => {
  const adm = await criarAdm(b);
  for (const ruim of [[1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 5], [1, 2, 3, 4, 5, 61], [0, 1, 2, 3, 4, 5]])
    assert.match((await lancar(adm, J, ruim)).erro, /Jogo 2/);
  assert.deepEqual(await dezenas(adm), []);
});
test("não lança o mesmo jogo duas vezes", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  assert.match((await lancar(adm, [...J].reverse())).erro, /já está na lista/);
  assert.match((await lancar(adm, [1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1])).erro, /já está na lista/);
  assert.deepEqual(await dezenas(adm), [J]);
});
test("corrige e apaga jogo", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  const { id } = (await ver(adm)).jogos[0];
  await b.chamar("bolao_corrigir", { token: adm, id, dezenas: [6, 5, 4, 3, 2, 1] });
  assert.deepEqual(await dezenas(adm), [[1, 2, 3, 4, 5, 6]]);
  await b.chamar("bolao_apagar_jogo", { token: adm, id });
  assert.deepEqual(await dezenas(adm), []);
});

// ---- resultado e comprovante
test("prêmios: guarda com o resultado, some ao apagar e recusa valor inválido", async () => {
  const adm = await criarAdm(b), por = (dezenas, premios) => b.chamar("bolao_resultado", { token: adm, dezenas, premios });
  const d = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(await por(d, [1000000.5, null, 900]), {});
  assert.deepEqual((await ver(adm)).premios, [1000000.5, null, 900]);
  for (const ruim of [[1, 2], [-1, 0, 0], ["NaN", 0, 0]]) assert.match((await por(d, ruim)).erro, /prêmios/);
  await por(null, [1, 2, 3]);
  assert.equal((await ver(adm)).premios, null);
});
test("resultado: grava, corrige, apaga e exige 6 dezenas", async () => {
  const adm = await criarAdm(b);
  const por = (dezenas) => b.chamar("bolao_resultado", { token: adm, dezenas });
  await por([6, 5, 4, 3, 2, 1]);
  assert.deepEqual((await ver(adm)).resultado, [1, 2, 3, 4, 5, 6]);
  assert.ok((await por([1, 2, 3, 4, 5, 6, 7])).erro);
  await por([1, 2, 3, 4, 5, 7]);
  assert.deepEqual((await ver(adm)).resultado, [1, 2, 3, 4, 5, 7]);
  await por(null);
  assert.equal((await ver(adm)).resultado, null);
});
test("comprovante só abre para quem foi aprovado", async () => {
  const adm = await criarAdm(b);
  const dados = "data:image/jpeg;base64,/9j/AAAA";
  await b.chamar("bolao_foto_salvar", { token: adm, dados });
  const ana = await membro(b, adm);
  const [id] = (await ver(ana)).fotos;
  assert.equal((await b.chamar("bolao_foto", { token: ana, id })).dados, dados);
  assert.equal((await b.chamar("bolao_foto", { token: await cadastrar(b, "Bia", "bia"), id })).dados, undefined);
  await b.chamar("bolao_foto_apagar", { token: adm, id });
  assert.deepEqual((await ver(ana)).fotos, []);
});
test("comprovante que não é foto é recusado", async () => {
  const adm = await criarAdm(b);
  for (const dados of ["data:text/html;base64,AAAA", 'data:image/jpeg;base64,AA" onerror="x'])
    assert.ok((await b.chamar("bolao_foto_salvar", { token: adm, dados })).erro);
});
