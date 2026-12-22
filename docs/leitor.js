// Lê jogos de fotos e prints. O reconhecimento roda no próprio aparelho.

// Só aceita dezenas de dois dígitos. Assim preço, concurso, relógio e datas ficam de fora.
const DEZENAS = /^[-–—_.~]*\d\d(?:[-–—_.~]+\d\d)*[-–—_.~]*$/;
const TRACO = /^[-–—_~]+$/;
const lista = (t) => (t.match(/\d\d/g) || []).map(Number);

// Agrupa as palavras com números em linhas, separando colunas distantes.
function linhas(palavras) {
  const uteis = palavras.filter((p) => DEZENAS.test(p.texto) || TRACO.test(p.texto)).sort((a, b) => a.x0 - b.x0);
  const altura = uteis.filter((p) => !TRACO.test(p.texto)).map((p) => p.y1 - p.y0).sort((a, b) => a - b);
  const h = altura[altura.length >> 1] || 1;
  const ls = [];
  for (const p of uteis) {
    const meio = (p.y0 + p.y1) / 2;
    const l = ls.find((x) => Math.abs(x.meio - meio) < h * 0.6 && p.x0 - x.x1 < h * 4);
    if (l) { l.texto += " " + p.texto; l.x1 = Math.max(l.x1, p.x1); l.y0 = Math.min(l.y0, p.y0); l.y1 = Math.max(l.y1, p.y1); }
    else ls.push({ texto: p.texto, meio, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1 });
  }
  return { h, ls: ls.map((l) => ({ ...l, dezenas: lista(l.texto), segue: /^[-–—_~]/.test(l.texto) })).filter((l) => l.dezenas.length)
    .sort((a, b) => a.meio - b.meio || a.x0 - b.x0) };
}

// No app da Caixa cada jogo ocupa duas linhas ou mais; a linha que continua começa com traço.
export function juntarJogos(palavras) {
  const { h, ls } = linhas(palavras);
  const grupos = [];
  for (const l of ls) {
    const g = grupos.findLast((x) => l.meio - x.at(-1).meio < h * 2.6 && Math.abs(l.x0 - x[0].x0) < h * 2.5);
    // Sem o traço, só junta linhas curtas, para não colar dois jogos de um bilhete.
    const curta = g && g.at(-1).dezenas.length <= 4 && l.dezenas.length <= 4 && g.flatMap((x) => x.dezenas).length < 6;
    if (g && (l.segue || curta)) g.push(l); else grupos.push([l]);
  }
  const jogos = [];
  let cortados = 0;
  for (const g of grupos) {
    const ds = g.flatMap((l) => l.dezenas);
    const certo = ds.length >= 6 && ds.length <= 20 && new Set(ds).size === ds.length && ds.every((d) => d >= 1 && d <= 60);
    // A Caixa mostra em ordem crescente; fora de ordem costuma ser erro de leitura.
    if (certo) jogos.push({ dezenas: [...ds].sort((a, b) => a - b), linhas: g, duvida: ds.some((d, i) => i && d < ds[i - 1]) });
    else if (ds.length > 1) cortados++;
  }
  return { jogos, cortados };
}

// Tira os repetidos (entre prints e com o que já está salvo) e separa os suspeitos.
export function novosJogos(lidos, existentes) {
  const vistos = new Set(existentes.map(String)), novos = [], duvidas = new Set();
  let repetidos = 0;
  for (const { dezenas, duvida } of lidos) {
    const k = String(dezenas);
    if (vistos.has(k)) { repetidos++; continue; }
    vistos.add(k);
    novos.push(dezenas);
    if (duvida) duvidas.add(k);
  }
  // Dois jogos que só diferem em um número podem ser o mesmo, lido errado em um dos prints.
  const quase = (a, b) => a.length === b.length && a.filter((n) => !b.includes(n)).length === 1;
  const todos = [...existentes, ...novos];
  const conferir = novos.filter((a) => duvidas.has(String(a)) || todos.some((b) => quase(a, b)));
  return { novos, repetidos, conferir };
}

