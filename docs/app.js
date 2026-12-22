import { URL_DO_BANCO, CHAVE_PUBLICA } from "./config.js";
import { lerJogos, lerDezenas } from "./dezenas.js";
import { criarDemo, SENHA_DE_TESTE } from "./demo.js";

const tela = document.getElementById("tela");
const topo = document.getElementById("topo");
const SEM_NET = "Não deu para falar com o banco de dados. Confira a internet e tente de novo.";
let estado = {};       // última resposta de bolao_ver
let recado = "";       // aviso de sucesso para a próxima tela
let vez = 0;           // descarta respostas que chegam depois de trocar de tela
let espera;            // relógio da tela "esperando aprovação"

// ---------------------------------------------------------------- utilidades
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dois = (n) => String(n).padStart(2, "0");
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// O navegador do WhatsApp pode bloquear o armazenamento; aí vale só até fechar.
let naMemoria = null;
const sessao = {
  get token() { try { return localStorage.getItem("bolao_token") ?? naMemoria; } catch { return naMemoria; } },
  set token(t) {
    naMemoria = t;
    try { t ? localStorage.setItem("bolao_token", t) : localStorage.removeItem("bolao_token"); } catch { /* fica na memória */ }
  },
};

const TESTE = !URL_DO_BANCO;
const demo = TESTE && criarDemo({
  ler: () => localStorage.getItem("bolao_teste"),
  gravar: (t) => localStorage.setItem("bolao_teste", t),
});

async function banco(funcao, dados = {}) {
  if (TESTE) return demo(funcao, dados);
  try {
    const r = await fetch(`${URL_DO_BANCO}/rest/v1/rpc/bolao_${funcao}`, {
      method: "POST",
      headers: { apikey: CHAVE_PUBLICA, "content-type": "application/json" },
      body: JSON.stringify(dados),
    });
    if (!r.ok) return { erro: SEM_NET };
    return await r.json();
  } catch { return { erro: SEM_NET }; }
}
async function comToken(funcao, dados) {
  const r = await banco(funcao, { token: sessao.token, ...dados });
  if (r.sair) { sessao.token = null; estado = {}; }
  return r;
}

// ---------------------------------------------------------------- pedaços de tela
const aviso = () => { const t = recado; recado = ""; return `<p class="aviso certo" role="status">${esc(t)}</p>`; };
const campo = (rotulo, nome, extra = "", ajuda = "") =>
  `<label class="campo">${rotulo}<input name="${nome}" required ${extra}>${ajuda && `<small>${ajuda}</small>`}</label>`;
const USUARIO = 'autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="40"';
const formulario = (acao, dentro, botao, extra = "") =>
  `<form data-acao="${acao}" ${extra}>${dentro}<p class="aviso erro" role="alert"></p><button>${botao}</button></form>`;
const bolas = (ds, sorteadas) => `<ul class="dezenas${sorteadas ? " apurado" : ""}">${ds.map((d) =>
  sorteadas?.includes(d) ? `<li class="acerto" aria-label="${d}, acertou">${dois(d)}</li>` : `<li>${dois(d)}</li>`).join("")}</ul>`;
const acertos = (jogo) => jogo.dezenas.filter((d) => estado.resultado.includes(d)).length;

function listaDeJogos(comAcoes) {
  if (!estado.jogos.length) return `<p class="nota">Nenhum jogo lançado ainda.</p>`;
  const res = estado.resultado;
  return `<section class="bloco bilhete"><h2>${plural(estado.jogos.length, "jogo", "jogos")}</h2>${estado.jogos.map((j, i) => `
    <div class="jogo" data-jogo="${j.dezenas}"${res ? ` data-acertos="${acertos(j)}"` : ""}>
      <div class="rotulo"><b>Jogo ${i + 1}</b>${res ? `<span>${plural(acertos(j), "acerto", "acertos")}</span>` : ""}</div>
      ${bolas(j.dezenas, res)}
      ${comAcoes ? `<div class="acoes"><a class="botao leve mini" href="#corrigir/${j.id}">Corrigir</a>
        <button class="leve mini" data-acao="apagar-jogo" data-id="${j.id}" data-confirma>Apagar</button></div>` : ""}
    </div>`).join("")}</section>`;
}

function volante(marcadas = []) {
  const casas = Array.from({ length: 60 }, (_, i) => i + 1).map((n) =>
    `<label class="casa"><input type="checkbox" name="n" value="${n}"${marcadas.includes(n) ? " checked" : ""}>${dois(n)}</label>`);
  return `<fieldset class="volante" aria-label="Números de 1 a 60">${casas.join("")}</fieldset>
    <p class="nota" data-conta aria-live="polite">${marcadas.length} marcados</p>`;
}

