// Versão de teste: imita o banco de dados dentro do próprio aparelho, com dados inventados.
// Só é usada enquanto o config.js está vazio. Não serve para o bolão de verdade.
export const SENHA_DE_TESTE = "teste123";

const EXEMPLOS = [[4, 11, 23, 35, 47, 58], [2, 9, 17, 28, 40, 53], [7, 14, 21, 33, 46, 60], [1, 12, 25, 36, 44, 57],
  [5, 16, 27, 38, 49, 55], [3, 10, 22, 34, 41, 59], [8, 19, 26, 37, 45, 52], [6, 13, 24, 31, 48, 56],
  [15, 18, 29, 39, 43, 54], [20, 30, 32, 42, 50, 51]];
const inicio = () => ({
  proximo: 100, resultado: null, sessoes: {}, fotos: [],
  jogos: EXEMPLOS.map((dezenas, i) => ({ id: i + 1, dezenas })),
  pessoas: [["Ana (exemplo)", "ana", "membro", "aprovado"], ["Carlos (exemplo)", "carlos", "membro", "pendente"]]
    .map(([nome, usuario, papel, situacao], i) => ({ id: i + 1, nome, usuario, papel, situacao, senha: SENHA_DE_TESTE })),
});
const arrumar = (u) => String(u).normalize("NFD").replace(/[\u0300-\u036f\s]/g, "").toLowerCase();
const erro = (texto) => ({ erro: texto });

export function criarDemo({ ler, gravar }) {
  let b;
  try { b = JSON.parse(ler()) || inicio(); } catch { b = inicio(); }
  const quem = (token) => b.pessoas.find((p) => p.id === b.sessoes[token]);
  const abrir = (p) => { const token = `t${b.proximo++}`; b.sessoes[token] = p.id; return { token }; };
  const temAdm = () => b.pessoas.some((p) => p.papel === "adm");
  const repetido = (ds, menos) => b.jogos.some((j) => j.id !== menos && String(j.dezenas) === String(ds));

  const livres = {
    estado: () => ({ tem_adm: temAdm() }),
    cadastrar({ nome, usuario, senha }) {
      const u = arrumar(usuario);
      if (!/^[a-z0-9._-]{3,30}$/.test(u)) return erro("O usuário precisa ter de 3 a 30 letras ou números, sem símbolos.");
      if (b.pessoas.some((p) => p.usuario === u)) return erro("Esse usuário já existe. Escolha outro.");
      const p = { id: b.proximo++, nome: nome.trim(), usuario: u, senha,
        ...(temAdm() ? { papel: "membro", situacao: "pendente" } : { papel: "adm", situacao: "aprovado" }) };
      b.pessoas.push(p);
      return abrir(p);
    },
    entrar({ usuario, senha }) {
      const p = b.pessoas.find((x) => x.usuario === arrumar(usuario) && x.senha === senha);
      return p ? abrir(p) : erro("Usuário ou senha errados.");
    },
    sair({ token }) { delete b.sessoes[token]; return {}; },
    ver({ token }) {
      const p = quem(token);
      if (!p) return { sair: true };
      const { nome, usuario, papel, situacao } = p, r = { eu: { nome, usuario, papel, situacao } };
      if (situacao !== "aprovado") return r;
      Object.assign(r, { jogos: b.jogos, resultado: b.resultado, fotos: b.fotos.map((f) => f.id) });
      if (papel === "adm") r.pendentes = b.pessoas.filter((x) => x.situacao === "pendente").length;
      return r;
    },
    foto({ token, id }) {
      if (quem(token)?.situacao !== "aprovado") return erro("Foto não disponível.");
      return { dados: b.fotos.find((f) => f.id === id)?.dados ?? null };
    },
  };
  const soAdm = {
    membros: () => ({ membros: b.pessoas.map(({ senha, ...p }) => p).sort((x, y) => x.nome.localeCompare(y.nome)) }),
    membro({ token, id, acao, senha }) {
      const p = b.pessoas.find((x) => x.id === id);
      if (!p) return erro("Essa pessoa não está mais na lista.");
      if (acao === "aprovar") p.situacao = "aprovado";
      if (acao === "recusar") p.situacao = "recusado";
      if (acao === "remover") b.pessoas = b.pessoas.filter((x) => x !== p);
      if (acao === "senha") {
        p.senha = senha;
        for (const t in b.sessoes) if (b.sessoes[t] === id && t !== token) delete b.sessoes[t];
      }
      return {};
    },
    lancar({ jogos }) {
      const novos = [];
      for (const [i, ds] of jogos.entries()) {
        if (repetido(ds) || novos.some((n) => String(n) === String(ds))) return erro(`Jogo ${i + 1}: já está na lista. Nada foi salvo.`);
        novos.push(ds);
      }
      for (const dezenas of novos) b.jogos.push({ id: b.proximo++, dezenas });
      return { salvos: novos.length };
    },
    corrigir({ id, dezenas }) {
      if (repetido(dezenas, id)) return erro("Esse jogo já está na lista.");
      const j = b.jogos.find((x) => x.id === id);
      if (j) j.dezenas = dezenas;
      return {};
    },
    apagar_jogo({ id }) { b.jogos = b.jogos.filter((j) => j.id !== id); return {}; },
    resultado({ dezenas }) { b.resultado = dezenas; return {}; },
    foto_salvar({ dados }) { b.fotos.push({ id: b.proximo++, dados }); return {}; },
    foto_apagar({ id }) { b.fotos = b.fotos.filter((f) => f.id !== id); return {}; },
  };

  return (funcao, dados = {}) => {
    const antes = JSON.stringify(b);
    let r;
    if (livres[funcao]) r = livres[funcao](dados);
    else if (quem(dados.token)?.papel === "adm") r = soAdm[funcao](dados);
    else r = { ...erro("Só o adm pode fazer isso. Entre de novo."), sair: true };
    try { gravar(JSON.stringify(b)); } catch { b = JSON.parse(antes); return erro("Não coube na memória do aparelho. Na versão final cabe."); }
    return structuredClone(r);
  };
}
