// Leitura ?o=conversa_cliente na porta externa (só as chaves do CFO e do CTO). SÓ LÊ: não grava, não envia, não apaga
// e não registra o texto das mensagens em log. Uso: conferir recebimentos pelas conversas, cruzando com o extrato.
// Busca por jid ou por pedido (DIG-0000 do Digital, número do orçamento ORC-/PRP- ou número do lote). Devolve as
// mensagens com data e hora, direção, autor (cliente, agente, Felipe ou automática do WhatsApp) e os anexos
// (comprovantes: imagem e documento) com o id da mensagem. O arquivo em si não sai pela porta.
import { lerCampos } from "./configAtomica"
import { supabase } from "./supabase"
import { lerRegistros } from "./registroAgente"
import { destinoDoCliente } from "./enviarCliente"
import { ehMensagemAutomaticaDoWhatsapp } from "./agenteLeads"

// Liberado pelo Felipe em 30/11 para o Otávio (CFO) e o Henrique (Assessor Financeiro), além do CTO. O Henrique ainda não
// tem chave na porta: quando a chave dele existir (id novo em DIRETORES), é só pôr o id aqui.
export const PODEM_LER_CONVERSA_CLIENTE: string[] = ["cfo", "cto"]
export const LIMITE_PADRAO = 200
export const LIMITE_MAXIMO = 1000

export const AJUDA_CONVERSA_CLIENTE = "SÓ AS CHAVES DO CFO E DO CTO (as outras recebem 403): texto da conversa de WhatsApp de um cliente, para conferir recebimentos. jid= (ex.: 5511900000000@s.whatsapp.net ou só os números) OU pedido= (DIG-0000 do Digital, ORC-0000-000 / PRP-0000-000 do orçamento, ou o número do lote, ex.: ABC-001). Opcionais: de= e ate= (AAAA-MM-DD, horário de Brasília) e limite= (padrão 200, máximo 1000; vêm as mais recentes do período, em ordem de data). Resposta { jids, pedido?, periodo: { de, ate }, total, truncado, mensagens: [{ id, jid, em (ISO), emBrasilia, direcao: 'recebida'|'enviada', autor: 'cliente'|'agente'|'felipe'|'automatica', tipo, texto, anexo?: { id, tipo, nome } }], anexos: [{ id, em, emBrasilia, direcao, autor, tipo, nome }] }. anexo.id é o id da mensagem; o arquivo não sai pela porta (abra na conversa, na tela). Grupo não vale (400). Só leitura: não grava, não envia e não registra o texto"

const TIPOS_ANEXO = new Set(["image", "document", "video", "audio"])
const TIPOS_COMPROVANTE = new Set(["image", "document"])
const IGNORAR = new Set(["protocolMessage", "associatedChildMessage"])

export type MsgBruta = { id: string; jid: string; from_me: boolean; corpo: string | null; tipo: string | null; ts: string }
export type Autor = "cliente" | "agente" | "felipe" | "automatica"

const brasilia = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })

export function autorDe(m: Pick<MsgBruta, "id" | "from_me" | "corpo" | "tipo">, idsDoAgente: Set<string>): Autor {
  if (!m.from_me) return "cliente"
  if (ehMensagemAutomaticaDoWhatsapp(m.corpo, m.tipo)) return "automatica"
  return idsDoAgente.has(m.id) ? "agente" : "felipe"
}

// Parâmetros da leitura (null = erro de uso, com o motivo)
export function lerParametros(q: URLSearchParams): { ok: true; jid: string | null; pedido: string | null; de: string | null; ate: string | null; limite: number } | { ok: false; erro: string } {
  const jidBruto = (q.get("jid") ?? "").trim(), pedido = (q.get("pedido") ?? "").trim().toUpperCase()
  if (!jidBruto && !pedido) return { ok: false, erro: "jid= ou pedido=: obrigatório." }
  if (jidBruto && pedido) return { ok: false, erro: "Use jid= ou pedido=, não os dois." }
  let jid: string | null = null
  if (jidBruto) {
    if (/^\d{8,15}$/.test(jidBruto)) jid = `${jidBruto}@s.whatsapp.net`
    else if (/^\d{8,20}@(s\.whatsapp\.net|lid)$/.test(jidBruto)) jid = jidBruto
    else return { ok: false, erro: "jid inválido (só conversa individual: números@s.whatsapp.net ou números@lid; grupo não vale)." }
  }
  if (pedido && !/^[A-Z]{2,4}-\d{1,5}(-\d{1,5})?$/.test(pedido)) return { ok: false, erro: "pedido inválido (ex.: DIG-0000, ORC-0000-000, ABC-001)." }
  const data = (s: string | null) => (s ?? "").trim() || null
  const de = data(q.get("de")), ate = data(q.get("ate"))
  for (const d of [de, ate]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, erro: "de= e ate= no formato AAAA-MM-DD." }
  if (de && ate && de > ate) return { ok: false, erro: "de= depois de ate=." }
  const l = q.get("limite")
  const n = l == null || l === "" ? LIMITE_PADRAO : Number(l)
  if (!Number.isInteger(n) || n < 1) return { ok: false, erro: `limite: inteiro de 1 a ${LIMITE_MAXIMO}.` }
  return { ok: true, jid, pedido: pedido || null, de, ate, limite: Math.min(n, LIMITE_MAXIMO) }
}

