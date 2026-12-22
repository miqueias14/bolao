import { URL_DO_BANCO, CHAVE_PUBLICA } from "./config.js?v=7";
import { lerJogos, lerDezenas } from "./dezenas.js?v=7";
import { quandoSera } from "./sorteio.js?v=7";

const tela = document.getElementById("tela");
const topo = document.getElementById("topo");
const SEM_NET = "Não deu para falar com o banco de dados. Confira a internet e tente de novo.";
let estado = {};       // última resposta de bolao_ver
let colando = true;    // jeito de lançar jogos: colar a lista ou tocar nos números
let vez = 0;           // descarta respostas que chegam depois de trocar de tela
let espera;            // relógio da tela "esperando aprovação"

// ---------------------------------------------------------------- utilidades
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dois = (n) => String(n).padStart(2, "0");
const reais = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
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

async function banco(funcao, dados = {}) {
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
let numero = 0;
function campo(rotulo, nome, extra = "", { ajuda = "", antes = "" } = {}) {
  const id = `c${++numero}`, senha = extra.includes('type="password"');
  return `<div class="campo"><label for="${id}">${rotulo}</label>
    <div class="entrada">${antes && `<span>${antes}</span>`}<input id="${id}" name="${nome}" required ${extra}>
    ${senha ? `<button type="button" class="olho" data-acao="mostrar-senha">Mostrar</button>` : ""}</div>${ajuda && `<small>${ajuda}</small>`}</div>`;
}
const USUARIO = 'autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="40"';
const campoNome = (ajuda) => campo("Seu nome", "nome", 'autocomplete="name" maxlength="60"', { ajuda });
const campoTelefone = () => campo("Telefone", "telefone", 'type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" placeholder="(85) 99999-9999"', { ajuda: "WhatsApp, com DDD. Só o adm vê." });
const telefone = (t) => t && `<a href="https://wa.me/55${t}" target="_blank" rel="noopener">(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}</a>`;
const campoSenha = (minimo) => campo("Senha", "senha", `type="password" autocomplete="new-password" minlength="${minimo}"`, { ajuda: `Pelo menos ${minimo} letras ou números.` });
const campoValor = (valor) => campo("Quanto pagou", "valor", `type="text" inputmode="numeric" pattern="[0-9]*" maxlength="7" autocomplete="off" value="${valor}"`, { antes: "R$" });
const formulario = (acao, dentro, botoes, extra = "") =>
  `<form data-acao="${acao}" ${extra}>${dentro}<p class="aviso" role="alert"></p>${botoes.startsWith("<") ? botoes : `<button>${botoes}</button>`}</form>`;
const bolas = (ds, sorteadas) => `<ul class="dezenas${sorteadas ? " apurado" : ""}">${ds.map((d) =>
  sorteadas?.includes(d) ? `<li class="acerto" aria-label="${d}, acertou">${dois(d)}</li>` : `<li>${dois(d)}</li>`).join("")}</ul>`;
const acertos = (jogo) => jogo.dezenas.filter((d) => estado.resultado.includes(d)).length;
const PREMIO = { 4: "quadra", 5: "quina", 6: "sena" };

function listaDeJogos(comAcoes) {
  if (!estado.jogos.length) return `<section class="bloco"><h2>Jogos</h2><p class="nota">Nenhum jogo lançado ainda.</p></section>`;
  const res = estado.resultado;
  return `<section class="bloco"><h2>${comAcoes ? plural(estado.jogos.length, "jogo", "jogos") : "Números jogados"}</h2><div>${estado.jogos.map((j, i) => `
    <div class="jogo" data-jogo="${j.dezenas}"${res ? ` data-acertos="${acertos(j)}"` : ""}>
      <div class="rotulo"><b>Jogo ${i + 1}</b>${res ? `<span${PREMIO[Math.min(acertos(j), 6)] ? ' class="premio"' : ""}>${plural(acertos(j), "acerto", "acertos")}</span>` : ""}</div>
      ${bolas(j.dezenas, res)}
      ${comAcoes ? `<div class="acoes"><a class="botao texto" href="#corrigir/${j.id}">Corrigir</a>
        <button class="texto" data-acao="apagar-jogo" data-id="${j.id}" data-confirma>Apagar</button></div>` : ""}
    </div>`).join("")}</div></section>`;
}

function volante(marcadas = []) {
  const casas = Array.from({ length: 60 }, (_, i) => i + 1).map((n) =>
    `<label class="casa"><input type="checkbox" name="n" value="${n}"${marcadas.includes(n) ? " checked" : ""}>${dois(n)}</label>`);
  return `<fieldset class="volante" aria-label="Números de 1 a 60">${casas.join("")}</fieldset>
    <p class="nota" data-conta aria-live="polite">${marcadas.length} marcados</p>`;
}

const totalDeJogos = () => `<section class="total"><p>Total de jogos</p><p class="valor" data-total-jogos>${estado.jogos.length}</p>
  <ul><li>${estado.resultado ? "Sorteado" : quandoSera()}</li><li>Sorteio em 31/12</li></ul></section>`;
// Dinheiro: só na área do adm.
const total = () => `<section class="total"><p>Total do bolão</p><p class="valor" data-total>${reais(estado.total)}</p>
  <ul><li>${plural(estado.participantes, "pessoa", "pessoas")}</li><li>${plural(estado.jogos.length, "jogo", "jogos")}</li>
  <li>${estado.resultado ? "Sorteado" : quandoSera()}</li></ul></section>`;

// ---------------------------------------------------------------- telas de fora
const capa = () => `<section class="capa"><h1>Bolão da Virada</h1>
  <ul class="dezenas sorteadas" aria-hidden="true"><li>31</li><li>12</li><li>26</li></ul>
  <p class="nota">Sorteio da Mega da Virada em 31 de dezembro. ${quandoSera()}.</p></section>`;
const fora = {
  entrar: () => `${capa()}<section class="caixa bloco"><h2>Entrar</h2>
    ${formulario("entrar", campo("Usuário", "usuario", USUARIO) +
      campo("Senha", "senha", 'type="password" autocomplete="current-password"'), "Entrar")}</section>
    <section class="bloco"><p class="nota">Primeira vez aqui? Os jogos aparecem depois que o adm aprovar seu cadastro.</p>
    <a class="botao leve" href="#cadastro">Fazer meu cadastro</a></section>`,
  cadastro: () => `<section class="bloco"><h2>Fazer meu cadastro</h2>
    ${formulario("cadastrar", campoNome("Como o adm conhece você.") + campoTelefone() +
      campo("Usuário", "usuario", USUARIO, { ajuda: "Você escolhe. Use para entrar depois." }) + campoSenha(6), "Enviar cadastro")}
    <a class="botao leve" href="#entrar">Já tenho cadastro</a></section>`,
  // Só aparece enquanto ninguém tem conta.
  primeiro: () => `${capa()}<section class="caixa bloco"><h2>A primeira conta é a do adm</h2>
    <p class="nota">Quem se cadastrar agora vira o adm: aprova as pessoas, lança os jogos e põe o resultado.</p>
    ${formulario("cadastrar", campoNome("") + campoTelefone() + campo("Usuário", "usuario", USUARIO, { ajuda: "Você escolhe. Use para entrar depois." }) +
      campoSenha(8), "Criar minha conta de adm")}</section>`,
  fechado: () => `${capa()}<section class="caixa bloco"><h2>Os cadastros abrem em breve</h2>
    <p class="nota">Volte daqui a pouco para se cadastrar e ver os jogos.</p></section>`,
};

function esperando() {
  const recusado = estado.eu.situacao === "recusado";
  return `<section class="caixa bloco"><h2>${recusado ? "Seu cadastro não foi aprovado" : "Falta o adm aprovar"}</h2>
    <p class="nota">${recusado ? "Se achar que foi engano, fale com o adm." :
      `Recebemos seu cadastro, ${esc(estado.eu.nome)}. Avise o adm no WhatsApp. Quando ele aprovar, os jogos aparecem aqui.`}</p>
    ${recusado ? "" : `<button data-acao="atualizar">Ver se já fui aprovado</button>`}</section>`;
}

// ---------------------------------------------------------------- telas de dentro
function resultado() {
  if (!estado.resultado) return "";
  const sorteadas = `<section class="bloco"><h2>Números sorteados</h2>${bolas(estado.resultado).replace('"dezenas"', '"dezenas sorteadas"')}`;
  if (!estado.jogos.length) return `${sorteadas}</section>`;
  const notas = estado.jogos.map(acertos);
  const melhor = Math.max(...notas);
  const quais = notas.flatMap((n, i) => (n === melhor ? [i + 1] : []));
  const lista = new Intl.ListFormat("pt-BR").format(quais.map(String));
  return `${sorteadas}<p>${PREMIO[melhor] ? `<b>Deu ${PREMIO[melhor]} no${quais.length > 1 ? "s jogos" : " jogo"} ${lista}!</b>`
    : `Não foi desta vez. O melhor jogo teve ${plural(melhor, "acerto", "acertos")}.`}</p></section>`;
}

const dentro = {
  jogos: () => `${totalDeJogos()}${resultado()}${listaDeJogos(false)}${estado.jogos.length ? `<p class="nota">Todos os jogos valem para todo mundo do bolão.</p>` : ""}
    ${estado.fotos.length ? `<details class="caixa" data-fotos><summary class="linha">Ver o comprovante da lotérica</summary><div class="fotos"></div></details>` : ""}`,

  adm: () => `<section class="bloco"><h2>Lançar jogos</h2>
    <div class="modos"><button data-acao="modo" data-modo="colar" aria-pressed="${colando}">Colar lista</button>
      <button data-acao="modo" data-modo="tocar" aria-pressed="${!colando}">Tocar nos números</button></div>
    ${colando ? formulario("lancar", `<div class="campo"><label for="lista">Um jogo por linha</label>
      <textarea id="lista" name="texto" required placeholder="04 11 23 35 47 58"></textarea>
      <small>Cole quantos quiser de uma vez, com 6 a 20 números cada.</small></div>`, "Salvar jogos")
      : formulario("lancar-volante", volante(), "Salvar este jogo")}</section>
    ${listaDeJogos(true)}
    <section class="caixa bloco"><h2>Comprovante da lotérica</h2>
      <p class="nota">Opcional. Antes de fotografar, cubra o código de barras e o QR code: o bilhete é de quem apresenta.</p>
      <label class="botao leve escolher">Enviar foto<input type="file" accept="image/*" data-foto aria-label="Foto do comprovante"></label><p class="aviso" role="alert" data-aviso-foto></p>
      ${estado.fotos.length ? `<details data-fotos><summary class="linha">${plural(estado.fotos.length, "foto salva", "fotos salvas")}</summary><div class="fotos"></div></details>` : ""}</section>`,

  corrigir: (id) => {
    const i = estado.jogos.findIndex((j) => j.id === Number(id));
    if (i < 0) { location.hash = "#adm"; return ""; }
    return `<section class="bloco"><h2>Corrigir o jogo ${i + 1}</h2>
      ${formulario("corrigir", volante(estado.jogos[i].dezenas), "Salvar correção", `data-id="${Number(id)}"`)}
      <a class="botao leve" href="#adm">Voltar sem mudar</a></section>`;
  },

  resultado: () => `<section class="bloco"><h2>Resultado do sorteio</h2>
    <p class="nota">Digite depois do sorteio de 31 de dezembro. Os acertos aparecem para todo mundo.</p>
    ${formulario("resultado", campo("As 6 dezenas sorteadas", "dezenas",
      `autocomplete="off" placeholder="00 00 00 00 00 00" value="${(estado.resultado || []).map(dois).join(" ")}"`), "Salvar resultado")}
    ${estado.resultado ? `<button class="leve" data-acao="apagar-resultado" data-confirma>Apagar resultado</button>` : ""}</section>`,

  membros: async () => {
    const r = await comToken("membros");
    if (r.erro) return `<p class="aviso">${esc(r.erro)}</p>`;
    const grupo = (s) => r.membros.filter((m) => !m.sou_eu && m.situacao === s);
    const nome = (m) => `<span class="nome">${esc(m.nome)}${m.papel === "adm" ? ` <span class="selo">adm</span>` : ""}<small>${esc(m.usuario)}</small></span>`;
    const principal = estado.eu.principal;
    const aprovar = (m, outro) => `<div class="pessoa"><div class="quem">${nome(m)}${telefone(m.telefone) || ""}</div><div class="dentro">${formulario("aprovar", campoValor(60),
      `<div class="dupla"><button>Aprovar</button>${outro}</div>`, `data-id="${m.id}"`)}</div></div>`;
    const remover = (m) => `<button type="button" class="leve" data-acao="membro" data-id="${m.id}" data-fazer="remover" data-confirma>Remover</button>`;
    const cargo = (m) => (!principal ? "" : `<button type="button" class="leve" data-acao="membro" data-id="${m.id}" data-fazer="${m.papel === "adm" ? "rebaixar" : "promover"}" data-confirma>${m.papel === "adm" ? "Tirar de adm" : "Tornar adm"}</button>`);
    // Em outro adm, só o principal mexe.
    const aprovado = (m) => (m.papel === "adm" && !principal
      ? `<div class="pessoa"><div class="quem">${nome(m)}<span class="pago">${m.valor ? reais(m.valor) : "Sem valor"}</span></div></div>`
      : conta(m, nome(m), `<div class="dupla">${cargo(m)}${remover(m)}</div>`));
    const conta = (m, titulo, fim = "") => `<details class="pessoa"><summary>${titulo}<span class="pago">${m.valor ? reais(m.valor) : "Sem valor"}</span></summary>
      <div class="dentro">${m.telefone && !m.sou_eu ? `<p>Telefone: ${telefone(m.telefone)}</p>` : ""}${formulario("valor", campoValor(m.valor ?? 60), `<button class="leve">Salvar valor</button>`, `data-id="${m.id}"`)}
      ${formulario("senha", campo("Nova senha", "senha", 'autocomplete="off" autocapitalize="none" spellcheck="false" minlength="6"', { ajuda: "Pelo menos 6 letras ou números." }),
        `<button class="leve">Trocar senha</button>`, `data-id="${m.id}"`)}${fim}</div></details>`;
    const [pendentes, aprovados, recusados] = ["pendente", "aprovado", "recusado"].map(grupo);
    const texto = encodeURIComponent(`Faça seu cadastro para ver os jogos do nosso bolão da Mega da Virada: ${location.origin}${location.pathname}`);
    return `${total()}
      <section class="bloco"><h2>Esperando você (${pendentes.length})</h2>
      ${pendentes.length ? `<div class="pessoas">${pendentes.map((m) => aprovar(m,
        `<button type="button" class="leve" data-acao="membro" data-id="${m.id}" data-fazer="recusar">Recusar</button>`)).join("")}</div>`
        : `<p class="nota">Ninguém esperando agora. Mande o link para o pessoal se cadastrar.</p>`}
      <a class="botao leve" href="https://wa.me/?text=${texto}" target="_blank" rel="noopener">Mandar o link no WhatsApp</a></section>
      <section class="bloco"><h2>Aprovados (${aprovados.length})</h2>
      ${aprovados.length ? `<p class="nota">Toque em uma pessoa para mudar o valor ou a senha. Só os adms veem quanto cada um pagou.</p>
        <div class="pessoas">${aprovados.map(aprovado).join("")}</div>` : `<p class="nota">Ninguém aprovado ainda.</p>`}</section>
      ${recusados.length ? `<section class="bloco"><h2>Recusados (${recusados.length})</h2><div class="pessoas">${recusados.map((m) => aprovar(m, remover(m))).join("")}</div></section>` : ""}
      <section class="bloco"><div class="pessoas">${r.membros.filter((m) => m.sou_eu).map((m) =>
        conta(m, `<span class="nome">Minha conta<small>${esc(m.nome)}</small></span>`)).join("")}</div></section>`;
  },
};

// ---------------------------------------------------------------- montagem
const ABAS = {
  adm: ["Lançar", '<path d="M12 5v14M5 12h14"/>'],
  membros: ["Membros", '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.4-3.6 3-5.5 6.5-5.500s6.1 1.9 6.5 5.500M16 4.800a3.5 3.5 0 0 1 0 6.400M18.5 15c1.8.9 2.8 2.6 3 5"/>'],
  resultado: ["Resultado", '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.500c0 3 1.2 4.5 3.7 4.700M17 6h3.500c0 3-1.2 4.5-3.7 4.700M12 14v4M8 20h8"/>'],
  jogos: ["Ver jogos", '<circle cx="7" cy="7" r="3.5"/><circle cx="17" cy="7" r="3.5"/><circle cx="7" cy="17" r="3.5"/><circle cx="17" cy="17" r="3.5"/>'],
};
const cabecalho = () => (estado.eu ? `<h1>Bolão da Virada</h1><button class="texto" data-acao="sair">Sair</button>` : "");
const abas = (atual) => `<nav class="abas" aria-label="Área do adm"><div>${Object.entries(ABAS).map(([k, [nome, icone]]) =>
  `<a href="#${k}"${k === atual || (k === "adm" && atual === "corrigir") ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${icone}</svg>${nome}${
    k === "membros" && estado.pendentes ? `<b aria-label="${estado.pendentes} esperando">${estado.pendentes}</b>` : ""}</a>`).join("")}</div></nav>`;

const toast = document.getElementById("toast");
let some;
function avisar(texto) {
  toast.textContent = texto;
  toast.classList.add("aberto");
  clearTimeout(some);
  some = setTimeout(() => toast.classList.remove("aberto"), 3500);
}
function falhou(erro) {
  tela.innerHTML = `<section class="caixa bloco"><p class="aviso">${esc(erro)}</p><button data-acao="atualizar">Tentar de novo</button></section>`;
}
async function mostrar() {
  const minha = ++vez;
  clearTimeout(espera);
  if (!URL_DO_BANCO) { tela.innerHTML = fora.fechado(); return; }
  if (sessao.token) {
    const r = await comToken("ver");
    if (minha !== vez) return;
    if (r.erro) return falhou(r.erro);
    estado = r.sair ? {} : r;
  } else estado = {};

  const [pedida, id] = location.hash.slice(1).split("/");
  let aba, html;
  if (!estado.eu) {
    const r = await banco("estado");
    if (minha !== vez) return;
    if (r.erro) return falhou(r.erro);
    html = !r.tem_adm ? fora.primeiro() : pedida === "cadastro" ? fora.cadastro() : fora.entrar();
  }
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
  const doAdm = estado.eu?.papel === "adm";
  topo.innerHTML = cabecalho();
  tela.innerHTML = html;
  document.querySelector(".abas")?.remove();
  if (doAdm) tela.insertAdjacentHTML("afterend", abas(aba));
  document.body.classList.toggle("com-abas", doAdm);
}

function irPara(hash) {
  if (location.hash === hash) mostrar(); else location.hash = hash;
}

// ---------------------------------------------------------------- ações
const marcadas = (f) => new FormData(f).getAll("n").join(" ");
async function entrarCom(funcao, f) {
  const r = await banco(funcao, Object.fromEntries(new FormData(f)));
  if (r.token) { sessao.token = r.token; irPara("#inicio"); }
  return r;
}
async function salvar(funcao, dados, mensagem, destino) {
  const r = await comToken(funcao, dados);
  if (r.sair) { mostrar(); return r; }
  if (!r.erro) { avisar(mensagem); destino ? irPara(destino) : mostrar(); }
  return r;
}
const enviar = {
  entrar: (f) => entrarCom("entrar", f),
  cadastrar: (f) => entrarCom("cadastrar", f),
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
  aprovar: (f) => salvar("membro", { id: Number(f.dataset.id), acao: "aprovar", senha: null, valor: Number(f.elements.valor.value) }, "Aprovado. A pessoa já vê os jogos."),
  valor: (f) => salvar("membro", { id: Number(f.dataset.id), acao: "valor", senha: null, valor: Number(f.elements.valor.value) }, "Valor salvo."),
  resultado: (f) => {
    const r = lerDezenas(f.elements.dezenas.value, 6, 6);
    return r.erro ? { erro: `O resultado: ${r.erro}.` } : salvar("resultado", { dezenas: r.dezenas }, "Resultado salvo. Todo mundo já vê os acertos.");
  },
  senha: (f) => salvar("membro", { id: Number(f.dataset.id), acao: "senha", senha: f.elements.senha.value, valor: null }, "Senha trocada."),
};
const clicar = {
  "mostrar-senha": (b) => {
    const i = b.parentElement.querySelector("input"), ver = i.type === "password";
    i.type = ver ? "text" : "password"; b.textContent = ver ? "Esconder" : "Mostrar";
  },
  modo: (b) => { colando = b.dataset.modo === "colar"; mostrar(); },
  atualizar: () => mostrar(),
  sair: async () => { await comToken("sair"); sessao.token = null; irPara("#entrar"); },
  "apagar-jogo": (b) => salvar("apagar_jogo", { id: Number(b.dataset.id) }, "Jogo apagado."),
  "apagar-resultado": () => salvar("resultado", { dezenas: null }, "Resultado apagado."),
  "apagar-foto": (b) => salvar("foto_apagar", { id: Number(b.dataset.id) }, "Foto apagada."),
  membro: (b) => salvar("membro", { id: Number(b.dataset.id), acao: b.dataset.fazer, senha: null, valor: null },
    { recusar: "Cadastro recusado.", remover: "Pessoa removida.",
      promover: "Agora essa pessoa também é adm.", rebaixar: "Essa pessoa voltou a ser membro." }[b.dataset.fazer]),
};

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, botao = f.querySelector("button:not([type=button])"), onde = f.querySelector(".aviso");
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
  if (r?.erro && b.isConnected) b.insertAdjacentHTML("afterend", `<p class="aviso" role="alert">${esc(r.erro)}</p>`);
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
      div.insertAdjacentHTML("beforeend", `<p class="acoes"><button class="texto" data-acao="apagar-foto" data-id="${id}" data-confirma>Apagar foto</button></p>`);
    caixa.append(div);
  }
}, true);

addEventListener("hashchange", () => { scrollTo(0, 0); mostrar(); });
mostrar();
