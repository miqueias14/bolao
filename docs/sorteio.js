// Conta os dias até o sorteio pelo calendário do Brasil, não pelo relógio do aparelho.
const SORTEIO = Date.UTC(2026, 11, 31);
export function quandoSera(agora = new Date()) {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
  const dias = Math.round((SORTEIO - Date.parse(`${hoje}T00:00:00Z`)) / 864e5);
  if (dias < 0) return "Já aconteceu";
  return ["É hoje", "É amanhã"][dias] ?? `Faltam ${dias} dias`;
}
