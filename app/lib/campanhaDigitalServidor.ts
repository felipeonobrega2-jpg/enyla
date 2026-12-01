// Campanha digital (servidor): monta a fila, manda um de cada vez (pegando carona no webhook, como as outras rodadas)
// e conta o resultado. Estado em AppConfig.campanhaDigital (campo do servidor).
import { lerConfigLinha } from "./configAtomica"
import { supabase } from "./supabase"
import { lerRegistros } from "./registroAgente"
import { mudarConfig } from "./configAtomica"
import { enviar, aplicar, registrar, lerConversa, seuNumero, Conversa } from "./agenteAuto"
import { dentroDoHorario, ETIQUETAS_AGENTE, ehMensagemAutomaticaDoWhatsapp } from "./agenteLeads"
import { conversaComEstrela } from "./atendenteServidor"
import { cotarDigital, montarPedido, PedidoDigital } from "./digital"
import { linkPedido } from "./digitalLink"
import type { RegraDigital } from "./precoDigital"
import type { DadosPedido } from "./atendente"
import {
  EstadoCampanha, ConvCampanha, Candidato, candidato, ordenar, podeEnviar, proximoIntervalo, enviadosHoje, POR_DIA_PADRAO,
  travaCampanha, falaDeDigital, modoCampanha, textoDoEnvio, jidsForaDaFila, foraDaCampanhaV2, grupoDeJids, mascararJid,
  medicaoV2, REGRA_LEAD_NOVO, CORTE_V2_PADRAO, HORA_INICIO, HORA_FIM, type PedidoMedicao, type RespostaMedicao,
} from "./campanhaDigital"
import { CONFERIR_PADRAO, CONFERIR_MAX } from "./campanhaDigitalExterno"

type Cfg = Record<string, unknown> & {
  campanhaDigital?: EstadoCampanha; pedidosDigitais?: PedidoDigital[]; digital?: RegraDigital
  agenteLog?: { jid: string; perfil?: string }[]; vinculosWhatsapp?: Record<string, string>
  agenteAuto?: { ligado?: boolean; horario?: Parameters<typeof dentroDoHorario>[0] }
  agenteIds?: string[]; promessasAbertas?: { jid: string }[]
  apelidosWhatsapp?: Record<string, string>
}

const MAX_CONFERIR = 25                                  // candidatos conferidos por rodada (cabe no minuto da Vercel)

// Conversa do Felipe ou que já recebeu o digital? (lê as mensagens; null = pode)
export async function travaDoAlvo(jid: string, cfg: Cfg): Promise<string | null> {
  const promessaAberta = (cfg.promessasAbertas ?? []).some(p => p.jid === jid)
  const estrela = await conversaComEstrela(jid).catch(() => true)   // na dúvida, não envia
  const regs = await lerRegistros(200, { jid }).catch(() => null)
  const idsDoAgente = new Set([...(regs ?? []).flatMap(r => r.ids ?? []), ...(cfg.agenteIds ?? [])])
  const { data: nossas, error } = await supabase.from("whatsapp_mensagens").select("id, corpo, tipo").eq("jid", jid).eq("from_me", true).limit(500)
  if (error) return "não consegui ler a conversa"
  const ms = (nossas ?? []).filter(m => !ehMensagemAutomaticaDoWhatsapp(m.corpo, m.tipo))
  return travaCampanha({
    estrela, promessaAberta,
    felipeEscreveu: ms.some(m => !idsDoAgente.has(m.id)),
    jaOfereceuDigital: ms.some(m => falaDeDigital(m.corpo)),
  })
}

async function lerCfg() {
  const { data } = await lerConfigLinha()
  return (data?.data ?? {}) as Cfg
}

const dadosDe = (proxima: string | null): DadosPedido | null => {
  try { return (JSON.parse(proxima ?? "null")?.r?.dados ?? null) as DadosPedido | null } catch { return null }
}