// ---------------------------------------------------------------- reconhecimento
async function abrirLeitor() {
  if (!window.Tesseract) await new Promise((certo, errado) => {
    const s = document.createElement("script");
    s.src = "./ocr/tesseract.min.js"; s.onload = certo; s.onerror = errado;
    document.head.append(s);
  });
  const base = new URL("./ocr/", location.href).href;
  return Tesseract.createWorker("eng", 1, { workerPath: `${base}worker.min.js`, corePath: `${base}tesseract-core-lstm.wasm.js`,
    langPath: base, workerBlobURL: false, cacheMethod: "none" });
}
function folha(largura, altura) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(largura)); c.height = Math.max(1, Math.round(altura));
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high"; g.filter = "grayscale(1) contrast(130%)";
  return [c, g];
}
async function palavras(leitor, tela, modo, so = "") {
  await leitor.setParameters({ tessedit_pageseg_mode: modo, tessedit_char_whitelist: so });
  const { data } = await leitor.recognize(tela, {}, { text: false, blocks: true });
  return (data.blocks || []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words)
    .map((w) => ({ texto: w.text, ...w.bbox }));
}

// Segunda leitura: recorta só os números, um jogo por linha, e compara com a primeira.
async function conferir(leitor, tela, jogos) {
  const h = Math.max(...jogos.flatMap((j) => j.linhas.map((l) => l.y1 - l.y0)));
  const folga = h * 0.35, passo = h * 2.4;
  const larg = (l) => l.x1 - l.x0 + folga * 2;
  const [c, g] = folha(Math.max(...jogos.map((j) => j.linhas.reduce((s, l) => s + larg(l), 0))) + h * 2, passo * jogos.length + h);
  g.filter = "none";
  jogos.forEach((j, i) => {
    let x = h;
    for (const l of j.linhas) {
      const alto = l.y1 - l.y0 + folga * 2;
      g.drawImage(tela, l.x0 - folga, l.y0 - folga, larg(l), alto, x, h * 0.7 + passo * i, larg(l), alto);
      x += larg(l);
    }
  });
  const lidas = await palavras(leitor, c, "6", "0123456789-");
  jogos.forEach((j, i) => {
    const digitos = lidas.filter((w) => Math.floor(((w.y0 + w.y1) / 2 - h * 0.7 + passo * 0.3) / passo) === i)
      .sort((a, b) => a.x0 - b.x0).map((w) => w.texto.replace(/\D/g, "")).join("");
    j.segunda = digitos;
    if (digitos !== j.linhas.flatMap((l) => l.dezenas).map((d) => String(d).padStart(2, "0")).join("")) j.duvida = true;
  });
}

// Lê as imagens uma a uma. "aoAvancar" recebe (atual, total, jogos lidos) e pode devolver false para parar.
export async function lerImagens(arquivos, aoAvancar = () => {}) {
  const leitor = await abrirLeitor();
  const lidos = [], falhas = [];
  let cortados = 0;
  try {
    for (const [i, arquivo] of arquivos.entries()) {
      if (aoAvancar(i + 1, arquivos.length, lidos.length) === false) break;
      try {
        const foto = await createImageBitmap(arquivo);
        const escala = Math.min(2, 3200 / Math.max(foto.width, foto.height));
        const [tela, g] = folha(foto.width * escala, foto.height * escala);
        g.drawImage(foto, 0, 0, tela.width, tela.height);
        foto.close();
        let r = juntarJogos(await palavras(leitor, tela, "11"));
        if (!r.jogos.length) r = juntarJogos(await palavras(leitor, tela, "6"));
        if (!r.jogos.length) { falhas.push(arquivo.name); continue; }
        await conferir(leitor, tela, r.jogos);
        lidos.push(...r.jogos);
        cortados += r.cortados;
      } catch { falhas.push(arquivo.name); }
    }
  } finally { await leitor.terminate(); }
  return { lidos, cortados, falhas };
}
