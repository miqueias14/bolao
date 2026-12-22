// Abre o site num Chrome de verdade, em tamanho de celular, com o banco de teste atrás.
import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { abrirBanco, criarAdm, cadastrar, membro } from "./ajuda.js";

const TIPOS = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2", svg: "image/svg+xml", png: "image/png" };
let nav, b, srv, url, ctxs, erros, ligado;
before(async () => { nav = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" }); });
after(() => nav.close());
beforeEach(async () => {
  b = await abrirBanco(); ctxs = []; erros = []; ligado = true;
  srv = http.createServer(async (req, res) => {
    try {
      const rpc = req.url.match(/^\/rest\/v1\/rpc\/(\w+)$/);
      if (rpc) {
        let corpo = ""; for await (const c of req) corpo += c;
        assert.equal(req.headers.apikey, "sb_publishable_teste");
        const args = JSON.parse(corpo);
        if (args.jogos) args.jogos = JSON.stringify(args.jogos);
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify(await b.chamar(rpc[1], args)));
      }
      const nome = req.url.split("?")[0].replace(/^\/bolao\//, "") || "index.html";
      res.setHeader("content-type", TIPOS[nome.split(".").pop()] || "text/plain");
      if (nome === "config.js") return res.end(`export const URL_DO_BANCO = "${ligado ? url : ""}"; export const CHAVE_PUBLICA = "sb_publishable_teste";`);
      let arq = await readFile(new URL("../docs/" + nome, import.meta.url));
      if (nome === "index.html") arq = arq.toString().replace("https://*.supabase.co", url);
      res.end(arq);
    } catch (e) { res.statusCode = 404; res.end(String(e)); }
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${srv.address().port}`;
});
afterEach(async () => {
  for (const c of ctxs) await c.close();
  srv.closeAllConnections(); srv.close(); await b.fechar();
  assert.deepEqual(erros, []);
});
async function celular(token, hash = "") {
  const c = await nav.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  ctxs.push(c);
  if (token) await c.addInitScript((t) => localStorage.setItem("bolao_token", t), token);
  const p = await c.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => erros.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.location().url)) erros.push(m.text()); });
  await p.goto(`${url}/bolao/${hash}`);
  return p;
}
const foto = async (p, nome) => { if (process.env.FOTOS) { await p.waitForTimeout(150); await p.screenshot({ path: `${process.env.FOTOS}/${nome}.png`, fullPage: true }); } };
const semRolagemLateral = async (p) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "rolagem lateral");
const lancar = (token, ...jogos) => b.chamar("bolao_lancar", { token, jogos: JSON.stringify(jogos) });

test("do cadastro até ver os jogos", async () => {
  const p = await celular();
  await p.getByText("A primeira conta é a do adm").waitFor();
  await p.getByLabel("Seu nome").fill("Chefe");
  await p.getByLabel("Telefone").fill("85 98888-7777");
  await p.getByLabel("Usuário").fill("chefe");
  await p.getByLabel("Senha").fill("senha-do-adm");
  await foto(p, "primeira-conta");
  await p.getByRole("button", { name: "Criar minha conta de adm" }).click();
  await p.getByLabel("Um jogo por linha").fill("1 2 3 4 5");
  await p.getByRole("button", { name: "Salvar jogos" }).click();
  await p.getByText("Linha 1: tem 5 números").waitFor();
  assert.equal(await p.getByLabel("Um jogo por linha").inputValue(), "1 2 3 4 5");
  await p.getByLabel("Um jogo por linha").fill("Jogo 1: 04 11 23 35 47 58\n01 02 03 04 05 06");
  await p.getByRole("button", { name: "Salvar jogos" }).click();
  await p.locator('[data-jogo="4,11,23,35,47,58"]').waitFor();

  const ana = await celular();
  await ana.getByRole("button", { name: "Entrar" }).waitFor();
  assert.equal(await ana.getByText("A primeira conta é a do adm").count(), 0, "some em todos os aparelhos");
  await foto(ana, "entrar");
  await ana.getByRole("link", { name: "Fazer meu cadastro" }).click();
  await ana.getByLabel("Seu nome").fill("Ana <b>Souza</b>");
  await ana.getByLabel("Telefone").fill("(85) 99999-1234");
  await ana.getByLabel("Usuário").fill("Ana");
  await ana.getByLabel("Senha").fill("segredo1");
  await foto(ana, "cadastro");
  await ana.getByRole("button", { name: "Enviar cadastro" }).click();
  await ana.getByText("Falta o adm aprovar").waitFor();
  await foto(ana, "esperando");
  assert.equal(await ana.locator("[data-jogo]").count(), 0);

  await p.getByRole("link", { name: /Membros/ }).click();
  await p.getByText("Ana <b>Souza</b>").waitFor();
  assert.equal(await p.getByRole("link", { name: "(85) 99999-1234" }).getAttribute("href"), "https://wa.me/5585999991234");
  assert.equal(await p.getByLabel("Quanto pagou").first().inputValue(), "60");
  await p.getByLabel("Quanto pagou").first().fill("50");
  await p.getByRole("button", { name: "Aprovar" }).click();
  await p.getByText("O mínimo para entrar é R$ 60").waitFor();
  await p.getByLabel("Quanto pagou").first().fill("120");
  await foto(p, "membros");
  await semRolagemLateral(p);
  await p.getByRole("button", { name: "Aprovar" }).click();
  await p.getByText("Aprovados (1)").waitFor();

  await ana.getByRole("button", { name: "Ver se já fui aprovado" }).click();
  await ana.locator('[data-jogo="4,11,23,35,47,58"]').waitFor();
  assert.equal(await ana.getByRole("button", { name: "Apagar" }).count(), 0);
  assert.equal(await ana.locator("[data-total-jogos]").innerText(), "2");
  assert.equal(await ana.getByText(/R\$|pessoa/).count(), 0);
  await semRolagemLateral(ana);
  await foto(ana, "membro");
});

test("adm lança tocando nos números, corrige e apaga com confirmação", async () => {
  const p = await celular(await criarAdm(b));
  await p.getByRole("button", { name: "Tocar nos números" }).click();
  for (const n of ["04", "11", "23", "35", "47", "58"]) await p.locator("label.casa", { hasText: n }).click();
  await p.getByText("6 marcados").waitFor();
  await foto(p, "adm-volante");
  await semRolagemLateral(p);
  await p.getByRole("button", { name: "Salvar este jogo" }).click();
  await p.locator('[data-jogo="4,11,23,35,47,58"]').waitFor();
  await p.getByRole("link", { name: "Corrigir" }).click();
  await p.locator("label.casa", { hasText: "58" }).click();
  await p.locator("label.casa", { hasText: "59" }).click();
  await p.getByRole("button", { name: "Salvar correção" }).click();
  await p.locator('[data-jogo="4,11,23,35,47,59"]').waitFor();
  await foto(p, "adm-jogos");
  await p.getByRole("button", { name: "Apagar" }).click();
  assert.equal((await b.chamar("bolao_ver", { token: await entrar("chefe", "senha-do-adm") })).jogos.length, 1);
  await p.getByRole("button", { name: "Confirmar" }).click();
  await p.getByText("Nenhum jogo lançado ainda").waitFor();
});
const entrar = async (usuario, senha) => (await b.chamar("bolao_entrar", { usuario, senha })).token;

test("depois do resultado o membro vê os acertos", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, [4, 11, 23, 35, 47, 58], [1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 12, 13, 14]);
  const p = await celular(adm, "#resultado");
  await p.getByLabel("As 6 dezenas sorteadas").fill("04 11 23 35 01 02");
  await p.getByRole("button", { name: "Salvar resultado" }).click();
  await p.getByText("Resultado salvo").waitFor();
  await foto(p, "adm-resultado");
  const ana = await celular(await membro(b, adm));
  await ana.locator('[data-jogo="4,11,23,35,47,58"][data-acertos="4"]').waitFor();
  assert.equal(await ana.locator('[data-jogo="1,2,3,4,5,6"]').getAttribute("data-acertos"), "3");
  await ana.getByText(/Deu quadra no jogo 1/).waitFor();
  await semRolagemLateral(ana);
  await foto(ana, "membro-resultado");
});

test("foto do comprovante: adm manda, membro abre", async () => {
  const adm = await criarAdm(b);
  const p = await celular(adm);
  const png = await p.screenshot();
  await p.getByLabel("Foto do comprovante").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: png });
  await p.getByText("Foto salva.").waitFor();
  const ana = await celular(await membro(b, adm));
  await ana.getByText("Ver o comprovante da lotérica").click();
  await ana.waitForFunction(() => document.querySelector("img.comprovante")?.naturalWidth > 0);
});

test("senha errada avisa, sessão encerrada volta para a entrada", async () => {
  await criarAdm(b); await cadastrar(b);
  const p = await celular("token-velho");
  await p.getByLabel("Usuário").fill("ana");
  await p.getByLabel("Senha").fill("errada1");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByText("Usuário ou senha errados").waitFor();
  await p.getByLabel("Senha").fill("segredo1");
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByText("Falta o adm aprovar").waitFor();
  await p.getByRole("button", { name: "Sair" }).click();
  await p.getByRole("button", { name: "Entrar" }).waitFor();
});

test("adm muda o valor de um membro, a senha dele e anota o próprio valor", async () => {
  const adm = await criarAdm(b);
  await membro(b, adm);
  const p = await celular(adm, "#membros");
  await p.getByText("Ana Souza").click();
  await p.getByLabel("Quanto pagou").first().fill("300");
  await p.getByRole("button", { name: "Salvar valor" }).first().click();
  await p.getByText("Valor salvo").waitFor();
  assert.match((await p.locator("[data-total]").innerText()).replace(/\s/g, " "), /R\$ 300/);
  await p.getByText("Ana Souza").click();
  await p.getByLabel("Nova senha").first().fill("outrasenha");
  await foto(p, "adm-membro-aberto");
  await semRolagemLateral(p);
  await p.getByRole("button", { name: "Trocar senha" }).first().click();
  await p.getByText("Senha trocada").waitFor();
  assert.ok(await entrar("ana", "outrasenha"));
  await p.getByText("Minha conta").click();
  await p.getByLabel("Quanto pagou").last().fill("60");
  await p.getByRole("button", { name: "Salvar valor" }).last().click();
  await p.locator("[data-total]", { hasText: "360" }).waitFor();
});
test("principal nomeia outro adm, que entra na área do adm sem ver o principal", async () => {
  const adm = await criarAdm(b);
  const ana = await membro(b, adm);
  await b.chamar("bolao_cadastrar", { nome: "Bia Lima", usuario: "bia", senha: "segredo1", telefone: "85977776666" });
  const p = await celular(adm, "#membros");
  await p.getByText("Ana Souza").click();
  await p.getByRole("button", { name: "Tornar adm" }).click();
  await p.getByRole("button", { name: "Confirmar" }).click();
  await p.getByText("Agora essa pessoa também é adm").waitFor();
  await p.getByText("Ana Souza").click();
  await p.getByRole("button", { name: "Tirar de adm" }).waitFor();
  await foto(p, "principal");
  const a = await celular(ana, "#membros");
  await a.getByText("Bia Lima").waitFor();
  assert.equal(await a.getByText("Chefe").count(), 0);
  await a.getByRole("button", { name: "Aprovar" }).click();
  await a.getByText("Aprovados (1)").waitFor();
  await a.getByText("Bia Lima").click();
  await a.getByRole("button", { name: "Remover" }).waitFor();
  assert.equal(await a.getByRole("button", { name: /Tornar adm|Tirar de adm/ }).count(), 0);
  await a.getByText("Minha conta").waitFor();
  await foto(a, "outro-adm");
});
test("a senha pode ser mostrada para conferir", async () => {
  await criarAdm(b);
  const p = await celular();
  await p.getByLabel("Senha").fill("abc");
  await p.getByRole("button", { name: "Mostrar" }).click();
  assert.equal(await p.getByLabel("Senha").getAttribute("type"), "text");
});
test("sem banco ligado, avisa que ainda não abriu e não mostra dado inventado", async () => {
  ligado = false;
  const p = await celular();
  await p.getByText("Os cadastros abrem em breve").waitFor();
  assert.equal(await p.locator("form, [data-jogo]").count(), 0);
  assert.equal(await p.getByText(/teste|exemplo/i).count(), 0);
  await foto(p, "em-breve");
});
