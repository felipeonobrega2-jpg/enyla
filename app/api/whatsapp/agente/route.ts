import { lerConfigLinha } from "../../../lib/configAtomica"
import { lerRegistros } from "@/app/lib/registroAgente"
import { NextRequest, NextResponse } from "next/server"
import { supabase } from "@/app/lib/supabase"
import { atender, lerConfigAtendente } from "@/app/lib/atendenteServidor"
import { enviarEtiquetasAoWhatsapp } from "@/app/lib/agenteAuto"
import { aprenderComConversas, Conhecimento } from "@/app/lib/agenteAprende"
import { AgenteAuto, RegistroAgente, travaDoEnvio, valoresEmReais, PerfilLead, filtroEfetivo, TEMAS, HorarioAgente } from "@/app/lib/agenteLeads"
import { gravarCampos, mudarConfig } from "@/app/lib/configAtomica"

export const maxDuration = 60

// Agente de leads (Configurações): estado do modo automático, o que ele fez e simulação sem enviar.
//   GET                      → { auto, log }
//   POST { ligado, ... }     → liga/desliga o modo automático (grava na hora, sem o Salvar da página)
//   POST { etiquetasWhatsapp: página } → copia as etiquetas do agente para o WhatsApp Business
//   POST { simular: true }   → roda o agente nos leads mais recentes e mostra o que ele mandaria (não envia nada)
// (Rota protegida pelo login.)

type Cfg = { agenteAuto?: AgenteAuto; followupAuto?: { ligado: boolean }; agenteLog?: RegistroAgente[]; filtroLeads?: string; conhecimentoAgente?: Conhecimento[]; agenteAprendeuEm?: string }

export type Taxa = { passo: string; enviados: number; responderam: number }

// Quantos responderam depois de cada tipo de mensagem automática (1ª resposta, F1, F2, F3): base para testar versões e vídeos
async function taxas(log: RegistroAgente[]): Promise<Taxa[]> {
  const enviados = log.filter(l => l.enviou)
  if (!enviados.length) return []
  const { data } = await supabase.from("whatsapp_conversas").select("jid, ultima_recebida_at").in("jid", [...new Set(enviados.map(l => l.jid))])
  const recebida = new Map((data ?? []).map(c => [c.jid, c.ultima_recebida_at as string | null]))
  return ["Resposta", "F1", "F2", "F3", "Reativação"].map(passo => {
    const doPasso = enviados.filter(l => (l.passo ?? "Resposta") === passo)
    return { passo, enviados: doPasso.length, responderam: doPasso.filter(l => (recebida.get(l.jid) ?? "") > l.em).length }
  }).filter(t => t.enviados)
}

export async function GET() {
  const cfg = await lerConfigAtendente() as Cfg
  const doRegistro = await lerRegistros()
  if (doRegistro) cfg.agenteLog = doRegistro
  const log = cfg.agenteLog ?? []
  return NextResponse.json({ auto: cfg.agenteAuto ?? { ligado: false }, followup: cfg.followupAuto?.ligado !== false, log: log.slice(0, 80), taxas: await taxas(log), conhecimento: cfg.conhecimentoAgente ?? [], aprendeuEm: cfg.agenteAprendeuEm ?? null,
    estilo: (() => { const e = (cfg as { estiloFelipe?: import("@/app/lib/estilo").EstiloFelipe }).estiloFelipe; return e ? { n: e.n, em: e.em, mediaChars: e.mediaChars, pctEmoji: e.pctEmoji, emojis: e.emojis, aberturas: e.aberturas, vocativos: e.vocativos ?? [] } : null })() })
}

