// Abre o site num Chrome de verdade, em tamanho de celular, com o banco de teste atrás.
import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { abrirBanco, criarAdm, cadastrar, membro } from "./ajuda.js";

const TIPOS = { webmanifest: "application/manifest+json", html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2", svg: "image/svg+xml", png: "image/png" };
let nav, b, srv, url, ctxs, erros, ligado;
before(async () => { nav = await chromium.launch({ executablePath: process.env.CHROME || (process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":"/usr/bin/google-chrome") }); });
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
  p.setDefaultTimeout(15000);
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
  assert.equal(await p.getByLabel("Quanto pagou").count(),0);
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

test("antes do sorteio o membro abre Resultado e vê quanto falta", async () => {
  const ana = await celular(await membro(b, await criarAdm(b)));
  await ana.getByRole("link", { name: "Resultado" }).click();
  await ana.getByText("O resultado ainda não saiu").waitFor();
  assert.equal(await ana.getByLabel("As 6 dezenas sorteadas").count(), 0);
  await foto(ana, "resultado-antes");
  await semRolagemLateral(ana);
  await ana.getByRole("link", { name: "Ver jogos" }).click();
  await ana.getByText("Total de jogos").waitFor();
});
test("depois do resultado o membro vê os acertos e o prêmio", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, [4, 11, 23, 35, 47, 58], [1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 12, 13, 14], [1, 2, 4, 11, 23, 60]);
  const p = await celular(adm, "#resultado");
  await p.getByLabel("As 6 dezenas sorteadas").fill("04 11 23 35 01 02");
  await p.getByLabel("Quina").fill("mil");
  await p.getByRole("button", { name: "Salvar resultado" }).click();
  await p.getByText("Confira o valor da quina").waitFor();
  await p.getByLabel("Quina").fill("45.000,00");
  await p.getByRole("button", { name: "Salvar resultado" }).click();
  await p.getByText("Resultado salvo").waitFor();
  const ana = await celular(await membro(b, adm));
  await ana.locator('[data-jogo="4,11,23,35,47,58"][data-acertos="4"]').waitFor();
  assert.equal(await ana.locator('[data-jogo="1,2,3,4,5,6"]').getAttribute("data-acertos"), "3");
  await ana.getByText(/Deu quina no jogo 4/).waitFor();
  await foto(ana, "membro-resultado");
  await ana.getByRole("link", { name: "Ver o resultado e o prêmio" }).click();
  await ana.getByText("O bolão acertou!").waitFor();
  await ana.getByText("Valor ainda não informado").waitFor();
  await p.getByLabel("Quadra").fill("1.022,54");
  await p.getByRole("button", { name: "Salvar resultado" }).click();
  await p.getByText("R$ 46.022,54").waitFor();
  await foto(p, "adm-resultado");
  await semRolagemLateral(p);
  await ana.reload();
  await ana.getByText("R$ 46.022,54").waitFor();
  assert.equal(await ana.locator("[data-jogo]").count(), 2, "só os jogos premiados");
  await semRolagemLateral(ana);
  await foto(ana, "resultado-ganhou");
});
test("sem prêmio, o resultado mostra os melhores jogos", async () => {
  const adm = await criarAdm(b);
  await lancar(adm, [4, 11, 23, 35, 47, 58], [1, 2, 3, 4, 5, 6]);
  await b.chamar("bolao_resultado", { token: adm, dezenas: [1, 2, 3, 40, 50, 60] });
  const ana = await celular(await membro(b, adm), "#resultado");
  await ana.getByText("Não foi desta vez").waitFor();
  await ana.locator('[data-jogo="1,2,3,4,5,6"]').waitFor();
  assert.equal(await ana.locator("[data-jogo]").count(), 1);
  await foto(ana, "resultado-perdeu");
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

test("adm altera senha de membro", async () => {
  const adm = await criarAdm(b);
  await membro(b, adm);
  const p = await celular(adm, "#membros");
  await p.getByText("Ana Souza").click();
  await p.getByLabel("Nova senha").first().fill("outrasenha");
  await foto(p, "adm-membro-aberto");
  await semRolagemLateral(p);
  await p.getByRole("button", { name: "Trocar senha" }).first().click();
  await p.getByText("Senha trocada").waitFor();
  assert.ok(await entrar("ana", "outrasenha"));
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
  await foto(a, "outro-adm");
});
test("Minha conta fica em área própria, fora de Membros, e troca a senha do adm", async () => {
  const p = await celular(await criarAdm(b), "#membros");
  await p.getByText("Aprovados (0)").waitFor();
  assert.equal(await p.locator("main").getByText("Minha conta").count(), 0);
  await p.getByRole("link", { name: "Minha conta" }).click();
  await p.getByRole("heading", { name: "Minha conta" }).waitFor();
  await p.locator("main").getByText("Chefe").waitFor();
  await foto(p, "minha-conta");
  await semRolagemLateral(p);
  await p.getByLabel("Nova senha").fill("outrasenha");
  await p.getByRole("button", { name: "Trocar senha" }).click();
  await p.getByText("Senha trocada").waitFor();
  assert.ok(await entrar("chefe", "outrasenha"));
});
test("membro abre Minha conta, gera o código e volta aos jogos", async () => {
  const adm = await criarAdm(b);
  const p = await celular(await membro(b, adm));
  await p.getByText("Total de jogos").waitFor();
  assert.equal(await p.getByText("Gerar código de recuperação").count(), 0);
  await p.getByRole("link", { name: "Minha conta" }).click();
  await p.getByRole("button", { name: "Gerar código de recuperação" }).click();
  await p.waitForFunction(() => document.querySelector(".codigo").textContent.length > 5);
  assert.equal(await p.getByRole("button", { name: "Trocar senha" }).count(), 0);
  await foto(p, "minha-conta-membro");
  await semRolagemLateral(p);
  await p.getByRole("link", { name: "Ver jogos" }).click();
  await p.getByText("Total de jogos").waitFor();
});
test("tela de carregamento aparece na abertura e sai quando o banco responde", async () => {
  await criarAdm(b);
  const c = await nav.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
  ctxs.push(c);
  const p = await c.newPage();
  let soltar;
  const banco = new Promise((r) => { soltar = r; });
  await p.route("**/rest/v1/rpc/**", async (rota) => { await banco; await rota.continue(); });
  await p.goto(`${url}/bolao/`);
  await p.getByText("Carregando os jogos").waitFor();
  await foto(p, "carregando");
  soltar();
  await p.getByRole("button", { name: "Entrar" }).click({ timeout: 5000 });
  assert.equal(await p.locator("#carregando").count(), 0);
});
test("se o banco não responde, o carregamento dá lugar ao aviso com nova tentativa", async () => {
  const c = await nav.newContext({ viewport: { width: 360, height: 740 } });
  ctxs.push(c);
  const p = await c.newPage();
  await p.route("**/rest/v1/rpc/**", (rota) => rota.abort());
  await p.goto(`${url}/bolao/`);
  await p.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5000 });
  assert.equal(await p.locator("#carregando").count(), 0);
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

test("lê vários prints do carrinho da Caixa, junta as linhas e pula os repetidos", async () => {
  const token = await criarAdm(b);
  await lancar(token, [5, 9, 25, 44, 48, 59]);
  const p = await celular(token);
  await p.getByLabel("Um jogo por linha").waitFor();
  // Imita o carrinho do app: números em duas linhas, com concurso e preço em volta.
  const print = (jogos) => p.evaluate((jogos) => {
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = 720; c.height = 120 + jogos.length * 162;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#333"; g.font = "28px Arial"; g.fillText("15:39", 48, 50);
    jogos.forEach(([cima, baixo], i) => {
      const y = 140 + i * 162;
      g.fillStyle = "#0a9d4f"; g.fillText("Concurso 3100", 28, y + 60); g.fillText("R$ 6,00", 575, y);
      g.font = "bold 26px Arial"; g.fillText("mega da", 28, y); g.fillText("virada", 28, y + 26);
      g.font = "28px Arial"; g.fillStyle = "#4a5568"; g.fillText(cima, 258, y); if (baixo) g.fillText(baixo, 258, y + 36);
    });
    return c.toDataURL().split(",")[1];
  }, jogos).then((d) => ({ name: `${jogos.length}.png`, mimeType: "image/png", buffer: Buffer.from(d, "base64") }));
  const A = ["05 - 08 - 22 - 24", "- 40 - 47"], B = ["05 - 09 - 25 - 44", "- 48 - 59"], C = ["03 - 16 - 24 - 31", "- 43 - 56"];
  await p.locator("[data-ocr]").setInputFiles([await print([A, B]), await print([A, C, ["10 - 20 - 30 - 41"]])]);
  const lendo = p.getByRole("dialog", { name: "Lendo os jogos" });
  await lendo.getByText("Imagem 1 de 2").waitFor();
  await foto(p, "lendo");
  await lendo.getByText("Imagem 2 de 2").waitFor({ timeout: 45000 });
  await lendo.getByText("2 jogos encontrados").waitFor();
  await foto(p, "lendo-2");
  const novos = p.getByRole("dialog", { name: "2 jogos novos na lista" });
  await novos.waitFor({ timeout: 45000 });
  await novos.getByText("2 repetidos pulados").waitFor();
  await novos.getByText("1 jogo cortado").waitFor();
  await novos.getByText("2 jogos ainda não salvos").waitFor();
  assert.equal(await p.getByLabel("Um jogo por linha").inputValue(), "05 08 22 24 40 47\n03 16 24 31 43 56");
  assert.equal(await lendo.count(), 0);
  await foto(p, "prints");
  // "Colocar outra imagem" abre a escolha de imagens e mantém a lista.
  const escolha = p.waitForEvent("filechooser");
  await novos.getByRole("button", { name: "Colocar outra imagem" }).click();
  await (await escolha).setFiles([await print([A, B])]);
  const nenhum = p.getByRole("dialog", { name: "Nenhum jogo novo" });
  await nenhum.waitFor({ timeout: 45000 });
  await nenhum.getByText("2 repetidos pulados").waitFor();
  await foto(p, "nenhum-novo");
  await nenhum.getByRole("button", { name: "OK" }).click();
  assert.equal(await p.getByRole("dialog").count(), 0);
  assert.equal(await p.getByLabel("Um jogo por linha").inputValue(), "05 08 22 24 40 47\n03 16 24 31 43 56");
  p.once("dialog", (d) => d.accept());
  await p.getByRole("button", { name: "Salvar jogos" }).click();
  await p.locator('[data-jogo="3,16,24,31,43,56"]').waitFor();
});
test("parar a leitura fecha o carregamento e mantém a tela de lançar", async () => {
  const token = await criarAdm(b), p = await celular(token);
  await p.getByLabel("Um jogo por linha").waitFor();
  const png = Buffer.from(await p.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]), "base64");
  const img = { name: "a.png", mimeType: "image/png", buffer: png };
  await p.locator("[data-ocr]").setInputFiles(Array(30).fill(img));
  await p.getByRole("button", { name: "Parar leitura" }).click();
  const aviso = p.getByRole("dialog", { name: "Leitura parada" });
  await aviso.waitFor();
  await aviso.getByRole("button", { name: "OK" }).click();
  assert.equal(await p.getByRole("dialog").count(), 0);
  assert.equal(await p.locator("[data-ocr]").isEnabled(), true);
});
test("foto lida localmente, importação, filtros e consulta por concurso",async()=>{
  const token=await criarAdm(b);
  await b.chamar("bolao_gerir",{token,acao:"configurar",numero:5000,data_nova:"2090-12-31T20:00:00-03:00"});
  const p=await celular(token);
  await p.getByLabel("Um jogo por linha").waitFor();
  const imagem=await p.evaluate(()=>{
    const c=document.createElement("canvas");
    c.width=800;c.height=120;
    const ctx=c.getContext("2d");
    ctx.fillStyle="white";ctx.fillRect(0,0,800,120);
    ctx.fillStyle="black";ctx.font="56px Arial";ctx.fillText("04  11  23  35  47  58",40,80);
    return c.toDataURL().split(",")[1];
  });
  await p.locator("[data-ocr]").setInputFiles({name:"bilhete.png",mimeType:"image/png",buffer:Buffer.from(imagem,"base64")});
  await p.waitForFunction(()=>document.querySelector("#lista").value.length>0,null,{timeout:45000});
  assert.match(await p.locator("#lista").inputValue(),/04\s+11\s+23\s+35\s+47\s+58/);
  await p.getByRole("dialog",{name:"1 jogo novo na lista"}).getByRole("button",{name:"OK"}).click();
  await p.locator("[data-importar]").setInputFiles({name:"teste.csv",mimeType:"text/csv",buffer:Buffer.from("1;2;3;4;5;6")});
  await p.waitForFunction(()=>document.querySelector("#lista").value.includes(";"));
  p.once("dialog",d=>d.accept());
  await p.getByRole("button",{name:"Salvar jogos"}).click();
  await p.getByLabel("Buscar dezenas").fill("04 58");
  assert.equal(await p.locator("[data-jogo]:visible").count(),1);
  await p.route("https://servicebus2.caixa.gov.br/**",route=>route.fulfill({json:{numero:5000,dataApuracao:"31/12/2090",listaDezenas:["01","02","03","04","05","06"],listaRateioPremio:[{faixa:1,valorPremio:0},{faixa:2,valorPremio:45000.1},{faixa:3,valorPremio:1022.54}]},headers:{"access-control-allow-origin":"*"}}));
  await p.getByRole("link",{name:"Resultado"}).click();
  await p.getByRole("button",{name:"Consultar Caixa"}).click();
  await p.waitForFunction(()=>document.querySelector("[name=dezenas]").value.length>0);
  assert.equal(await p.getByLabel("As 6 dezenas sorteadas").inputValue(),"01 02 03 04 05 06");
  assert.equal(await p.getByLabel("Quina").inputValue(),"45.000,10");
  assert.equal(await p.getByLabel("Sena").inputValue(),"");
  await semRolagemLateral(p);
});