export async function fila(cfg?: Cfg): Promise<Candidato[]> {
  const c = cfg ?? await lerCfg()
  const e = c.campanhaDigital ?? {}
  const apelidos = c.apelidosWhatsapp ?? {}
  const fora = jidsForaDaFila(e.enviados, e.pulados ?? [], apelidos)
  for (const j of [
    ...(c.pedidosDigitais ?? []).map(p => p.jid),            // já recebeu orçamento digital
    ...Object.entries(c.vinculosWhatsapp ?? {}).filter(([, v]) => v).map(([j]) => j),   // ligado a um cliente
    ...(c.promessasAbertas ?? []).map(p => p.jid),          // promessa em aberto: a conversa é do Felipe
  ]) for (const x of grupoDeJids(j, apelidos)) fora.add(x)
  // O seu próprio número nunca entra
  const meu = await seuNumero().catch(() => null)
  if (meu) fora.add(`${meu}@s.whatsapp.net`)
  const perfil = new Map<string, string>()
  for (const l of [...((await lerRegistros(1000)) ?? c.agenteLog ?? [])].reverse()) if (l.perfil && l.perfil !== "indefinido") perfil.set(l.jid, l.perfil)
  const out: Candidato[] = []
  for (let de = 0; de < 20000; de += 1000) {
    const { data } = await supabase.from("whatsapp_conversas").select("jid, nome, etiquetas, status_lead, ultima_at, proxima_acao").range(de, de + 999)
    if (!data?.length) break
    for (const x of data) {
      if (fora.has(x.jid) || foraDaCampanhaV2(x.jid, e.enviados, apelidos, e.pulados ?? [])) continue
      const conv: ConvCampanha = { jid: x.jid, nome: x.nome, etiquetas: x.etiquetas, status_lead: x.status_lead, ultima_at: x.ultima_at, dados: dadosDe(x.proxima_acao) }
      const cand = candidato(conv, perfil.get(x.jid) ?? null)
      if (cand) out.push(cand)
    }
    if (data.length < 1000) break
  }
  return ordenar(out)
}

// Uma rodada: se é hora, manda para o primeiro da fila
export async function talvezCampanhaDigital() {
  const cfg = await lerCfg()
  const e = cfg.campanhaDigital ?? {}
  if (!podeEnviar(e).ok || !cfg.agenteAuto?.ligado || !dentroDoHorario(cfg.agenteAuto?.horario)) return
  // Reserva a vez (duas rodadas ao mesmo tempo: só uma passa)
  let minha = false
  await mudarConfig((d: Cfg) => {
    const x = d.campanhaDigital ?? {}
    if (!podeEnviar(x).ok) return null
    minha = true
    return { campanhaDigital: { ...x, proximaEm: proximoIntervalo() } }
  })
  if (!minha) return
  // O primeiro da fila que não é conversa do Felipe nem já recebeu o digital
  for (const alvo of (await fila(cfg)).slice(0, MAX_CONFERIR)) {
    if (await travaDoAlvo(alvo.jid, cfg)) continue
    await enviarPara(alvo, cfg)
    return
  }
}

