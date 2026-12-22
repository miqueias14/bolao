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

// ---- primeiro acesso do adm
test("a primeira conta vira o adm, já aprovada", async () => {
  assert.equal((await b.chamar("bolao_estado")).tem_adm, false);
  const { eu } = await ver(await cadastrar(b));
  assert.deepEqual([eu.papel, eu.situacao], ["adm", "aprovado"]);
  assert.equal((await b.chamar("bolao_estado")).tem_adm, true);
});
test("da segunda conta em diante é membro esperando aprovação", async () => {
  await criarAdm(b);
  for (const u of ["bia", "caio"]) {
    const { eu } = await ver(await cadastrar(b, "Pessoa", u));
    assert.deepEqual([eu.papel, eu.situacao], ["membro", "pendente"]);
  }
});
test("o banco não aceita um segundo adm nem por engano", async () => {
  await criarAdm(b);
  await cadastrar(b);
  await assert.rejects(b.db.exec("update bolao.pessoas set papel = 'adm' where usuario = 'ana'"), /unique/);
});
test("cadastro com erro não gasta a vaga do adm", async () => {
  await b.chamar("bolao_cadastrar", { nome: "Ana", usuario: "ana", senha: "123", telefone: "85999991234" });
  assert.equal((await ver(await criarAdm(b))).eu.papel, "adm");
});
test("rodar o SQL de novo não apaga nada", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  await b.db.exec(b.sql);
  assert.deepEqual(await dezenas(adm), [J]);
});

// ---- cadastro e aprovação
test("cadastro novo fica pendente e não recebe os jogos", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  const r = await ver(await cadastrar(b));
  assert.equal(r.eu.situacao, "pendente");
  assert.equal(r.jogos, undefined);
});
test("depois de aprovada a pessoa recebe os jogos", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  assert.deepEqual(await dezenas(await membro(b, adm)), [J]);
});
test("recusada não recebe os jogos", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, J);
  const ana = await cadastrar(b);
  await mudar(b, adm, "ana", "recusar");
  const r = await ver(ana);
  assert.equal(r.eu.situacao, "recusado");
  assert.equal(r.jogos, undefined);
});
test("removida perde o acesso na hora", async () => {
  const adm = await criarAdm(b);
  const ana = await membro(b, adm);
  await mudar(b, adm, "ana", "remover");
  assert.equal((await ver(ana)).sair, true);
});
test("adm não se remove", async () => {
  const adm = await criarAdm(b);
  assert.ok((await mudar(b, adm, "chefe", "remover")).erro);
  assert.equal((await ver(adm)).eu.papel, "adm");
});
test("não repete usuário, mesmo com acento, espaço ou maiúscula", async () => {
  await cadastrar(b, "José", "jose");
  assert.match((await b.chamar("bolao_cadastrar", { nome: "Outro", usuario: " JOSÉ ", senha: "segredo1", telefone: "85999991234" })).erro, /já existe/);
});
test("recusa senha curta", async () => {
  assert.match((await b.chamar("bolao_cadastrar", { nome: "Ana", usuario: "ana", senha: "12345", telefone: "85999991234" })).erro, /6/);
});

