// Transforma o que foi digitado em dezenas. O banco confere tudo de novo.
const ordenar = (ns) => ns.sort((a, b) => a - b);

export function lerDezenas(texto, min = 6, max = 20) {
  const ns = (String(texto).match(/\d+/g) || []).map(Number);
  const fora = ns.find((n) => n < 1 || n > 60);
  if (fora !== undefined) return { erro: `o número ${fora} não vale, use números entre 1 e 60` };
  const repetido = ns.find((n, i) => ns.indexOf(n) !== i);
  if (repetido !== undefined) return { erro: `o número ${repetido} está repetido` };
  if (ns.length < min || ns.length > max)
    return { erro: `tem ${ns.length} números, precisa ter ${min === max ? min : `de ${min} a ${max}`}` };
  return { dezenas: ordenar(ns) };
}

export function lerJogos(texto) {
  const jogos = [], erros = [];
  String(texto).split("\n").forEach((linha, i) => {
    // Tira a numeração do começo: "Jogo 1:", "2)".
    const limpa = linha.replace(/^\s*jogo\s*\d+\s*[:).-]?/i, "").replace(/^\s*\d+\s*[):]/, "").trim();
    if (!limpa) return;
    const r = lerDezenas(limpa);
    if (r.erro) erros.push(`Linha ${i + 1}: ${r.erro}.`);
    else jogos.push(r.dezenas);
  });
  return { jogos, erros };
}
