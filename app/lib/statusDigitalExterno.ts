// Porta externa, ação status_digital (só CTO e COO): marca pedido Digital como enviado ou entregue, com a data real.
// Não mexe em valores, restante, pagamento nem manda nada ao cliente. Só acrescenta auditoria em edicoesAcomp.
import { DIRETORES } from "./diretoria"
import { dataValida } from "./digitalPrazo"
import { agoraBrasilia, registrarEdicao } from "./gravarDigitalExterno"

export const PODEM_STATUS_DIGITAL = ["cto", "coo"]
const ORIGENS_ENVIADO = ["sinal_pago", "arte", "producao"]

export type ResultadoStatusDigital =
  | { ok: true; id: string; status_: string; enviadoEm: string | null; entregueEm: string | null; aviso?: string; repetido?: boolean }
  | { ok: false; status: 400 | 403 | 404 | 409 | 500; erro: string }

export async function statusDigitalExterno(diretor: string, b: Record<string, unknown>): Promise<ResultadoStatusDigital> {
  if (!PODEM_STATUS_DIGITAL.includes(diretor)) return { ok: false, status: 403, erro: "status_digital: só o CTO e o COO podem. Nada foi alterado." }
  const id = typeof b.id === "string" ? b.id.trim().toUpperCase() : ""
  if (!/^DIG-\d+$/.test(id)) return { ok: false, status: 400, erro: "id: pedido Digital no formato DIG-0000." }
  if (b.status !== "enviado" && b.status !== "entregue") return { ok: false, status: 400, erro: "status: enviado | entregue." }
  const alvo = b.status
  const motivo = typeof b.motivo === "string" ? b.motivo.trim() : ""
  if (!motivo) return { ok: false, status: 400, erro: "motivo: obrigatório." }
  if (motivo.length > 300) return { ok: false, status: 400, erro: "motivo: no máximo 300 caracteres." }
  const em = b.em
  if (typeof em !== "string" || !dataValida(em)) return { ok: false, status: 400, erro: "em: data real AAAA-MM-DD." }
  if (em > agoraBrasilia().slice(0, 10)) return { ok: false, status: 400, erro: "em: não pode ser no futuro." }
  const { lerPedido, gravarPedido } = await import("./digitalServidor")
  const { pedido } = await lerPedido(id)
  if (!pedido) return { ok: false, status: 404, erro: `Pedido ${id} não encontrado.` }
  const criado = typeof pedido.em === "string" ? pedido.em : ""
  if (criado) {
    const diaCriado = new Date(Date.parse(criado) - 3 * 3_600_000).toISOString().slice(0, 10)
    if (!isNaN(Date.parse(criado)) && em < diaCriado) return { ok: false, status: 400, erro: "em: não pode ser anterior à criação do pedido." }
  }
  const campo = alvo === "enviado" ? "enviadoEm" : "entregueEm"
  const atual = (pedido as Record<string, unknown>)[campo]
  const diaAtual = typeof atual === "string" ? atual.slice(0, 10) : null
  const resp = (p: { enviadoEm?: string; entregueEm?: string; status: string; restante?: number | null }, repetido?: boolean): ResultadoStatusDigital => ({
    ok: true, id, status_: alvo, enviadoEm: p.enviadoEm ?? null, entregueEm: p.entregueEm ?? null,
    ...(alvo === "enviado" && !p.restante ? { aviso: "restante vazio: nada foi recalculado; só o envio foi registrado." } : {}), ...(repetido ? { repetido: true } : {}) })
  if (diaAtual && (alvo === "entregue" || pedido.status === "enviado")) {
    if (diaAtual === em) return resp(pedido as never, true)
    return { ok: false, status: 409, erro: `${id} já tem ${campo} em ${diaAtual}. Nada foi alterado.` }
  }
  if (alvo === "enviado" && !ORIGENS_ENVIADO.includes(pedido.status)) return { ok: false, status: 400, erro: `enviado: o pedido está em "${pedido.status}"; só sinal_pago, arte ou producao.` }
  if (alvo === "entregue" && pedido.status !== "enviado") return { ok: false, status: 400, erro: `entregue: o pedido precisa estar enviado (está em "${pedido.status}").` }
  if (alvo === "entregue" && pedido.enviadoEm && em < pedido.enviadoEm.slice(0, 10)) return { ok: false, status: 400, erro: "em: não pode ser anterior ao envio." }
  const por = DIRETORES.find(d => d.id === diretor)?.nome ?? diretor
  const meioDia = `${em}T15:00:00.000Z`   // 12:00 em Brasília (UTC-3)
  const novo = await gravarPedido(id, p => {
    const depois = alvo === "enviado" ? { status: "enviado" as const, statusEm: meioDia, enviadoEm: meioDia } : { entregueEm: meioDia }
    return { ...p, ...depois, ...registrarEdicao(p, { por, em: agoraBrasilia(), motivo,
      statusAntes: p.status, statusDepois: alvo,
      ...(alvo === "enviado" ? { enviadoEmAntes: p.enviadoEm ?? null } : { entregueEmAntes: p.entregueEm ?? null }) }) }
  })
  if (!novo) return { ok: false, status: 500, erro: `Erro ao gravar ${id}.` }
  return resp(novo as never)
}