// ---- quanto cada um pagou
test("só o adm recebe a soma e quantos entraram; o membro não recebe valor nenhum", async () => {
  const adm = await criarAdm(b);
  const ana = await membro(b, adm);
  await cadastrar(b, "Bia", "bia");
  await mudar(b, adm, "bia", "aprovar", { valor: 120 });
  const r = await ver(adm);
  assert.deepEqual([r.total, r.participantes], [180, 2]);
  assert.deepEqual(Object.keys(await ver(ana)).sort(), ["eu", "fotos", "jogos", "resultado"]);
});
test("não aprova com menos de 60 reais", async () => {
  const adm = await criarAdm(b);
  const ana = await cadastrar(b);
  for (const valor of [59, null]) assert.match((await mudar(b, adm, "ana", "aprovar", { valor })).erro, /60/);
  assert.equal((await ver(ana)).eu.situacao, "pendente");
});
test("quem está esperando ou foi recusado não entra na soma", async () => {
  const adm = await criarAdm(b);
  await membro(b, adm);
  await cadastrar(b, "Bia", "bia");
  await mudar(b, adm, "ana", "recusar");
  const r = await ver(adm);
  assert.deepEqual([r.total, r.participantes], [0, 0]);
});
test("adm corrige um valor e anota o próprio", async () => {
  const adm = await criarAdm(b);
  await membro(b, adm);
  await mudar(b, adm, "ana", "valor", { valor: 200 });
  await mudar(b, adm, "chefe", "valor", { valor: 60 });
  assert.ok((await mudar(b, adm, "ana", "valor", { valor: 10 })).erro);
  const r = await ver(adm);
  assert.deepEqual([r.total, r.participantes], [260, 2]);
});

// ---- outros adms
async function comOutroAdm() {
  const chefe = await criarAdm(b);
  await mudar(b, chefe, "chefe", "valor", { valor: 500 });
  const ana = await membro(b, chefe);
  assert.deepEqual(await mudar(b, chefe, "ana", "promover"), {});
  return { chefe, ana, idChefe: await idDe(b, chefe, "chefe") };
}
test("o principal torna um membro adm, e ele passa a ter as funções de adm", async () => {
  const { ana } = await comOutroAdm();
  await cadastrar(b, "Bia", "bia");
  assert.deepEqual(await mudar(b, ana, "bia", "aprovar"), {});
  assert.equal((await b.chamar("bolao_lancar", { token: ana, jogos: "[[1,2,3,4,5,6]]" })).salvos, 1);
  assert.deepEqual(await b.chamar("bolao_resultado", { token: ana, dezenas: [1, 2, 3, 4, 5, 6] }), {});
  assert.equal((await ver(ana)).eu.papel, "adm");
});
test("o outro adm não recebe nada do principal: nem na lista, nem na soma", async () => {
  const { chefe, ana } = await comOutroAdm();
  const lista = await b.chamar("bolao_membros", { token: ana });
  assert.deepEqual(lista.membros.map((m) => m.usuario), ["ana"]);
  const r = await ver(ana);
  assert.deepEqual([r.total, r.participantes], [60, 1]);
  assert.equal(r.eu.principal, false);
  assert.equal((await ver(chefe)).total, 560);
});
test("o outro adm não consegue mexer no principal, nem sabendo o número dele", async () => {
  const { chefe, ana, idChefe } = await comOutroAdm();
  for (const acao of ["remover", "senha", "valor", "recusar", "aprovar", "rebaixar", "promover"])
    assert.match((await b.chamar("bolao_membro", { token: ana, id: idChefe, acao, senha: "tomeiconta", valor: 60 })).erro, /não está mais na lista/, acao);
  const r = await ver(chefe);
  assert.equal(r.eu.principal, true);
  assert.equal(r.total, 560);
});
test("só o principal nomeia, tira ou altera outros adms", async () => {
  const { chefe, ana } = await comOutroAdm();
  for (const u of ["bia", "caio"]) { await cadastrar(b, u, u); await mudar(b, chefe, u, "aprovar"); }
  await mudar(b, chefe, "caio", "promover");
  assert.match((await mudar(b, ana, "bia", "promover")).erro, /principal/);
  for (const acao of ["rebaixar", "remover", "recusar", "senha", "valor"])
    assert.match((await mudar(b, ana, "caio", acao, { senha: "tomeiconta", valor: 60 })).erro, /principal/, acao);
  assert.deepEqual(await mudar(b, ana, "ana", "senha", { senha: "minhanova" }), {});
  assert.match((await mudar(b, ana, "ana", "remover")).erro, /principal/);
});
test("quem deixa de ser adm volta a ser membro na hora", async () => {
  const { chefe, ana } = await comOutroAdm();
  await mudar(b, chefe, "ana", "rebaixar");
  assert.ok((await b.chamar("bolao_membros", { token: ana })).erro);
  const r = await ver(ana);
  assert.deepEqual([r.eu.papel, r.total], ["membro", undefined]);
});
test("não torna adm quem ainda não foi aprovado", async () => {
  const chefe = await criarAdm(b);
  await cadastrar(b);
  assert.match((await mudar(b, chefe, "ana", "promover")).erro, /aprove/i);
});
test("recusar ou remover um adm tira os poderes dele", async () => {
  const { chefe, ana } = await comOutroAdm();
  await mudar(b, chefe, "ana", "recusar");
  assert.ok((await b.chamar("bolao_membros", { token: ana })).erro);
});

