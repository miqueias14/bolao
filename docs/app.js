import { URL_DO_BANCO, CHAVE_PUBLICA } from "./config.js?v=17";
import { lerJogos, lerDezenas } from "./dezenas.js?v=17";
import { dataBR, relogio, faixas, consultar, baixar, csv, reais, lerValor, premioTotal } from "./painel.js?v=17";
import { lerImagens, novosJogos } from "./leitor.js?v=17";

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
function campo(rotulo, nome, extra = "", { ajuda = "", antes = "", opcional = false } = {}) {
  const id = `c${++numero}`, senha = extra.includes('type="password"');
  return `<div class="campo"><label for="${id}">${rotulo}</label>
    <div class="entrada">${antes && `<span>${antes}</span>`}<input id="${id}" name="${nome}"${opcional ? "" : " required"} ${extra}>
    ${senha ? `<button type="button" class="olho" data-acao="mostrar-senha">Mostrar</button>` : ""}</div>${ajuda && `<small>${ajuda}</small>`}</div>`;
}
const USUARIO = 'autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="40"';
const campoNome = (ajuda) => campo("Seu nome", "nome", 'autocomplete="name" maxlength="60"', { ajuda });
const campoTelefone = () => campo("Telefone", "telefone", 'type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" placeholder="(85) 99999-9999"', { ajuda: "WhatsApp, com DDD. Só o adm vê." });
const telefone = (t) => t && `<a href="https://wa.me/55${t}" target="_blank" rel="noopener">(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}</a>`;
const campoSenha = (minimo) => campo("Senha", "senha", `type="password" autocomplete="new-password" minlength="${minimo}"`, { ajuda: `Pelo menos ${minimo} letras ou números.` });
const formulario = (acao, dentro, botoes, extra = "") =>
  `<form data-acao="${acao}" ${extra}>${dentro}<p class="aviso" role="alert"></p>${botoes.startsWith("<") ? botoes : `<button>${botoes}</button>`}</form>`;
const bolas = (ds, sorteadas) => `<ul class="dezenas${sorteadas ? " apurado" : ""}">${ds.map((d) =>
  sorteadas?.includes(d) ? `<li class="acerto" aria-label="${d}, acertou">${dois(d)}</li>` : `<li>${dois(d)}</li>`).join("")}</ul>`;
const acertos = (jogo) => jogo.dezenas.filter((d) => estado.resultado.includes(d)).length;
const PREMIO = { 4: "quadra", 5: "quina", 6: "sena" };

const cartao = (j, comAcoes) => `
    <div class="jogo" data-jogo="${j.dezenas}"${estado.resultado ? ` data-acertos="${acertos(j)}"` : ""}>
      <div class="rotulo"><b>Jogo ${j.i + 1}</b>${estado.resultado ? `<span${PREMIO[Math.min(acertos(j), 6)] ? ' class="premio"' : ""}>${plural(acertos(j), "acerto", "acertos")}</span>` : ""}</div>
      ${bolas(j.dezenas, estado.resultado)}
      ${comAcoes && !encerrado() ? `<div class="acoes"><a class="botao texto" href="#corrigir/${j.id}">Corrigir</a>
        <button class="texto" data-acao="apagar-jogo" data-id="${j.id}" data-confirma>Apagar</button></div>` : ""}
    </div>`;
function listaDeJogos(comAcoes) {
  if (!estado.jogos.length) return `<section class="bloco"><h2>Jogos</h2><p class="nota">Nenhum jogo lançado ainda.</p></section>`;
  const res = estado.resultado;
  const ordem=estado.jogos.map((j,i)=>({...j,i}));
  if(res&&!comAcoes)ordem.sort((a,b)=>acertos(b)-acertos(a));
  return `<section class="bloco"><h2>${comAcoes ? plural(estado.jogos.length, "jogo", "jogos") : "Números jogados"}</h2><input class="util" type="search" id="buscar-jogo" placeholder="Buscar dezenas, ex. 05 18" aria-label="Buscar dezenas"><div>${ordem.map((j) => cartao(j, comAcoes)).join("")}</div></section>`;
}

function volante(marcadas = []) {
  const casas = Array.from({ length: 60 }, (_, i) => i + 1).map((n) =>
    `<label class="casa"><input type="checkbox" name="n" value="${n}"${marcadas.includes(n) ? " checked" : ""}>${dois(n)}</label>`);
  return `<fieldset class="volante" aria-label="Números de 1 a 60">${casas.join("")}</fieldset>
    <p class="nota" data-conta aria-live="polite">${marcadas.length} marcados</p>`;
}


const encerrado=()=>estado.edicao.fechado;
const baseSite=location.origin+location.pathname;
const convite=new URLSearchParams(location.search).get("convite");
const zap=(texto)=>`https://wa.me/?text=${encodeURIComponent(texto)}`;
function totalDeJogos(){
  const e=estado.edicao;
  return `<section class="total"><p>Total de jogos</p>
    <p class="valor" data-total-jogos>${estado.jogos.length}</p>
    <ul><li data-tempo>${estado.resultado?"Sorteado":relogio(e.data)}</li><li>Sorteio em ${dataBR(e.data).slice(0,5)}</li></ul>
    ${encerrado()?`<small>Lista encerrada</small>`:""}</section>`;
}
const total=()=>`<section class="total"><p>Participantes aprovados</p><p class="valor">${estado.participantes}</p>
  <ul><li>${plural(estado.jogos.length,"jogo","jogos")}</li><li data-tempo>${estado.resultado?"Sorteado":relogio(estado.edicao.data)}</li></ul></section>`;