export type Simulacao = { jid: string; nome: string | null; ultima: string; perfil: PerfilLead; quantidade: number | null; motivo: string; resposta: string; enviaria: boolean; trava: string | null }

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as Partial<AgenteAuto> & { followupLigado?: boolean; simular?: boolean; etiquetasWhatsapp?: number; aprender?: number; tirarConhecimento?: string; ensinar?: { texto?: string; tema?: string } }
  // Aprender agora com as suas conversas dos últimos N dias (padrão 1)
  if (typeof b.aprender === "number") {
    const r = await aprenderComConversas(new Date(Date.now() - Math.min(7, Math.max(1, b.aprender)) * 86_400_000).toISOString())
    const cfg = await lerConfigAtendente() as Cfg
  const doRegistro = await lerRegistros()
  if (doRegistro) cfg.agenteLog = doRegistro
    return NextResponse.json({ ...r, conhecimento: cfg.conhecimentoAgente ?? [] })
  }
  // Ensinar direto: uma regra sua entra na base que a IA lê em toda resposta
  if (b.ensinar?.texto?.trim()) {
    const texto = b.ensinar.texto.trim().slice(0, 400)
    const tema = TEMAS.includes(b.ensinar.tema as typeof TEMAS[number]) ? b.ensinar.tema! : "outro"
    let conhecimento: Conhecimento[] = []
    await mudarConfig(d => { conhecimento = [...((d as Cfg).conhecimentoAgente ?? []), { id: `felipe-${Date.now().toString(36)}`, tema, texto, em: new Date().toISOString() }]; return { conhecimentoAgente: conhecimento } })
    return NextResponse.json({ conhecimento })
  }
  if (b.tirarConhecimento) {
    const { data } = await lerConfigLinha()
    const d = (data?.data ?? {}) as Record<string, unknown> & Cfg
    const conhecimento = (d.conhecimentoAgente ?? []).filter(i => i.id !== b.tirarConhecimento)
    await gravarCampos({ conhecimentoAgente: conhecimento })
    return NextResponse.json({ conhecimento })
  }
  // Etiquetas do sistema → WhatsApp Business, uma página por chamada (a tela repete até acabar)
  if (typeof b.etiquetasWhatsapp === "number") return NextResponse.json(await enviarEtiquetasAoWhatsapp(b.etiquetasWhatsapp))
  if (typeof b.followupLigado === "boolean") {
    await gravarCampos({ followupAuto: { ligado: b.followupLigado } })
    return NextResponse.json({ followup: b.followupLigado })
  }
  if (!b.simular) {
    const { data } = await lerConfigLinha()
    const d = (data?.data ?? {}) as Record<string, unknown> & Cfg
    const auto: AgenteAuto = { ...(d.agenteAuto ?? { ligado: false }), ...(typeof b.ligado === "boolean" ? { ligado: b.ligado } : {}), ...(b.esperaSeg ? { esperaSeg: b.esperaSeg } : {}), ...(b.maxPorDia ? { maxPorDia: b.maxPorDia } : {}), ...(typeof b.vitrine === "string" ? { vitrine: b.vitrine.trim().slice(0, 400) } : {}), ...(typeof b.pequenoParceiro === "boolean" ? { pequenoParceiro: b.pequenoParceiro } : {}), ...(typeof b.avisoNumero === "string" ? { avisoNumero: b.avisoNumero.replace(/\D/g, "").slice(0, 15) } : {}), ...(b.horario ? { horario: limparHorario(b.horario) } : {}) }
    await gravarCampos({ agenteAuto: auto })
    return NextResponse.json({ auto })
  }

  // Leads recentes cuja última mensagem é deles (esperando resposta)
  const cfg = await lerConfigAtendente()
  const { data: convs } = await supabase.from("whatsapp_conversas").select("jid, nome, ultima_msg, ultima_recebida_at, ultima_enviada_at")
    .not("ultima_recebida_at", "is", null).order("ultima_recebida_at", { ascending: false }).limit(40)
  const esperando = (convs ?? []).filter(c => !c.jid.endsWith("@g.us") && (!c.ultima_enviada_at || c.ultima_recebida_at > c.ultima_enviada_at)).slice(0, 6)
  const precos = valoresEmReais(filtroEfetivo(cfg.filtroLeads))
  const out = await Promise.all(esperando.map(async (c): Promise<Simulacao | null> => {
    const a = await atender(c.jid, { cfg, automatico: true }).catch(() => null)
    if (!a?.ok) return null
    const { r, conversa } = a
    const nova = !!conversa.primeiraEm && Date.now() - new Date(conversa.primeiraEm).getTime() < 4 * 86_400_000
    const trava = travaDoEnvio({
      ligado: true, resposta: r.resposta, alerta: r.alerta, podeSozinho: r.pode_enviar_sozinho, lead: r.lead,
      conversaNova: nova, clienteCadastrado: conversa.clienteCadastrado, manualRecente: false,
      enviadasHoje: 0, maxPorDia: 6, jaEncerrouPequeno: false, precosDoFiltro: precos,
    })
    return { jid: c.jid, nome: c.nome, ultima: c.ultima_msg ?? "", perfil: r.lead.perfil, quantidade: r.lead.quantidade_total, motivo: r.lead.motivo, resposta: r.resposta, enviaria: !trava, trava }
  }))
  return NextResponse.json({ simulacao: out.filter(Boolean) })
}

// Horário do agente vindo da tela: dias 0–6 sem repetir, horas "HH:MM" (fim pode ser 24:00)
function limparHorario(h: Partial<HorarioAgente>): HorarioAgente {
  const hora = (x: unknown, padrao: string) => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(x) ? x : padrao
  const dias = [...new Set((Array.isArray(h.dias) ? h.dias : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
  return { dias, inicio: hora(h.inicio, "00:00"), fim: hora(h.fim, "24:00") }
}