// ---------------------------------------------------------------- telas de fora
const fora = {
  entrar: () => `${TESTE ? `<section class="bloco"><h2>Escolha como testar</h2>
    <button data-acao="testar" data-usuario="adm">Testar como adm</button>
    <button class="leve" data-acao="testar" data-usuario="ana">Testar como membro</button></section>` : ""}<section class="bloco"><h2>Entre para ver os jogos</h2>
    ${formulario("entrar", campo("Usuário", "usuario", USUARIO) +
      campo("Senha", "senha", 'type="password" autocomplete="current-password"'), "Entrar")}</section>
    <section class="bloco"><h2>Primeira vez aqui?</h2>
    <p class="nota">Faça seu cadastro. Os jogos aparecem depois que o adm aprovar.</p>
    <a class="botao leve" href="#cadastro">Fazer meu cadastro</a></section>`,
  cadastro: () => `<section class="bloco"><h2>Fazer meu cadastro</h2>
    ${formulario("cadastrar", campo("Seu nome", "nome", 'autocomplete="name" maxlength="60"', "Como o adm conhece você.") +
      campo("Usuário", "usuario", USUARIO, "Você escolhe. Use para entrar depois.") +
      campo("Senha", "senha", 'type="password" autocomplete="new-password" minlength="6"', "Pelo menos 6 letras ou números."), "Enviar cadastro")}
    <a href="#entrar">Já tenho cadastro</a></section>`,
  comecar: () => `<section class="bloco"><h2>Criar a conta do adm</h2>
    <p class="nota">Só funciona uma vez, com o código que apareceu no Supabase.</p>
    ${formulario("comecar", campo("Código", "codigo", 'autocapitalize="none" autocomplete="off" spellcheck="false"') +
      campo("Seu nome", "nome", 'autocomplete="name" maxlength="60"') + campo("Usuário", "usuario", USUARIO) +
      campo("Senha", "senha", 'type="password" autocomplete="new-password" minlength="8"', "Pelo menos 8 letras ou números."), "Criar minha conta de adm")}</section>`,
};

function esperando() {
  const recusado = estado.eu.situacao === "recusado";
  return `<section class="bloco"><h2>${recusado ? "Seu cadastro não foi aprovado" : "Falta o adm aprovar"}</h2>
    <p class="nota">${recusado ? "Se achar que foi engano, fale com o adm." :
      `Recebemos seu cadastro, ${esc(estado.eu.nome)}. Avise o adm no WhatsApp. Quando ele aprovar, os jogos aparecem aqui.`}</p>
    ${recusado ? "" : `<button data-acao="atualizar">Ver se já fui aprovado</button>`}</section>`;
}