function ferramentas(){
  return `<div class="bloco util"><p class="nota">${plural(estado.participantes, "participante", "participantes")} · ${estado.edicao.concurso?"Concurso "+estado.edicao.concurso+" · ":""}${dataBR(estado.edicao.data)} (Brasília)</p><div class="dupla"><button class="leve" data-acao="pdf">Imprimir / PDF</button><button class="leve" data-acao="csv">Excel (CSV)</button></div>
  <a class="botao leve" href="${zap(`Confira os ${estado.jogos.length} jogos do bolão em ${baseSite}`)}" target="_blank" rel="noopener">Compartilhar no WhatsApp</a></div>`;
}
function configuracao(){
  if(!estado.eu.principal)return "";
  const e=estado.edicao;
  const [dia,mes,ano,h,min]=dataBR(e.data).match(/\d+/g);
  const nova=!!estado.resultado;
  return `<section class="bloco caixa"><h2>${nova?"Próxima edição":"Configurar sorteio"}</h2>
  ${nova||!encerrado()?`<form data-acao="configurar" class="bloco">
  <label>Concurso (opcional)<input name="numero" type="number" min="1" max="2147483647" value="${nova?"":e.concurso||""}"></label>
  <label>Data e hora de Brasília<input name="data" type="datetime-local" required value="${nova?"":`${ano}-${mes}-${dia}T${h}:${min}`}"></label>
  <p class="aviso" role="alert"></p><button>${nova?"Arquivar e iniciar nova edição":"Salvar configuração"}</button></form>`:""}
  ${!encerrado()?`<button class="leve" data-confirma data-acao="fechar">Encerrar jogos definitivamente</button>`:""}
  <button class="leve" data-acao="historico">Histórico de alterações</button>
  <div id="historico"></div><button class="leve" data-acao="arquivo">Edições anteriores</button><div id="arquivo"></div>
  <button class="leve" data-acao="backup">Baixar cópia da edição</button></section>`;
}
// Campos de prêmio, na ordem em que o banco guarda.
const FAIXAS=[["sena","Sena"],["quina","Quina"],["quadra","Quadra"]];
const emCampo=(v)=>v?reais(v).replace("R$ ",""):"";
function preencher(f,{dezenas,premios}){
  f.elements.dezenas.value=dezenas.map(dois).join(" ");
  f.dataset.premios=JSON.stringify(premios);
}
const gerenciar=acao=>salvar("gerir",{acao},"Alteração salva.");
const extras={
  pdf:()=>window.print(),
  csv:()=>csv(estado.jogos),
  convite:()=>gerenciar("convite"),abrir:()=>gerenciar("abrir"),fechar:()=>gerenciar("fechar"),
  lote:()=>{
    const ids=[...tela.querySelectorAll("[data-lote]:checked")].filter(i=>!i.closest(".pessoa").hidden).map(i=>Number(i.value));
    if(!ids.length)return {erro:"Selecione os cadastros pendentes."};
    return salvar("aprovar_lote",{ids},"Cadastros aprovados.");
  },
  codigo:async b=>{
    const r=await comToken("codigo");
    if(r.codigo)b.nextElementSibling.textContent=r.codigo;
    return r;
  },
  caixa:async()=>{
    try{
      preencher(tela.querySelector('form[data-acao="resultado"]'),await consultar(estado.edicao));
      avisar("Dezenas e premiação consultadas na Caixa. Confira as dezenas antes de salvar.");
    }catch{return {erro:"Resultado não confirmado. Confira a data e o concurso ou digite as dezenas."};}
  },
  historico:async()=>{
    const r=await comToken("gerir",{acao:"historico"});
    if(!r.erro&&tela.querySelector("#historico"))tela.querySelector("#historico").innerHTML=(r.itens||[]).map(h=>`<details><summary>${dataBR(h.instante)} · ${esc(h.autor)} · ${esc(h.evento)}</summary>${esc(JSON.stringify(h.detalhe))}</details>`).join("")||"Sem alterações.";
    return r;
  },
  arquivo:async()=>{
    const r=await comToken("arquivo");
    if(!r.erro&&tela.querySelector("#arquivo"))tela.querySelector("#arquivo").innerHTML=(r.lista||[]).map(x=>`<button data-acao="edicao" data-id="${x.id}">Baixar ${x.concurso||""} · ${dataBR(x.data)}</button>`).join("")||"Sem edições anteriores.";
    return r;
  },
  edicao:async b=>{
    const r=await comToken("arquivo",{edicao:Number(b.dataset.id)});
    if(r?.jogos||r?.data)baixar("edicao-"+b.dataset.id+".json",JSON.stringify(r));
    return r;
  },
  backup:async()=>{
    const {concurso,data}=estado.edicao;
    const copia={concurso,data,resultado:estado.resultado,premios:estado.premios,jogos:estado.jogos,fotos:[]};
    for(const id of estado.fotos){
      const r=await comToken("foto",{id});
      if(!r.dados)return {erro:"Não foi possível copiar todas as fotos."};
      copia.fotos.push({id,jogos:estado.vinculos[id],dados:r.dados});
    }
    baixar("bolao.json",JSON.stringify(copia));
  }
};
// ---------------------------------------------------------------- telas de fora
const capa = () => `<section class="capa"><h1>Bolão da Virada</h1>
  <ul class="dezenas sorteadas" aria-hidden="true">${dataBR(estado.data||"2026-12-31T20:00:00-03:00").slice(0,10).split("/").map(n=>`<li>${n.slice(-2)}</li>`).join("")}</ul>
  <p class="nota">Sorteio · ${dataBR(estado.data||"2026-12-31T20:00:00-03:00")} (Brasília)</p></section>`;