// ---- telefone
test("telefone é guardado só com DDD e número, e só o adm recebe", async () => {
  const adm = await criarAdm(b);
  const ana = await cadastrar(b, "Ana", "ana", "segredo1", "+55 (85) 99999-1234");
  await mudar(b, adm, "ana", "aprovar");
  const { membros } = await b.chamar("bolao_membros", { token: adm });
  assert.equal(membros.find((m) => m.usuario === "ana").telefone, "85999991234");
  assert.ok(!JSON.stringify(await ver(ana)).includes("99999"));
});
test("não aceita cadastro sem telefone completo com DDD", async () => {
  for (const telefone of ["", null, "99999-1234", "0123456789", "859999912345678"]) {
    const r = await b.chamar("bolao_cadastrar", { nome: "Ana", usuario: "ana", senha: "segredo1", telefone });
    assert.match(r.erro, /DDD/, String(telefone));
  }
});

// ---- login
test("entra com a senha certa, mesmo digitando acento no usuário", async () => {
  await cadastrar(b, "Miquéias", "miqueias");
  const r = await b.chamar("bolao_entrar", { usuario: "Miquéias ", senha: "segredo1" });
  assert.equal((await ver(r.token)).eu.usuario, "miqueias");
});
test("senha errada não entra", async () => {
  await cadastrar(b);
  const r = await b.chamar("bolao_entrar", { usuario: "ana", senha: "errada1" });
  assert.ok(r.erro); assert.equal(r.token, undefined);
});
test("dez erros seguidos bloqueiam até a senha certa", async () => {
  await cadastrar(b);
  for (let i = 0; i < 10; i++) await b.chamar("bolao_entrar", { usuario: "ana", senha: "errada" + i });
  assert.match((await b.chamar("bolao_entrar", { usuario: "ana", senha: "segredo1" })).erro, /minutos/);
});
test("o bloqueio acaba depois de 15 minutos", async () => {
  await cadastrar(b);
  for (let i = 0; i < 10; i++) await b.chamar("bolao_entrar", { usuario: "ana", senha: "errada" + i });
  await b.db.exec("update bolao.tentativas set desde = desde - interval '16 minutes'");
  assert.ok((await b.chamar("bolao_entrar", { usuario: "ana", senha: "segredo1" })).token);
});
test("sair encerra a sessão no banco", async () => {
  const t = await cadastrar(b);
  await b.chamar("bolao_sair", { token: t });
  assert.equal((await ver(t)).sair, true);
});
test("nova senha dada pelo adm derruba a sessão antiga", async () => {
  const adm = await criarAdm(b);
  const ana = await membro(b, adm);
  await mudar(b, adm, "ana", "senha", { senha: "novasenha" });
  assert.equal((await ver(ana)).sair, true);
  assert.ok((await b.chamar("bolao_entrar", { usuario: "ana", senha: "novasenha" })).token);
});
test("senha e token não ficam guardados em texto", async () => {
  const t = await cadastrar(b, "Ana", "ana", "segredo-visivel");
  const tudo = JSON.stringify([(await b.db.query("select * from bolao.pessoas")).rows, (await b.db.query("select * from bolao.sessoes")).rows]);
  assert.ok(!tudo.includes("segredo-visivel")); assert.ok(!tudo.includes(t));
});