// ---------------------------------------------------------------- telas de dentro
function resumo() {
  if (!estado.resultado || !estado.jogos.length) return "";
  const notas = estado.jogos.map(acertos);
  const melhor = Math.max(...notas);
  const quais = notas.flatMap((n, i) => (n === melhor ? [i + 1] : []));
  const nome = { 4: "quadra", 5: "quina", 6: "sena" }[melhor];
  const lista = new Intl.ListFormat("pt-BR").format(quais.map(String));
  return `<section class="bloco"><h2>${nome ? `Deu ${nome} no${quais.length > 1 ? "s jogos" : " jogo"} ${lista}!`
    : `Não foi desta vez. O melhor jogo teve ${plural(melhor, "acerto", "acertos")}.`}</h2></section>`;
}
const dentro = {
  jogos: () => resumo() + listaDeJogos(false) + (estado.fotos.length ? `<section class="bloco"><details data-fotos>
    <summary>Ver o comprovante da lotérica</summary><div class="fotos"></div></details></section>` : ""),

  adm: () => `${aviso()}<section class="bloco"><h2>Lançar jogos</h2>
    ${formulario("lancar", `<label class="campo">Um jogo por linha<textarea name="texto" required inputmode="text" placeholder="04 11 23 35 47 58"></textarea>
      <small>Pode colar vários de uma vez, com 6 a 20 números cada.</small></label>`, "Salvar jogos")}
    <details><summary>Escolher tocando nos números</summary>${formulario("lancar-volante", volante(), "Salvar este jogo")}</details></section>
    ${listaDeJogos(true)}
    <section class="bloco"><h2>Comprovante da lotérica</h2>
      <p class="nota">Opcional. Antes de fotografar, cubra o código de barras e o QR code: o bilhete é de quem apresenta.</p>
      <label class="campo">Foto do comprovante<input type="file" accept="image/*" data-foto></label><p class="aviso erro" role="alert" data-aviso-foto></p>
      ${estado.fotos.length ? `<details data-fotos><summary>${plural(estado.fotos.length, "foto salva", "fotos salvas")}</summary><div class="fotos"></div></details>` : ""}</section>`,

  corrigir: (id) => {
    const i = estado.jogos.findIndex((j) => j.id === Number(id));
    if (i < 0) { location.hash = "#adm"; return ""; }
    return `<section class="bloco"><h2>Corrigir o jogo ${i + 1}</h2>
      ${formulario("corrigir", volante(estado.jogos[i].dezenas), "Salvar correção", `data-id="${Number(id)}"`)}
      <a href="#adm">Voltar sem mudar</a></section>`;
  },

  resultado: () => `${aviso()}<section class="bloco"><h2>Resultado do sorteio</h2>
    <p class="nota">Digite depois do sorteio de 31 de dezembro. Os acertos aparecem para todo mundo.</p>
    ${formulario("resultado", campo("As 6 dezenas sorteadas", "dezenas",
      `autocomplete="off" placeholder="00 00 00 00 00 00" value="${(estado.resultado || []).map(dois).join(" ")}"`), "Salvar resultado")}
    ${estado.resultado ? `<button class="leve" data-acao="apagar-resultado" data-confirma>Apagar resultado</button>` : ""}</section>`,

  membros: async () => {
    const r = await comToken("membros");
    if (r.erro) return `<p class="aviso erro">${esc(r.erro)}</p>`;
    const grupo = (s) => r.membros.filter((m) => m.papel !== "adm" && m.situacao === s);
    const botao = (m, acao, texto, extra = "") => `<button class="mini ${extra}" data-acao="membro" data-id="${m.id}" data-fazer="${acao}"${acao === "remover" ? " data-confirma" : ""}>${texto}</button>`;
    const linha = (m, botoes, resto = "") => `<div class="pessoa"><div><b>${esc(m.nome)}</b><small>usuário: ${esc(m.usuario)}</small></div>
      <div class="acoes">${botoes}</div>${resto}</div>`;
    const novaSenha = (m) => `<details><summary>${m.papel === "adm" ? "Trocar minha senha" : "Esqueceu a senha?"}</summary>${formulario("senha",
      campo("Nova senha", "senha", 'autocomplete="off" autocapitalize="none" minlength="6"', "Pelo menos 6 letras ou números."), "Trocar senha", `data-id="${m.id}"`)}</details>`;
    const [pendentes, aprovados, recusados] = ["pendente", "aprovado", "recusado"].map(grupo);
    const link = location.origin + location.pathname;
    const texto = encodeURIComponent(`Faça seu cadastro para ver os jogos do nosso bolão da Mega da Virada: ${link}`);
    return `${aviso()}<section class="bloco"><h2>Esperando você aprovar (${pendentes.length})</h2>
      ${pendentes.map((m) => linha(m, botao(m, "aprovar", "Aprovar") + botao(m, "recusar", "Recusar", "leve"))).join("") || `<p class="nota">Ninguém esperando agora.</p>`}
      <a class="botao leve" href="https://wa.me/?text=${texto}" target="_blank" rel="noopener">Mandar o link no WhatsApp</a></section>
      <section class="bloco"><h2>Aprovados (${aprovados.length})</h2>
      ${aprovados.map((m) => linha(m, botao(m, "remover", "Remover", "leve"), novaSenha(m))).join("") || `<p class="nota">Ninguém aprovado ainda.</p>`}</section>
      ${recusados.length ? `<section class="bloco"><h2>Recusados (${recusados.length})</h2>
      ${recusados.map((m) => linha(m, botao(m, "aprovar", "Aprovar", "leve") + botao(m, "remover", "Remover", "leve"))).join("")}</section>` : ""}
      <section class="bloco">${r.membros.filter((m) => m.papel === "adm").map(novaSenha).join("")}</section>`;
  },
};

