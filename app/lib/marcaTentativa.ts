// Marca de "já tentei esta mensagem" (vigiaTentouV3) com validade. Formato novo: { id, em }. Formato antigo: só o id
// (texto), sem data. A marca antiga conta como vencida: a mensagem ganha UMA nova tentativa, marcada no formato novo.
// Nada é apagado do banco: só a leitura muda.

export type MarcaTentativa = string | { id: string; em: string }

// 14/12: de 11/12 a 14/12 de manhã a Anthropic ficou sem crédito e mensagens ficaram marcadas sem terem sido avaliadas
export const VALIDADE_MARCA_MS = 6 * 3600_000

export const idDaMarca = (m: MarcaTentativa) => (typeof m === "string" ? m : m.id)

export function marcaVale(m: MarcaTentativa, agora: number): boolean {
  if (typeof m === "string" || !m || typeof m.em !== "string") return false   // formato antigo (sem data): vencida
  const t = new Date(m.em).getTime()
  return Number.isFinite(t) && agora - t < VALIDADE_MARCA_MS
}

// Ids que NÃO devem ser tentados de novo agora
export const idsJaTentados = (marcas: MarcaTentativa[] | undefined, agora: number) =>
  new Set((marcas ?? []).filter(m => marcaVale(m, agora)).map(idDaMarca))

// Marcas novas na frente; a marca velha do mesmo id sai (a nova a substitui)
export function comNovasMarcas(marcas: MarcaTentativa[] | undefined, ids: string[], agora: number, limite = 5000): MarcaTentativa[] {
  const em = new Date(agora).toISOString()
  const novas = ids.map(id => ({ id, em }))
  const dentro = new Set(ids)
  return [...novas, ...(marcas ?? []).filter(m => !dentro.has(idDaMarca(m)))].slice(0, limite)
}