// Monta a resposta a partir das mensagens (mais recentes primeiro, como vêm do banco, com uma a mais para saber se cortou)
export function montarConversa(brutas: MsgBruta[], idsDoAgente: Set<string>, limite: number) {
  const uteis = brutas.filter(m => !IGNORAR.has(m.tipo ?? ""))
  const truncado = uteis.length > limite
  const mensagens = uteis.slice(0, limite).sort((a, b) => a.ts.localeCompare(b.ts)).map(m => {
    const tipo = m.tipo ?? "text"
    const base = { id: m.id, jid: m.jid, em: new Date(m.ts).toISOString(), emBrasilia: brasilia(m.ts), direcao: m.from_me ? "enviada" as const : "recebida" as const, autor: autorDe(m, idsDoAgente), tipo, texto: m.corpo ?? null }
    return TIPOS_ANEXO.has(tipo) ? { ...base, anexo: { id: m.id, tipo, nome: tipo === "document" ? (m.corpo ?? null) : null } } : base
  })
  const anexos = mensagens.filter(m => TIPOS_COMPROVANTE.has(m.tipo)).map(m => ({ id: m.id, em: m.em, emBrasilia: m.emBrasilia, direcao: m.direcao, autor: m.autor, tipo: m.tipo, nome: "anexo" in m ? m.anexo.nome : null }))
  return { total: mensagens.length, truncado, mensagens, anexos }
}

// Variações do número brasileiro (com e sem o 9 depois do DDD), para achar a conversa pelo telefone do cadastro
export function variantesTelefone(tel: string): string[] {
  const d = tel.replace(/\D/g, "")
  const n = d.length <= 11 ? `55${d}` : d
  const out = new Set([n])
  if (/^55\d{2}9\d{8}$/.test(n)) out.add(n.slice(0, 4) + n.slice(5))
  if (/^55\d{2}\d{8}$/.test(n)) out.add(n.slice(0, 4) + "9" + n.slice(4))
  return [...out]
}

async function jidsDoPedido(pedido: string): Promise<{ jids: string[] } | { status: number; erro: string }> {
  if (/^DIG-\d+$/.test(pedido)) {
    const { pedidosDigitais } = await lerCampos<{ pedidosDigitais?: { id: string; jid?: string }[] }>(["pedidosDigitais"])
    const p = (pedidosDigitais ?? []).find(x => x.id.toUpperCase() === pedido)
    if (!p) return { status: 404, erro: `Pedido ${pedido} não encontrado.` }
    return p.jid ? { jids: [p.jid] } : { status: 404, erro: `Pedido ${pedido} sem conversa ligada.` }
  }
  const [porNumero, porLote] = await Promise.all([
    supabase.from("KanbanCard").select("id, nomeCliente").eq("numero", pedido),
    supabase.from("KanbanCard").select("id, nomeCliente").eq("loteNumero", pedido),
  ])
  const cards = [...(porNumero.data ?? []), ...(porLote.data ?? [])] as { id: string; nomeCliente: string | null }[]
  if (!cards.length) return { status: 404, erro: `Pedido ou lote ${pedido} não encontrado.` }
  const { data: ligadas } = await supabase.from("whatsapp_conversas").select("jid").in("kanban_card_id", cards.map(c => c.id))
  const jids = new Set(((ligadas ?? []) as { jid: string }[]).map(c => c.jid))
  if (!jids.size) {
    for (const nome of new Set(cards.map(c => c.nomeCliente).filter(Boolean) as string[])) {
      const d = await destinoDoCliente(nome).catch(() => null)
      if (d?.jid) { jids.add(d.jid); continue }
      if (d?.destino) {
        const vs = variantesTelefone(d.destino)
        const { data } = await supabase.from("whatsapp_conversas").select("jid").in("jid", vs.map(v => `${v}@s.whatsapp.net`))
        for (const c of (data ?? []) as { jid: string }[]) jids.add(c.jid)
      }
    }
  }
  return jids.size ? { jids: [...jids].filter(j => !/@g\.us$/.test(j)) } : { status: 404, erro: `Pedido ou lote ${pedido} sem conversa de WhatsApp ligada.` }
}

export async function lerConversaCliente(diretor: string, q: URLSearchParams): Promise<{ status: number; corpo: Record<string, unknown> }> {
  if (!PODEM_LER_CONVERSA_CLIENTE.includes(diretor)) return { status: 403, corpo: { erro: "?o=conversa_cliente é só para as chaves do CFO e do CTO." } }
  const p = lerParametros(q)
  if (!p.ok) return { status: 400, corpo: { erro: p.erro } }
  const alvo = p.jid ? { jids: [p.jid] } : await jidsDoPedido(p.pedido!)
  if ("erro" in alvo) return { status: alvo.status, corpo: { erro: alvo.erro } }
  let consulta = supabase.from("whatsapp_mensagens").select("id, jid, from_me, corpo, tipo, ts").in("jid", alvo.jids)
    .not("tipo", "in", `(${[...IGNORAR].join(",")})`)
  if (p.de) consulta = consulta.gte("ts", `${p.de}T00:00:00-03:00`)
  if (p.ate) consulta = consulta.lte("ts", `${p.ate}T23:59:59.999-03:00`)
  const { data, error } = await consulta.order("ts", { ascending: false }).limit(p.limite + 1)
  if (error) return { status: 502, corpo: { erro: "Não consegui ler as mensagens." } }
  const [{ agenteIds }, ...regs] = await Promise.all([
    lerCampos<{ agenteIds?: string[] }>(["agenteIds"]),
    ...alvo.jids.map(jid => lerRegistros(1000, { jid }).catch(() => null)),
  ])
  const idsDoAgente = new Set([...(agenteIds ?? []), ...regs.flatMap(r => (r ?? []).flatMap(x => x.ids ?? []))])
  return { status: 200, corpo: { jids: alvo.jids, ...(p.pedido ? { pedido: p.pedido } : {}), periodo: { de: p.de, ate: p.ate }, ...montarConversa((data ?? []) as MsgBruta[], idsDoAgente, p.limite) } }
}