async function enviarPara(alvo: Candidato, cfg: Cfg) {
  const conv = await lerConversa(alvo.jid) as Conversa | null
  if (!conv) return
  const modo = modoCampanha(cfg.campanhaDigital)
  let pedido: PedidoDigital | null = null
  let texto = textoDoEnvio(modo, alvo.nome, alvo.dados)
  // Modo v2 ("pergunta"): nunca manda orçamento nem link na primeira mensagem, nem abre DIG- agora.
  if (modo === "orcamento" && alvo.cotavel && alvo.dados) {
    const cot = cotarDigital(alvo.dados, cfg.digital)
    if (cot.ok) {
      pedido = (await import("./digitalServidor").then(m => m.reservarIdsDigitais([montarPedido(cfg.pedidosDigitais ?? [], alvo.jid, alvo.nome, alvo.dados, cot)], cfg.pedidosDigitais ?? [])))[0]
      texto = textoDoEnvio(modo, alvo.nome, alvo.dados, { dados: alvo.dados, preco: pedido, link: linkPedido(pedido.id) })
    }
  }
  const env = await enviar(conv, texto, undefined, { proativo: true })
  const versao = modo === "pergunta" ? "v2" as const : "v1" as const
  const base = { em: new Date().toISOString(), jid: alvo.jid, nome: alvo.nome, perfil: "pequeno" as const, texto, passo: "Campanha digital" }
  if (!env.ids.length) {
    // Não saiu (limite, conexão): tenta de novo na próxima vez, sem marcar
    await registrar({ ...base, enviou: false, motivo: `Campanha digital ${versao}: ${env.erro ?? "não enviou"}` })
    return
  }
  const p = pedido
  await mudarConfig((d: Cfg) => ({
    campanhaDigital: { ...(d.campanhaDigital ?? {}), enviados: { ...(d.campanhaDigital?.enviados ?? {}), [alvo.jid]: { em: new Date().toISOString(), tipo: p ? "orcamento" as const : "pergunta" as const, versao, ...(p ? { pedido: p.id } : {}) } } },
    ...(p ? { pedidosDigitais: [p, ...(d.pedidosDigitais ?? [])] } : {}),
  }))
  // Etiqueta Digital (o agente atende quando responder); sai de Descartado
  await aplicar(conv, [...(conv.etiquetas ?? []).filter(x => x !== ETIQUETAS_AGENTE.descartado), ETIQUETAS_AGENTE.digital].filter((x, i, a) => a.indexOf(x) === i), null).catch(() => null)
  await registrar({ ...base, enviou: true, ids: env.ids, motivo: p ? `Campanha digital ${versao}: orçamento ${p.id}` : `Campanha digital ${versao}: pergunta` })
}

// Painel: fila, estado e placar (enviados → responderam → receberam orçamento → pagaram)
export async function painel() {
  const cfg = await lerCfg()
  const e = cfg.campanhaDigital ?? {}
  const f = await fila(cfg)
  const env = Object.entries(e.enviados ?? {})
  let responderam = 0
  if (env.length) {
    const { data } = await supabase.from("whatsapp_conversas").select("jid, ultima_recebida_at").in("jid", env.map(([j]) => j))
    const rec = new Map((data ?? []).map(x => [x.jid, x.ultima_recebida_at as string | null]))
    responderam = env.filter(([j, x]) => { const r = rec.get(j); return !!r && new Date(r) > new Date(x.em) }).length
  }
  const pedidos = (cfg.pedidosDigitais ?? []).filter(p => e.enviados?.[p.jid] && new Date(p.em) >= new Date(e.enviados[p.jid].em))
  const pagos = pedidos.filter(p => p.sinalPagoEm && !p.teste)
  return {
    ligada: !!e.ligada, porDia: e.porDia ?? POR_DIA_PADRAO, hoje: enviadosHoje(e), proximaEm: e.proximaEm ?? null,
    agenteLigado: !!cfg.agenteAuto?.ligado,
    fila: f.slice(0, 40).map(c => ({ jid: c.jid, nome: c.nome, motivo: c.motivo, cotavel: c.cotavel, ultima: c.ultima_at })),
    naFila: f.length, cotaveis: f.filter(c => c.cotavel).length,
    placar: { enviados: env.length, responderam, comOrcamento: new Set(pedidos.map(p => p.jid)).size, pagaram: new Set(pagos.map(p => p.jid)).size, faturado: pagos.reduce((s, p) => s + p.total, 0) },
  }
}

export async function mudar(b: { ligada?: boolean; porDia?: number; pular?: string }) {
  await mudarConfig((d: Cfg) => {
    const x = { ...(d.campanhaDigital ?? {}) }
    if (typeof b.ligada === "boolean") x.ligada = b.ligada
    if (typeof b.porDia === "number" && b.porDia >= 1 && b.porDia <= 40) x.porDia = Math.round(b.porDia)
    if (b.pular) x.pulados = [...new Set([...(x.pulados ?? []), b.pular])]
    return { campanhaDigital: x }
  })
}

function momentoDaMsg(m: { ts?: string | null; criado_em?: string | null }) {
  return m.ts || m.criado_em || ""
}

