// Clique no anúncio (Click-to-WhatsApp): do payload da primeira mensagem guardamos SÓ o identificador do clique
// (ctwaClid, ou o sourceId do anúncio na falta dele). Nada mais do payload é lido nem gravado.
// Medição interna: este código não envia nada à Meta.

const MAX = 500

// Procura o externalAdReply em qualquer tipo de mensagem (o WhatsApp o põe no contextInfo de cada tipo)
function acharAnuncio(no: unknown, nivel = 0): Record<string, unknown> | null {
  if (!no || typeof no !== "object" || nivel > 6) return null
  const o = no as Record<string, unknown>
  const direto = o.externalAdReply
  if (direto && typeof direto === "object") return direto as Record<string, unknown>
  for (const v of Object.values(o)) {
    const r = acharAnuncio(v, nivel + 1)
    if (r) return r
  }
  return null
}

export function ctwaClidDoPayload(data: unknown): string | null {
  const anuncio = acharAnuncio((data as { message?: unknown } | null)?.message)
  if (!anuncio) return null
  for (const k of ["ctwaClid", "ctwa_clid", "sourceId"]) {
    const v = anuncio[k]
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, MAX)
  }
  return null
}