// ---------------------------------------------------------------- montagem
function cabecalho(aba) {
  const { eu, resultado } = estado;
  if (!eu) return `<h1>Bolão da Virada</h1><p class="sub">Os números que jogamos na Mega da Virada</p>`;
  const adm = eu.papel === "adm";
  const abas = { adm: "Lançar", membros: `Membros${estado.pendentes ? ` (${estado.pendentes})` : ""}`, resultado: "Resultado", jogos: "Ver jogos" };
  return `<div class="linha"><div><h1>Bolão da Virada</h1><p class="sub">${resultado ? "Sorteio de 31 de dezembro" : "O sorteio é em 31 de dezembro"}</p></div>
    <button class="sair mini" data-acao="sair">Sair</button></div>
    ${resultado && aba === "jogos" ? `<div class="sorteio"><b>Números sorteados</b>${bolas(resultado)}</div>` : ""}
    ${adm ? `<nav class="abas">${Object.entries(abas).map(([k, v]) =>
      `<a href="#${k}"${k === aba || (k === "adm" && aba === "corrigir") ? ' aria-current="page"' : ""}>${v}</a>`).join("")}</nav>` : ""}`;
}

async function mostrar() {
  const minha = ++vez;
  clearTimeout(espera);
  if (sessao.token) {
    const r = await comToken("ver");
    if (minha !== vez) return;
    if (r.erro) {
      tela.innerHTML = `<section class="bloco"><p class="aviso erro">${esc(r.erro)}</p><button data-acao="atualizar">Tentar de novo</button></section>`;
      return;
    }
    estado = r.sair ? {} : r;
  } else estado = {};

  const [pedida, id] = location.hash.slice(1).split("/");
  let aba, html;
  if (!estado.eu) html = (Object.hasOwn(fora, pedida) ? fora[pedida] : fora.entrar)();
  else if (estado.eu.situacao !== "aprovado") {
    html = esperando();
    if (estado.eu.situacao === "pendente") espera = setTimeout(mostrar, 30000);
  } else {
    const adm = estado.eu.papel === "adm";
    aba = !adm ? "jogos" : Object.hasOwn(dentro, pedida) ? pedida : "adm";
    html = await dentro[aba](id);
    if (minha !== vez) return;
    if (!sessao.token) return mostrar();
  }
  topo.innerHTML = cabecalho(aba);
  tela.innerHTML = html;
}

function irPara(hash) {
  if (location.hash === hash) mostrar(); else location.hash = hash;
}