async function respostasDepoisDosEnvios(enviados: NonNullable<EstadoCampanha["enviados"]>, apelidos: Record<string, string>): Promise<RespostaMedicao[]> {
  const v2 = Object.entries(enviados).filter(([, x]) => x.versao === "v2")
  if (!v2.length) return []
  const jids = [...new Set(v2.flatMap(([j]) => grupoDeJids(j, apelidos)))]
  const minEm = v2.reduce((m, [, x]) => x.em < m ? x.em : m, v2[0][1].em)
  const out: RespostaMedicao[] = []
  for (let i = 0; i < jids.length; i += 100) {
    const { data } = await supabase.from("whatsapp_mensagens").select("jid, ts, criado_em").in("jid", jids.slice(i, i + 100)).eq("from_me", false).limit(5000)
    for (const m of data ?? []) {
      const em = momentoDaMsg(m)
      if (em && new Date(em).getTime() >= new Date(minEm).getTime()) out.push({ jid: m.jid as string, em })
    }
  }
  return out
}

// Leitura da v2 (porta externa e dry-run): não envia, não grava. Jids só mascarados.
export async function leituraCampanhaV2(conferir = CONFERIR_PADRAO) {
  const n = Math.max(0, Math.min(CONFERIR_MAX, Math.round(Number(conferir) || CONFERIR_PADRAO)))
  const cfg = await lerCfg()
  const e = cfg.campanhaDigital ?? {}
  const apelidos = cfg.apelidosWhatsapp ?? {}
  const f = await fila(cfg)
  const barrados: Record<string, number> = {}
  const entrariam: { jidMascarado: string; motivo: string; cotavel: boolean }[] = []
  let conferidos = 0
  for (const alvo of f.slice(0, n)) {
    conferidos++
    const trava = await travaDoAlvo(alvo.jid, cfg)
    if (trava) { barrados[trava] = (barrados[trava] ?? 0) + 1; continue }
    entrariam.push({ jidMascarado: mascararJid(alvo.jid), motivo: alvo.motivo, cotavel: alvo.cotavel })
  }
  const enviados = e.enviados ?? {}
  const respostas = await respostasDepoisDosEnvios(enviados, apelidos)
  const pedidos: PedidoMedicao[] = (cfg.pedidosDigitais ?? []).map(p => ({
    jid: p.jid, em: p.em, id: p.id, total: p.total, sinal: p.sinal, sinalPagoEm: p.sinalPagoEm, teste: p.teste,
  }))
  const medicao = medicaoV2({ enviados, respostas, pedidos, apelidos })
  const anteriores = Object.keys(enviados).filter(j => enviados[j].versao !== "v2")
  const enviadosAnterioresNaFila = anteriores.filter(j => f.some(c => grupoDeJids(c.jid, apelidos).includes(j)))
  const excluidosNaFila = f.filter(c => foraDaCampanhaV2(c.jid, enviados, apelidos, e.pulados ?? []))
  return {
    ligada: !!e.ligada,
    modo: modoCampanha(e),
    porDia: e.porDia ?? POR_DIA_PADRAO,
    corte: e.corte ?? CORTE_V2_PADRAO,
    hoje: enviadosHoje(e),
    proximaEm: e.proximaEm ?? null,
    agenteLigado: !!cfg.agenteAuto?.ligado,
    regra: REGRA_LEAD_NOVO,
    janela: { inicio: HORA_INICIO, fim: HORA_FIM, fuso: "America/Sao_Paulo", observacao: "seg a sáb; espaçamento de 20 a 40 min entre envios" },
    naFila: f.length,
    conferidos,
    entrariamHoje: entrariam,
    barrados,
    exclusoes: {
      enviadosAnteriores: anteriores.length,
      enviadosV2: Object.values(enviados).filter(x => x.versao === "v2").length,
      nenhumEnviadoAnteriorNaFila: enviadosAnterioresNaFila.length === 0,
      nenhumExcluidoPorFinalNaFila: excluidosNaFila.length === 0,
    },
    medicao,
  }
}