const fora = {
  recuperar:()=>`<section class="bloco"><h2>Recuperar acesso</h2><p>Use o código gerado em Minha conta. Sem ele, fale com o administrador.</p>
  ${formulario("recuperar",campo("Código de recuperação","codigo",'autocomplete="off"')+campoSenha(8),"Redefinir senha")}<a href="#entrar">Voltar</a></section>`,
  entrar: () => `${capa()}<section class="caixa bloco"><h2>Entrar</h2>
    ${formulario("entrar", campo("Usuário", "usuario", USUARIO) +
      campo("Senha", "senha", 'type="password" autocomplete="current-password"'), "Entrar")}</section>
    <section class="bloco"><p class="nota">Primeira vez aqui? Os jogos aparecem depois que o adm aprovar seu cadastro.</p>
    <a class="botao leve" href="#cadastro">Fazer meu cadastro</a><a href="#recuperar">Esqueci minha senha</a></section>`,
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
function manchete() {
  if (!estado.jogos.length) return "Nenhum jogo foi lançado.";
  const notas = estado.jogos.map(acertos), melhor = Math.max(...notas);
  const quais = notas.flatMap((n, i) => (n === melhor ? [i + 1] : []));
  const lista = new Intl.ListFormat("pt-BR").format(quais.map(String));
  return PREMIO[melhor] ? `Deu ${PREMIO[melhor]} no${quais.length > 1 ? "s jogos" : " jogo"} ${lista}!`
    : `O melhor jogo teve ${plural(melhor, "acerto", "acertos")}.`;
}
const saiu = () => (estado.resultado ? `<section class="caixa bloco"><h2>Saiu o resultado</h2><p>${manchete()}</p>
  <a class="botao" href="#resultado">Ver o resultado e o prêmio</a></section>` : "");
// O que todo mundo vê em Resultado: se acertou, quanto ganhou e com quais jogos.
function placar() {
  const { resultado, premios, edicao, jogos } = estado;
  if (!resultado) return `<section class="total"><p>O resultado ainda não saiu</p><p class="valor dinheiro" data-tempo>${relogio(edicao.data)}</p>
      <ul><li>Sorteio em ${dataBR(edicao.data)} (Brasília)</li></ul></section>
    <section class="caixa bloco"><h2>Como vai funcionar</h2>
      <p class="nota">Depois do sorteio, esta tela mostra os números sorteados, se o bolão acertou e o valor do prêmio.</p>
      <ul class="regras"><li><b>6 acertos</b> Sena</li><li><b>5 acertos</b> Quina</li><li><b>4 acertos</b> Quadra</li></ul></section>`;
  const ganhos = faixas(jogos, resultado), ganhou = ganhos.some(Boolean), valor = premioTotal(ganhos, premios);
  const maior = Math.max(0, ...jogos.map(acertos));
  const melhores = jogos.map((j, i) => ({ ...j, i })).filter((j) => (ganhou ? acertos(j) >= 4 : maior && acertos(j) === maior)).sort((a, b) => acertos(b) - acertos(a));
  return `<section class="total${ganhou ? "" : " apagado"}"><p>${ganhou ? "O bolão acertou!" : "Resultado do bolão"}</p>
      <p class="valor dinheiro">${!ganhou ? "Não foi desta vez" : valor === null ? "Valor ainda não informado" : reais(valor)}</p>
      <ul><li>${manchete()}</li></ul></section>
    <section class="bloco"><h2>Números sorteados</h2>${bolas(resultado).replace('"dezenas"', '"dezenas sorteadas"')}</section>
    ${ganhou ? `<section class="caixa bloco"><h2>Prêmios do bolão</h2><ul class="regras">${FAIXAS.map(([, nome], i) =>
      `<li><b>${plural(ganhos[i], "acerto", "acertos").replace(/acertos?/, nome.toLowerCase() + (ganhos[i] === 1 ? "" : "s"))}</b> ${
        !ganhos[i] ? "" : premios?.[i] ? (ganhos[i] > 1 ? `${reais(premios[i])} cada` : reais(premios[i])) : "Valor não informado"}</li>`).join("")}</ul>
      <p class="nota">Conta feita com os valores divulgados pela Caixa. O valor que vale é o pago por ela.</p></section>` : ""}
    ${melhores.length ? `<section class="bloco"><h2>${ganhou ? "Jogos premiados" : "Quem chegou mais perto"}</h2><div>${melhores.slice(0, 10).map((j) => cartao(j)).join("")}</div>
      <a class="botao leve" href="#jogos">Ver todos os jogos</a></section>` : ""}`;
}

const formSenha = (id) => formulario("senha", campo("Nova senha", "senha", 'type="password" autocomplete="off" autocapitalize="none" spellcheck="false" minlength="6"', { ajuda: "Pelo menos 6 letras ou números." }),
  `<button class="leve">Trocar senha</button>`, `data-id="${id}"`);

const dentro = {
  jogos: () => `${totalDeJogos()}${saiu()}${listaDeJogos(false)}${estado.jogos.length ? `<p class="nota">Todos os jogos valem para todo mundo do bolão.</p>` : ""}
    ${estado.fotos.length ? `<details class="caixa" data-fotos><summary class="linha">Ver o comprovante da lotérica</summary><div class="fotos"></div></details>` : ""}
    ${ferramentas()}`,

  adm: () => encerrado()?`<h2>Jogos encerrados</h2>${listaDeJogos(false)}<a href="#jogos">Ver comprovantes e jogos</a>`:`<section class="bloco"><h2>Lançar jogos</h2>
    <div class="modos"><button data-acao="modo" data-modo="colar" aria-pressed="${colando}">Colar lista</button>
      <button data-acao="modo" data-modo="tocar" aria-pressed="${!colando}">Tocar nos números</button></div>
    ${colando ? formulario("lancar", `<div class="campo"><label for="lista">Um jogo por linha</label>
      <textarea id="lista" name="texto" required placeholder="04 11 23 35 47 58"></textarea>
      <small>Cole quantos quiser de uma vez, com 6 a 20 números cada.</small></div>`, "Salvar jogos")
      : formulario("lancar-volante", volante(), "Salvar este jogo")}
    ${colando?`<div class="dupla"><label class="botao leve escolher">CSV / JSON<input type="file" accept=".csv,.txt,.json" data-importar></label><label class="botao leve escolher">Ler bilhete ou prints<input type="file" accept="image/*" multiple data-ocr></label></div><p class="nota" id="leitura" role="status">Pode escolher vários prints do carrinho da Caixa de uma vez. Confira cada linha antes de salvar.</p>`:""}
    </section>
    ${listaDeJogos(true)}
    <section class="caixa bloco"><h2>Comprovante da lotérica</h2>
      <p class="nota">Opcional. Antes de fotografar, cubra o código de barras e o QR code: o bilhete é de quem apresenta.</p>
      <label>Vincular aos jogos (opcional)<input id="vinculos" placeholder="Ex. 1, 2, 3"></label>
      <label class="botao leve escolher">Enviar foto<input type="file" accept="image/*" data-foto aria-label="Foto do comprovante"></label><p class="aviso" role="alert" data-aviso-foto></p>
      ${estado.fotos.length ? `<details data-fotos><summary class="linha">${plural(estado.fotos.length, "foto salva", "fotos salvas")}</summary><div class="fotos"></div></details>` : ""}</section>`,

  corrigir: (id) => {
    const i = estado.jogos.findIndex((j) => j.id === Number(id));
    if (i < 0 || encerrado()) { location.hash = "#adm"; return ""; }
    return `<section class="bloco"><h2>Corrigir o jogo ${i + 1}</h2>
      ${formulario("corrigir", volante(estado.jogos[i].dezenas), "Salvar correção", `data-id="${Number(id)}"`)}
      <a class="botao leve" href="#adm">Voltar sem mudar</a></section>`;
  },

  resultado: () => estado.eu.papel !== "adm" ? placar() : `${estado.resultado ? placar() : ""}<section class="bloco"><h2>${estado.resultado ? "Corrigir o resultado" : "Resultado do sorteio"}</h2>
    <p class="nota">Sorteio · ${dataBR(estado.edicao.data)} (Brasília). Salvar o resultado encerra os jogos definitivamente.</p><button data-acao="caixa" class="leve">Buscar dezenas e premiação na Caixa</button><p class="nota" id="consulta">Digite as dezenas ou busque na Caixa. A premiação será importada quando as dezenas coincidirem com o resultado oficial.</p>
    ${formulario("resultado", campo("As 6 dezenas sorteadas", "dezenas",
      `autocomplete="off" placeholder="00 00 00 00 00 00" value="${(estado.resultado || []).map(dois).join(" ")}"`) +
      `<p class="nota">Premiação: ${estado.premios?.some(Boolean) ? estado.premios.map((v,i)=>`${FAIXAS[i][1]} ${v?reais(v):"pendente"}`).join(" · ") : "aguardando consulta à Caixa"}</p>`, "Salvar resultado")}
    ${estado.resultado ? `<button class="leve" data-acao="apagar-resultado" data-confirma>Apagar resultado</button>` : ""}</section>${configuracao()}`,

  membros: async () => {
    const r = await comToken("membros");
    if (r.erro) return `<p class="aviso">${esc(r.erro)}</p>`;
    const grupo = (s) => r.membros.filter((m) => !m.sou_eu && m.situacao === s);
    const nome = (m) => `<span class="nome">${esc(m.nome)}${m.papel === "adm" ? ` <span class="selo">adm</span>` : ""}<small>${esc(m.usuario)}</small></span>`;
    const principal = estado.eu.principal;
    const aprovar = (m, outro) => `<div class="pessoa"><div class="quem">${nome(m)}${telefone(m.telefone) || ""}</div><div class="dentro">${formulario("aprovar", m.situacao==="pendente"?`<label><input type="checkbox" data-lote value="${m.id}"> Selecionar</label>`:"",
      `<div class="dupla"><button>Aprovar</button>${outro}</div>`, `data-id="${m.id}"`)}</div></div>`;
    const remover = (m) => `<button type="button" class="leve" data-acao="membro" data-id="${m.id}" data-fazer="remover" data-confirma>Remover</button>`;
    const cargo = (m) => (!principal ? "" : `<button type="button" class="leve" data-acao="membro" data-id="${m.id}" data-fazer="${m.papel === "adm" ? "rebaixar" : "promover"}" data-confirma>${m.papel === "adm" ? "Tirar de adm" : "Tornar adm"}</button>`);
    // Em outro adm, só o principal mexe.
    const aprovado = (m) => (m.papel === "adm" && !principal
      ? `<div class="pessoa"><div class="quem">${nome(m)}</div></div>`
      : conta(m, nome(m), `<div class="dupla">${cargo(m)}${remover(m)}</div>`));
    const conta = (m, titulo, fim = "") => `<details class="pessoa"><summary>${titulo}</summary>
      <div class="dentro">${m.telefone ? `<p>Telefone: ${telefone(m.telefone)}</p>` : ""}${formSenha(m.id)}${fim}</div></details>`;
    const [pendentes, aprovados, recusados] = ["pendente", "aprovado", "recusado"].map(grupo);
    const texto = encodeURIComponent(`Faça seu cadastro para ver os jogos do nosso bolão da Mega da Virada: ${baseSite}${estado.edicao.convite?"?convite="+estado.edicao.convite+"#cadastro":""}`);
    return `${total()}
      <details><summary class="linha">Buscar, filtrar e gerenciar convites</summary>      <div class="bloco"><input type="search" id="busca" placeholder="Nome, usuário ou telefone" aria-label="Buscar participante">
      <select id="filtro" aria-label="Situação"><option value="">Todos</option><option>Pendentes</option><option>Aprovados</option><option>Recusados</option></select>
      ${principal?`<button data-acao="convite" data-confirma class="leve">${estado.edicao.convite?"Renovar convite":"Exigir convite"}</button>${estado.edicao.convite?'<button data-acao="abrir" data-confirma class="leve">Permitir cadastro sem convite</button>':""}`:""}
      </div>
</details>
      <section class="bloco" data-grupo="Pendentes"><h2>Esperando você (${pendentes.length})</h2>
      ${pendentes.length ? `<div class="pessoas">${pendentes.map((m) => aprovar(m,
        `<button type="button" class="leve" data-acao="membro" data-id="${m.id}" data-fazer="recusar">Recusar</button>`)).join("")}</div>`
        : `<p class="nota">Ninguém esperando agora. Mande o link para o pessoal se cadastrar.</p>`}
      ${pendentes.length>1?`<button data-confirma data-acao="lote">Aprovar selecionados</button>`:""}
      <a class="botao leve" href="https://wa.me/?text=${texto}" target="_blank" rel="noopener">Mandar o link no WhatsApp</a>
      </section>
      <section class="bloco" data-grupo="Aprovados"><h2>Aprovados (${aprovados.length})</h2>
      ${aprovados.length ? `<p class="nota">Toque em um nome para gerenciar o acesso.</p>
        <div class="pessoas">${aprovados.map(aprovado).join("")}</div>` : `<p class="nota">Ninguém aprovado ainda.</p>`}</section>
      ${recusados.length ? `<section class="bloco" data-grupo="Recusados"><h2>Recusados (${recusados.length})</h2><div class="pessoas">${recusados.map((m) => aprovar(m, remover(m))).join("")}</div></section>` : ""}`;
  },

  conta: async () => {
    const { nome, usuario, papel } = estado.eu, adm = papel === "adm";
    const r = adm ? await comToken("membros") : {};
    if (r.erro) return `<p class="aviso">${esc(r.erro)}</p>`;
    const eu = r.membros?.find((m) => m.sou_eu);
    return `<section class="bloco"><h2>Minha conta</h2>
      <div class="pessoa"><div class="quem"><span class="nome">${esc(nome)}${adm ? ` <span class="selo">adm</span>` : ""}<small>${esc(usuario)}</small></span></div></div></section>
      ${eu ? `<section class="caixa bloco"><h2>Trocar minha senha</h2>${formSenha(eu.id)}</section>` : ""}
      <section class="caixa bloco"><h2>Código de recuperação</h2>
      <p class="nota">Serve para entrar se você esquecer a senha. Guarde em local seguro. Gerar outro código ou trocar a senha invalida o anterior.</p>
      <button class="leve" data-acao="codigo">Gerar código de recuperação</button><p class="codigo"></p></section>`;
  },
};

// ---------------------------------------------------------------- montagem
const ABAS = {
  adm: ["Lançar", '<path d="M12 5v14M5 12h14"/>'],
  membros: ["Membros", '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.4-3.6 3-5.5 6.5-5.500s6.1 1.9 6.5 5.500M16 4.800a3.5 3.5 0 0 1 0 6.400M18.5 15c1.8.9 2.8 2.6 3 5"/>'],
  resultado: ["Resultado", '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.500c0 3 1.2 4.5 3.7 4.700M17 6h3.500c0 3-1.2 4.5-3.7 4.700M12 14v4M8 20h8"/>'],
  jogos: ["Ver jogos", '<circle cx="7" cy="7" r="3.5"/><circle cx="17" cy="7" r="3.5"/><circle cx="7" cy="17" r="3.5"/><circle cx="17" cy="17" r="3.5"/>'],
};
const cabecalho = (aba) => (estado.eu ? `<h1>Bolão da Virada</h1><nav aria-label="Conta">${
  estado.eu.situacao === "aprovado" ? `<a class="botao texto" href="#conta"${aba === "conta" ? ' aria-current="page"' : ""}>Minha conta</a>` : ""}<button class="texto" data-acao="sair">Sair</button></nav>` : "");
const abas = (atual) => `<nav class="abas" aria-label="Áreas do site"><div>${(estado.eu.papel === "adm" ? Object.keys(ABAS) : ["jogos", "resultado"]).map((k) => [k, ABAS[k]]).map(([k, [nome, icone]]) =>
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
// A tela de carregamento só existe até a primeira resposta.
const pronto = () => document.getElementById("carregando")?.remove();
function falhou(erro) {
  pronto();
  tela.innerHTML = `<section class="caixa bloco"><p class="aviso">${esc(erro)}</p><button data-acao="atualizar">Tentar de novo</button></section>`;
}
async function mostrar() {
  const minha = ++vez;
  clearTimeout(espera);
  if (!URL_DO_BANCO) { pronto(); tela.innerHTML = fora.fechado(); return; }
  if (sessao.token) {
    const r = await comToken("ver");
    if (minha !== vez) return;
    if (r.erro) return falhou(r.erro);
    if(r.eu?.situacao==="aprovado"&&!r.edicao)return falhou("O administrador precisa atualizar o banco do bolão.");
    estado = r.sair ? {} : r;
  } else estado = {};

  const [pedida, id] = location.hash.slice(1).split("/");
  let aba, html;
  if (!estado.eu) {
    const r = await banco("estado");
    if (minha !== vez) return;
    if (r.erro) return falhou(r.erro);
    estado.data=r.data;
    html = pedida==="recuperar" ? fora.recuperar() : !r.tem_adm ? fora.primeiro() : pedida === "cadastro" ? fora.cadastro() : fora.entrar();
  }
  else if (estado.eu.situacao !== "aprovado") {
    html = esperando();
    if (estado.eu.situacao === "pendente") espera = setTimeout(mostrar, 30000);
  } else {
    const adm = estado.eu.papel === "adm";
    aba = !adm ? (["conta", "resultado"].includes(pedida) ? pedida : "jogos") : Object.hasOwn(dentro, pedida) ? pedida : "adm";
    html = await dentro[aba](id);
    if (minha !== vez) return;
    if (!sessao.token) return mostrar();
  }
  const doAdm = estado.eu?.papel === "adm";
  topo.innerHTML = cabecalho(aba);
  tela.innerHTML = html;
  pronto();
  document.querySelector(".abas")?.remove();
  if (aba) tela.insertAdjacentHTML("afterend", abas(aba));
  document.body.classList.toggle("com-abas", !!aba);
  if(doAdm&&aba==="resultado"&&(!estado.resultado||!estado.premios)&&Date.now()>=Date.parse(estado.edicao.data)){
    const f=tela.querySelector('form[data-acao="resultado"]');
    consultar(estado.edicao).then(r=>{
      const campos=[f.elements.dezenas];
      if(!f.isConnected||campos.some(c=>c.value!==c.defaultValue)||estado.resultado&&String(estado.resultado)!==String(r.dezenas))return;
      preencher(f,r);
      tela.querySelector("#consulta").textContent="Dados da Caixa. Confira as dezenas e os prêmios antes de salvar.";
    }).catch(()=>{});
  }
}

function irPara(hash) {
  if (location.hash === hash) mostrar(); else location.hash = hash;
}

// ---------------------------------------------------------------- ações
const marcadas = (f) => new FormData(f).getAll("n").join(" ");
async function entrarCom(funcao, f) {
  const dados=Object.fromEntries(new FormData(f));
  if(funcao==="cadastrar"&&convite)dados.codigo=convite;
  const r=await banco(funcao,dados);
  if(r.token&&convite)history.replaceState(null,"",location.pathname);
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
  recuperar: async f=>{
    const r=await banco("recuperar",Object.fromEntries(new FormData(f)));
    if(!r.erro){avisar("Senha redefinida.");irPara("#entrar");}
    return r;
  },
  configurar:f=>{
    if(estado.resultado&&!confirm("Arquivar jogos e fotos e começar outra edição com os mesmos participantes?"))return;
    return salvar("gerir",{acao:estado.resultado?"nova":"configurar",numero:Number(f.elements.numero.value)||null,data_nova:f.elements.data.value+":00-03:00"},"Edição configurada.");
  },
  lancar: (f) => {
    if(f.dataset.fotoLida&&!confirm("Você conferiu todas as dezenas e a quantidade de jogos com a foto original? A leitura pode trocar números."))return;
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
  aprovar: (f) => salvar("membro", { id: Number(f.dataset.id), acao: "aprovar", senha: null }, "Cadastro aprovado."),
  resultado: async (f) => {
    const r = lerDezenas(f.elements.dezenas.value, 6, 6);
    if (r.erro) return { erro: `O resultado: ${r.erro}.` };
    let premios = String(estado.resultado)===String(r.dezenas) ? estado.premios : null;
    try {
      const oficial=await consultar(estado.edicao);
      if(String(oficial.dezenas)===String(r.dezenas)) premios=oficial.premios;
    } catch { /* a consulta pode falhar; as dezenas ainda podem ser publicadas */ }
    return salvar("resultado", { dezenas: r.dezenas, premios }, premios?.some(Boolean) ? "Resultado e premiação salvos." : "Dezenas salvas. Premiação pendente; tente buscar na Caixa depois.");
  },
  senha: (f) => salvar("membro", { id: Number(f.dataset.id), acao: "senha", senha: f.elements.senha.value }, "Senha trocada."),
};
const clicar = {
  ...extras,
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
  membro: (b) => salvar("membro", { id: Number(b.dataset.id), acao: b.dataset.fazer, senha: null },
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
    try {
      const lista=tela.querySelector("#vinculos").value.trim();
      const ids=lista?lista.split(/[,\s;]+/).map(n=>estado.jogos[Number(n)-1]?.id):[];
      if(ids.includes(undefined))r={erro:"Confira os números dos jogos."};
      else r = await salvar("foto_salvar", { ids, dados: await encolher(e.target.files[0]) }, "Foto salva."); }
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
      const ns=estado.jogos.flatMap((j,i)=>estado.vinculos?.[id]?.includes(j.id)?[i+1]:[]);
      if(ns.length)div.append("Jogos: "+ns.join(", "));
      div.append(img);
    } else div.textContent = r.erro || "Foto não disponível.";
    if (!encerrado() && estado.eu?.papel === "adm" && location.hash !== "#jogos")
      div.insertAdjacentHTML("beforeend", `<p class="acoes"><button class="texto" data-acao="apagar-foto" data-id="${id}" data-confirma>Apagar foto</button></p>`);
    caixa.append(div);
  }
}, true);

addEventListener("hashchange", () => { scrollTo(0, 0); mostrar(); });
mostrar();

document.addEventListener("input",e=>{
  if(e.target.id==="buscar-jogo"){
    const ns=(e.target.value.match(/\d+/g)||[]).map(Number);
    for(const j of tela.querySelectorAll("[data-jogo]"))j.hidden=!ns.every(n=>j.dataset.jogo.split(",").map(Number).includes(n));
  }
  if(["busca","filtro"].includes(e.target.id)){
    const normal=s=>s.normalize("NFD").replace(/\p{M}|[()\s-]/gu,"").toLowerCase();
    const busca=normal(tela.querySelector("#busca").value),grupo=tela.querySelector("#filtro").value;
    for(const g of tela.querySelectorAll("[data-grupo]")){
      g.hidden=!!grupo&&grupo!==g.dataset.grupo;
      for(const p of g.querySelectorAll(".pessoa")){
        p.hidden=!normal(p.querySelector(".nome").textContent+(p.querySelector("a")?.textContent||"")).includes(busca);
      }
    }
  }
});
// Cobre a tela durante a leitura, mostra o andamento e deixa parar.
function abrirCarga(total) {
  const d = document.createElement("dialog");
  d.className = "carga";
  d.setAttribute("aria-labelledby", "lendo");
  d.innerHTML = `<h2 class="marca" id="lendo">Lendo os jogos</h2>
    <ul class="dezenas" aria-hidden="true">${"<li></li>".repeat(6)}</ul>
    <div class="andamento" role="status"><p data-imagem>Preparando o leitor</p><p data-achados></p></div>
    <progress max="${total}" value="0" aria-label="Imagens lidas"></progress>
    <p>Leva uns 10 segundos por imagem. Deixe esta tela aberta.</p>
    <button type="button" class="botao leve">Parar leitura</button>`;
  let parou = false, acesa;
  const botao = d.querySelector("button");
  const parar = () => { parou = true; botao.disabled = true; botao.textContent = "Parando…"; };
  botao.onclick = parar;
  d.oncancel = (e) => { e.preventDefault(); parar(); };
  document.body.append(d);
  d.showModal();
  // Evita que o celular apague a tela no meio da leitura, onde o navegador permite.
  navigator.wakeLock?.request("screen").then((w) => { acesa = w; if (!d.isConnected) w.release(); }).catch(() => {});
  return {
    parou: () => parou,
    fechar() { d.remove(); acesa?.release(); },
    avancar(n, _, achados) {
      if (parou) return false;
      d.querySelector("[data-imagem]").textContent = `Imagem ${n} de ${total}`;
      d.querySelector("[data-achados]").textContent = achados ? plural(achados, "jogo encontrado", "jogos encontrados") : "";
      d.querySelector("progress").value = n - 1;
    },
  };
}
// Põe na lista só os jogos novos e conta o que aconteceu com cada print.
async function lerPrints(arquivos, texto, info) {
  info.textContent = "";
  const carga = abrirCarga(arquivos.length);
  let r;
  try { r = await lerImagens(arquivos, carga.avancar); } finally { carga.fechar(); }
  const { lidos, cortados, falhas } = r;
  const { novos, repetidos, conferir } = novosJogos(lidos, [...estado.jogos.map((j) => j.dezenas), ...lerJogos(texto.value).jogos]);
  const linha = (ds) => ds.map(dois).join(" ");
  if (novos.length) texto.form.dataset.fotoLida = "sim";
  texto.value = [texto.value.trim(), ...novos.map(linha)].filter(Boolean).join("\n");
  const naLista = lerJogos(texto.value).jogos.length;
  const titulo = novos.length ? `${plural(novos.length, "jogo novo", "jogos novos")} na lista`
    : carga.parou() ? "Leitura parada" : lidos.length ? "Nenhum jogo novo" : "Não achei nenhum jogo";
  const partes = [
    carga.parou() && (lidos.length ? "Você parou a leitura. Ficaram só as imagens já lidas." : "Nenhum jogo entrou na lista."),
    repetidos && `${plural(repetidos, "repetido pulado", "repetidos pulados")}, porque já estava${repetidos > 1 ? "m" : ""} no bolão ou na lista.`,
    cortados && `${plural(cortados, "jogo cortado ou ilegível ficou", "jogos cortados ou ilegíveis ficaram")} de fora. Veja se aparece inteiro em outro print.`,
    falhas.length && `Não achei jogos em: ${falhas.join(", ")}. Tente um print mais nítido, com os números inteiros na tela.`,
    conferir.length && `Confira com atenção, a leitura ficou em dúvida:\n${conferir.map(linha).join("\n")}`,
    naLista && `A lista tem ${plural(naLista, "jogo ainda não salvo", "jogos ainda não salvos")}. Compare com o original e toque em Salvar jogos.`,
  ].filter(Boolean);
  info.textContent = [`${titulo}.`, ...partes].join("\n");
  return [titulo, partes];
}
// Mostra o resultado da leitura no meio da tela. O mesmo texto fica abaixo da lista.
function avisarLeitura([titulo, partes]) {
  const d = document.createElement("dialog");
  d.className = "aviso";
  d.setAttribute("aria-labelledby", "aviso-titulo");
  d.innerHTML = `<h2 id="aviso-titulo">${esc(titulo)}</h2>${partes.map((t) => `<p>${esc(t)}</p>`).join("")}
    <div class="escolhas"><button type="button" data-ok>OK</button><button type="button" class="leve" data-outra>Colocar outra imagem</button></div>`;
  d.onclose = () => d.remove();
  d.querySelector("[data-ok]").onclick = () => d.close();
  d.querySelector("[data-outra]").onclick = () => { d.close(); tela.querySelector("[data-ocr]")?.click(); };
  document.body.append(d);
  d.showModal();
}
document.addEventListener("change",async e=>{
  const i=e.target;
  if(!i.matches("[data-importar],[data-ocr]")||!i.files.length)return;
  const texto=tela.querySelector("#lista"),info=tela.querySelector("#leitura");
  info.textContent="Lendo arquivo…";
  i.disabled=true;
  let aviso;
  try{
    if("ocr" in i.dataset){aviso=await lerPrints([...i.files],texto,info);return;}
    let linhas=await i.files[0].text();
    if(i.files[0].name.toLowerCase().endsWith(".json")){
      linhas=JSON.parse(linhas).jogos.map(j=>j.dezenas.join(" ")).join("\n");
    }
    if(!linhas.trim())throw Error();
    texto.value=[texto.value.trim(),linhas.trim()].filter(Boolean).join("\n");
    info.textContent="Confira cada dezena e compare a quantidade de jogos com o original antes de salvar.";
  }catch{
    info.textContent="Não consegui ler. Tente de novo ou cole os jogos.";
    if("ocr" in i.dataset)aviso=["Não consegui ler",["Confira a internet e tente de novo, ou cole os jogos na lista."]];
  }
  finally{i.disabled=false;i.value="";if(aviso)avisarLeitura(aviso);}
});
setInterval(()=>{
  const t=tela.querySelector("[data-tempo]");
  if(t&&estado.edicao&&!estado.resultado)t.textContent=relogio(estado.edicao.data);
},1000);
let atualizando=false;
setInterval(async()=>{
  if(document.hidden||atualizando||!estado.edicao||location.hash==="#conta"||!(estado.eu.papel==="membro"||location.hash==="#jogos")||tela.querySelector("details[open]"))return;
  const antes=vez;
  atualizando=true;
  try{
    const r=await comToken("ver");
    if(antes!==vez||r.erro)return;
    if(r.sair||JSON.stringify(r)!==JSON.stringify(estado)){
      const busca=tela.querySelector("#buscar-jogo")?.value;
      await mostrar();
      const campo=tela.querySelector("#buscar-jogo");
      if(campo&&busca){campo.value=busca;campo.dispatchEvent(new Event("input",{bubbles:true}));}
    }
  }finally{atualizando=false;}
},30000);
if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("./sw.js").catch(()=>{});