// ---------------------------------------------------------------- ações
const marcadas = (f) => new FormData(f).getAll("n").join(" ");
async function entrarCom(funcao, f) {
  const r = await banco(funcao, Object.fromEntries(new FormData(f)));
  if (r.token) { sessao.token = r.token; irPara("#jogos"); }
  return r;
}
async function salvar(funcao, dados, mensagem, destino) {
  const r = await comToken(funcao, dados);
  if (r.sair) { mostrar(); return r; }
  if (!r.erro) { recado = mensagem; destino ? irPara(destino) : mostrar(); }
  return r;
}
const enviar = {
  entrar: (f) => entrarCom("entrar", f),
  cadastrar: (f) => entrarCom("cadastrar", f),
  comecar: async (f) => {
    const r = await banco("comecar", Object.fromEntries(new FormData(f)));
    if (r.token) { sessao.token = r.token; irPara("#adm"); }
    return r;
  },
  lancar: (f) => {
    const { jogos, erros } = lerJogos(f.elements.texto.value);
    if (erros.length) return { erro: `${erros.join("\n")}\nNada foi salvo. Corrija e tente de novo.` };
    if (!jogos.length) return { erro: "Escreva pelo menos um jogo." };
    return salvar("lancar", { jogos }, `${plural(jogos.length, "jogo salvo", "jogos salvos")}.`);
  },
  "lancar-volante": (f) => {
    const r = lerDezenas(marcadas(f));
    return r.erro ? { erro: `O jogo ${r.erro}.` } : salvar("lancar", { jogos: [r.dezenas] }, "1 jogo salvo.");
  },
  corrigir: (f) => {
    const r = lerDezenas(marcadas(f));
    return r.erro ? { erro: `O jogo ${r.erro}.` }
      : salvar("corrigir", { id: Number(f.dataset.id), dezenas: r.dezenas }, "Jogo corrigido.", "#adm");
  },
  resultado: (f) => {
    const r = lerDezenas(f.elements.dezenas.value, 6, 6);
    return r.erro ? { erro: `O resultado: ${r.erro}.` } : salvar("resultado", { dezenas: r.dezenas }, "Resultado salvo. Todo mundo já vê os acertos.");
  },
  senha: (f) => salvar("membro", { id: Number(f.dataset.id), acao: "senha", senha: f.elements.senha.value }, "Senha trocada."),
};
const clicar = {
  testar: async (b) => { sessao.token = (await banco("entrar", { usuario: b.dataset.usuario, senha: SENHA_DE_TESTE })).token || null; irPara("#adm"); },
  recomecar: () => { localStorage.removeItem("bolao_teste"); sessao.token = null; location.replace(location.pathname); },
  atualizar: () => mostrar(),
  sair: async () => { await comToken("sair"); sessao.token = null; irPara("#entrar"); },
  "apagar-jogo": (b) => salvar("apagar_jogo", { id: Number(b.dataset.id) }, "Jogo apagado."),
  "apagar-resultado": () => salvar("resultado", { dezenas: null }, "Resultado apagado."),
  "apagar-foto": (b) => salvar("foto_apagar", { id: Number(b.dataset.id) }, "Foto apagada."),
  membro: (b) => salvar("membro", { id: Number(b.dataset.id), acao: b.dataset.fazer, senha: null },
    { aprovar: "Aprovado. A pessoa já vê os jogos.", recusar: "Cadastro recusado.", remover: "Pessoa removida." }[b.dataset.fazer]),
};

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, botao = f.querySelector("button"), onde = f.querySelector(".aviso");
  if (botao.disabled) return;
  botao.disabled = true; onde.textContent = "";
  const r = await enviar[f.dataset.acao](f);
  botao.disabled = false;
  if (r?.erro) onde.textContent = r.erro;
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-acao]");
  if (!b || b.disabled) return;
  if ("confirma" in b.dataset && !b.classList.contains("confirmar")) {
    const texto = b.textContent;
    b.classList.add("confirmar"); b.textContent = "Confirmar";
    setTimeout(() => { b.classList.remove("confirmar"); b.textContent = texto; }, 5000);
    return;
  }
  b.disabled = true;
  const r = await clicar[b.dataset.acao](b);
  b.disabled = false;
  if (r?.erro && b.isConnected) b.insertAdjacentHTML("afterend", `<p class="aviso erro" role="alert">${esc(r.erro)}</p>`);
});
document.addEventListener("change", async (e) => {
  if (e.target.name === "n") {
    const f = e.target.form, n = f.querySelectorAll(":checked").length;
    f.querySelector("[data-conta]").textContent = `${n} ${n === 1 ? "marcado" : "marcados"}`;
  }
  if ("foto" in e.target.dataset && e.target.files[0]) {
    const onde = tela.querySelector("[data-aviso-foto]");
    onde.textContent = "";
    e.target.disabled = true;
    let r;
    try { r = await salvar("foto_salvar", { dados: await encolher(e.target.files[0]) }, "Foto salva."); }
    catch { r = { erro: "Não consegui abrir essa foto. Tente outra ou tire um print dela." }; }
    e.target.disabled = false;
    if (r.erro) onde.textContent = r.erro;
  }
});
// Fotos de celular são grandes; diminui antes de mandar.
async function encolher(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * escala); c.height = Math.round(img.naturalHeight * escala);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}
// As fotos só baixam quando a pessoa abre.
document.addEventListener("toggle", async (e) => {
  const d = e.target;
  if (!("fotos" in d.dataset) || !d.open || d.dataset.fotos) return;
  d.dataset.fotos = "ok";
  const caixa = d.querySelector(".fotos");
  for (const id of estado.fotos) {
    const r = await comToken("foto", { id });
    const div = document.createElement("div");
    if (r.dados) {
      const img = new Image();
      img.className = "comprovante"; img.alt = "Comprovante da lotérica"; img.src = r.dados;
      div.append(img);
    } else div.textContent = r.erro || "Foto não disponível.";
    if (estado.eu?.papel === "adm" && location.hash !== "#jogos")
      div.insertAdjacentHTML("beforeend", `<p class="acoes"><button class="leve mini" data-acao="apagar-foto" data-id="${id}" data-confirma>Apagar foto</button></p>`);
    caixa.append(div);
  }
}, true);

if (TESTE) document.body.insertAdjacentHTML("afterbegin", `<div class="faixa"><div class="miolo"><b>Versão de teste.</b>
  Os números e nomes são inventados e tudo fica só neste aparelho. Não use uma senha sua.
  <button data-acao="recomecar" data-confirma>Recomeçar o teste</button></div></div>`);
addEventListener("hashchange", () => { scrollTo(0, 0); mostrar(); });
mostrar();
