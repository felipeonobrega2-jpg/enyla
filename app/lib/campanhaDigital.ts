// Campanha digital: leads pequenos (ou descartados) que chegaram antes do digital, ou nunca receberam a oferta dele,
// recebem UMA mensagem. No modo "pergunta" (v2, padrão), a primeira mensagem só pergunta quantidade e medida: sem
// orçamento e sem link. O orçamento (DIG-) só sai depois que a pessoa responde, pelo agente. O modo "orcamento"
// (v1) manda o orçamento pronto quando a cotação fecha. Quem responde é atendido pelo agente do digital até o
// pagamento. Poucos por dia, um de cada vez, em horário comercial. Aqui só as regras puras; o servidor busca, envia e conta.

import type { DadosPedido } from "./atendente"
import { brl } from "../utils"
import { cotarDigital } from "./digital"
import { nomeParaChamar } from "./nomeDePessoa"

export const POR_DIA_PADRAO = 10
export const MINUTOS_ENTRE = [20, 40] as const        // um de cada vez, intervalo variando
export const DIAS_PARADO_MIN = 3                       // conversou nos últimos 3 dias: não entra (está ativo)
export const DIAS_MAX = 180                            // mais de ~6 meses parado: frio demais
export const DIAS_RESPOSTA = 15                        // respondeu em até 15 dias: o agente atende como conversa nova
export const HORA_INICIO = 9, HORA_FIM = 19            // horário comercial (São Paulo), seg a sáb

export type ModoCampanha = "pergunta" | "orcamento"
export const MODO_PADRAO: ModoCampanha = "pergunta"
export const CORTE_V2_PADRAO = "2026-12-01"            // data (Brasília) em que a v2 começa
// Finais de número excluídos da v2 (pedido de 1/12): não reenviar a esses jids, nem a apelidos deles
export const FINAIS_EXCLUIDOS = ["0414", "0141"] as const

export type VersaoCampanha = "v1" | "v2"
export type EnvioCampanha = { em: string; tipo: "orcamento" | "pergunta"; pedido?: string; versao?: VersaoCampanha }

export type EstadoCampanha = {
  ligada?: boolean
  porDia?: number
  modo?: ModoCampanha                                  // padrão "pergunta" (v2); "orcamento" é o comportamento antigo
  corte?: string                                       // AAAA-MM-DD em Brasília (início da v2)
  enviados?: Record<string, EnvioCampanha>
  pulados?: string[]
  proximaEm?: string                                   // não envia antes disso (intervalo entre envios)
}

export const modoCampanha = (e: EstadoCampanha | undefined): ModoCampanha =>
  e?.modo === "orcamento" ? "orcamento" : MODO_PADRAO

// Lead novo (v2): nunca recebeu envio desta campanha (incluindo o mesmo contato num jid apelido @lid / @s.whatsapp.net);
// não tem o final 0414 ou 0141 (exclusão de 1/12); nunca recebeu oferta Digital (etiqueta Digital, pedido DIG- ou
// mensagem nossa com a palavra "digital"); passa os filtros já existentes (pequeno/descartado, parado de 3 a 180 dias,
// sem fornecedor/cliente/MQL/grupo, quantidade < 1000) e as travas do #307 (estrela, mensagem do Felipe, promessa
// aberta, conversa ilegível). Não exige que a primeira mensagem do lead seja depois do corte: com o mínimo de 3 dias
// parado, isso esvaziaria a fila no começo do teste.
export const REGRA_LEAD_NOVO = "Lead novo (v2): nunca recebeu envio desta campanha (nem no jid apelido), não termina em 0414 ou 0141, nunca recebeu oferta Digital, e passa os filtros de candidato e as travas do #307."

export type ConvCampanha = {
  jid: string; nome: string | null; etiquetas: string[] | null; status_lead: string | null; ultima_at: string | null
  dados: DadosPedido | null                            // o que a IA já tirou da conversa
}

export type Candidato = ConvCampanha & { prioridade: number; motivo: string; cotavel: boolean }

const ETIQUETAS_PEQUENO = /pequeno|descart/i
const FORA = /fornecedor|cliente/i
const JA_DIGITAL = /^digital$/i                          // etiqueta Digital: já está no Digital (já recebeu a oferta)

// Entra na campanha? (o servidor já tirou quem tem pedido digital, quem é cliente e quem já recebeu)
export function candidato(c: ConvCampanha, perfilDoLog: string | null, agora = Date.now()): Candidato | null {
  const etq = c.etiquetas ?? []
  const pequeno = etq.some(e => ETIQUETAS_PEQUENO.test(e)) || perfilDoLog === "pequeno"
  if (!pequeno || etq.some(e => FORA.test(e)) || c.status_lead === "mql") return null
  // 30/11: lead com etiqueta Digital já recebeu a oferta do agente; a campanha é só para quem nunca recebeu
  if (etq.some(e => JA_DIGITAL.test(e))) return null
  if (/@g\.us$|@broadcast|@newsletter/.test(c.jid)) return null
  const dias = c.ultima_at ? (agora - new Date(c.ultima_at).getTime()) / 86_400_000 : null
  if (dias == null || dias < DIAS_PARADO_MIN || dias > DIAS_MAX) return null
  const q = c.dados?.quantidade ?? null
  if (q != null && q >= 1000) return null               // volume de offset não é campanha digital
  // Orçamento pronto só quando a cotação aceita de verdade (200 ml sem medida, por exemplo, não tem caixa padrão)
  const cotavel = !!q && !!c.dados && cotarDigital(c.dados).ok
  // Mais perto do dinheiro primeiro: orçamento pronto, depois quantidade conhecida; dentro disso, os mais recentes
  const prioridade = (cotavel ? 2000 : q ? 1000 : 0) + Math.max(0, DIAS_MAX - Math.round(dias))
  const motivo = cotavel ? `${q!.toLocaleString("pt-BR")} un${c.dados?.volume_ml ? ` · ${c.dados.volume_ml} ml` : ""}: vai o orçamento pronto`
    : q ? `${q.toLocaleString("pt-BR")} un${c.dados?.volume_ml ? ` · ${c.dados.volume_ml} ml` : ""}, falta a medida` : "sem quantidade: pergunta"
  return { ...c, prioridade, motivo, cotavel }
}

export const ordenar = (xs: Candidato[]) => [...xs].sort((a, b) => b.prioridade - a.prioridade)

// Nome só quando parece nome de gente: começa com maiúscula, 3+ letras, tem vogal ("umds", "Eu", "." ficam sem nome)
export const primeiroNome = (n: string | null) => nomeParaChamar(n)
const oQue = (d: DadosPedido | null) => d?.volume_ml ? ` para frasco de ${d.volume_ml} ml` : d?.produto ? ` para ${d.produto}` : ""

export function textoComOrcamento(nome: string | null, d: DadosPedido, p: { quantidade: number; total: number; padrao: boolean }, link: string) {
  const n = primeiroNome(nome)
  const pediu = d.quantidade && d.quantidade !== p.quantidade ? ` (pela nossa tabela, até ${p.quantidade.toLocaleString("pt-BR")} sai pelo mesmo valor)` : ""
  return [
    `Oi${n ? `, ${n}` : ""}! Você tinha me perguntado sobre ${d.quantidade?.toLocaleString("pt-BR")} caixinhas${oQue(d)}. Na época a gente só fazia a partir de 1.000, mas agora tem impressão digital, a partir de 20 unidades e com a *arte inclusa*.`,
    `Já montei o seu orçamento: *${p.quantidade.toLocaleString("pt-BR")} caixinhas por ${brl(p.total)}*${pediu}. Veja a caixa e escolha a quantidade aqui:\n${link}`,
    p.padrao ? `Usei a medida padrão para o seu frasco; se for diferente, me manda a altura e a largura que eu ajusto.` : null,
  ].filter(Boolean).join("\n\n")
}

export function textoPergunta(nome: string | null, d: DadosPedido | null) {
  const n = primeiroNome(nome)
  const falta = d?.quantidade ? "Qual o tamanho: o ml do frasco, ou a altura e a largura do produto?" : "Quantas você precisa e qual o tamanho (o ml do frasco, ou a altura e a largura do produto)?"
  return `Oi${n ? `, ${n}` : ""}! Você tinha me perguntado sobre caixinhas personalizadas${oQue(d)}. Na época o mínimo era 1.000, mas agora fazemos em impressão digital a partir de 20 unidades, com a *arte inclusa*.\n\n${falta} Te mando o valor na hora.`
}

// Hora de mandar a próxima? (horário comercial em SP, seg a sáb, intervalo e limite do dia)
export function podeEnviar(e: EstadoCampanha, agora = new Date()): { ok: true } | { ok: false; motivo: string } {
  if (!e.ligada) return { ok: false, motivo: "desligada" }
  const sp = new Date(agora.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }))
  if (sp.getDay() === 0) return { ok: false, motivo: "domingo" }
  if (sp.getHours() < HORA_INICIO || sp.getHours() >= HORA_FIM) return { ok: false, motivo: "fora do horário comercial" }
  if (e.proximaEm && agora.getTime() < new Date(e.proximaEm).getTime()) return { ok: false, motivo: "esperando o intervalo" }
  if (enviadosHoje(e, agora) >= (e.porDia ?? POR_DIA_PADRAO)) return { ok: false, motivo: "limite do dia" }
  return { ok: true }
}

export function enviadosHoje(e: EstadoCampanha, agora = new Date()) {
  const dia = agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
  return Object.values(e.enviados ?? {}).filter(x => new Date(x.em).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) === dia).length
}

export const proximoIntervalo = (agora = Date.now(), r = Math.random()) =>
  new Date(agora + (MINUTOS_ENTRE[0] + r * (MINUTOS_ENTRE[1] - MINUTOS_ENTRE[0])) * 60_000).toISOString()

// Respondeu à campanha há pouco: o agente atende como conversa nova (o digital é todo dele).
// Apelidos: a resposta pode chegar no telefone depois que o @lid foi juntado.
export const emCampanha = (e: EstadoCampanha | undefined, jid: string, agora = Date.now(), apelidos: Record<string, string> = {}) => {
  return grupoDeJids(jid, apelidos).some(j => {
    const x = e?.enviados?.[j]
    return !!x && agora - new Date(x.em).getTime() < DIAS_RESPOSTA * 86_400_000
  })
}

// Trava final antes de enviar (o servidor lê a conversa): conversa do Felipe nunca recebe a campanha.
// estrela: estrela no Perto de você · felipeEscreveu: mensagem nossa que não é do agente (celular ou tela) ·
// promessaAberta: promessa em aberto na conversa · jaOfereceuDigital: alguma mensagem nossa já falou de digital
export type SinaisConversa = { estrela?: boolean; felipeEscreveu?: boolean; promessaAberta?: boolean; jaOfereceuDigital?: boolean }
export function travaCampanha(s: SinaisConversa): string | null {
  if (s.estrela) return "conversa com estrela: fica com o Felipe"
  if (s.felipeEscreveu) return "o Felipe escreveu nesta conversa: fica com ele"
  if (s.promessaAberta) return "promessa em aberto na conversa: fica com o Felipe"
  if (s.jaOfereceuDigital) return "já recebeu a oferta do digital"
  return null
}
export const falaDeDigital = (t: string | null | undefined) => !!t && /\bdigital\b/i.test(t)

export const localDoJid = (jid: string) => jid.split("@")[0] ?? ""

// Jid mascarado: só os 4 últimos dígitos do número (ou do @lid) e o domínio. Nada de nome.
export function mascararJid(jid: string) {
  const [local, dominio] = jid.split("@")
  const fim = (local ?? "").slice(-4) || "????"
  return dominio ? `***${fim}@${dominio}` : `***${fim}`
}

export function jidExcluidoPorFinal(jid: string, finais: readonly string[] = FINAIS_EXCLUIDOS) {
  const local = localDoJid(jid)
  return finais.some(f => f.length > 0 && local.endsWith(f))
}

// Apelidos: jid que some (sai) → jid que fica. O mesmo contato pode ter @lid e telefone.
export function grupoDeJids(jid: string, apelidos: Record<string, string> = {}) {
  const grupo = new Set<string>([jid, apelidos[jid] ?? jid])
  for (let n = 0; n < 3; n++) {
    for (const [sai, fica] of Object.entries(apelidos)) {
      if (grupo.has(sai) || grupo.has(fica)) { grupo.add(sai); grupo.add(fica) }
    }
  }
  return [...grupo]
}

export function jaRecebeuEnvio(jid: string, enviados: Record<string, EnvioCampanha> | undefined, apelidos: Record<string, string> = {}) {
  return grupoDeJids(jid, apelidos).some(j => !!enviados?.[j])
}

export function foraDaCampanhaV2(jid: string, enviados: Record<string, EnvioCampanha> | undefined, apelidos: Record<string, string> = {}, pulados: string[] = []) {
  const grupo = grupoDeJids(jid, apelidos)
  if (grupo.some(j => jidExcluidoPorFinal(j))) return true
  if (grupo.some(j => pulados.includes(j))) return true
  if (grupo.some(j => !!enviados?.[j])) return true
  return false
}

export function jidsForaDaFila(enviados: Record<string, EnvioCampanha> | undefined, pulados: string[] = [], apelidos: Record<string, string> = {}) {
  const fora = new Set<string>()
  for (const j of [...Object.keys(enviados ?? {}), ...pulados]) {
    for (const x of grupoDeJids(j, apelidos)) fora.add(x)
  }
  return fora
}

// Primeira mensagem no modo v2: sempre a pergunta, mesmo quando a cotação já fecharia.
export function textoDoEnvio(
  modo: ModoCampanha,
  nome: string | null,
  d: DadosPedido | null,
  orcamento?: { dados: DadosPedido; preco: { quantidade: number; total: number; padrao: boolean }; link: string },
) {
  if (modo === "orcamento" && orcamento) return textoComOrcamento(nome, orcamento.dados, orcamento.preco, orcamento.link)
  return textoPergunta(nome, d)
}

export const diaBrasilia = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })

export type PedidoMedicao = { jid: string; em: string; id: string; total: number; sinal: number; sinalPagoEm?: string; teste?: boolean }
export type RespostaMedicao = { jid: string; em: string }
export type PlacarDia = {
  dia: string
  enviados: number
  responderam: number
  orcamentos: number
  valorOrcamentos: number
  sinalPago: number
  valorSinal: number
}

const placarVazio = (dia: string): PlacarDia => ({ dia, enviados: 0, responderam: 0, orcamentos: 0, valorOrcamentos: 0, sinalPago: 0, valorSinal: 0 })

function somarPlacar(xs: PlacarDia[], dia: string): PlacarDia {
  return xs.reduce((a, b) => ({
    dia, enviados: a.enviados + b.enviados, responderam: a.responderam + b.responderam,
    orcamentos: a.orcamentos + b.orcamentos, valorOrcamentos: Math.round((a.valorOrcamentos + b.valorOrcamentos) * 100) / 100,
    sinalPago: a.sinalPago + b.sinalPago, valorSinal: Math.round((a.valorSinal + b.valorSinal) * 100) / 100,
  }), placarVazio(dia))
}

// Medição só dos envios v2. Resposta e pedido atribuídos também pelo jid apelido (o painel antigo perdia os @lid juntados).
export function medicaoV2(opts: {
  enviados: Record<string, EnvioCampanha>
  respostas: RespostaMedicao[]
  pedidos: PedidoMedicao[]
  apelidos?: Record<string, string>
}): { porDia: PlacarDia[]; total: PlacarDia } {
  const apelidos = opts.apelidos ?? {}
  const envios = Object.entries(opts.enviados).filter(([, x]) => x.versao === "v2")
  const porDia = new Map<string, PlacarDia>()
  for (const [jid, env] of envios) {
    const dia = diaBrasilia(env.em)
    const p = porDia.get(dia) ?? placarVazio(dia)
    p.enviados += 1
    const grupo = new Set(grupoDeJids(jid, apelidos))
    const depois = (em: string) => new Date(em).getTime() > new Date(env.em).getTime()
    if (opts.respostas.some(r => grupo.has(r.jid) && depois(r.em))) p.responderam += 1
    const peds = opts.pedidos.filter(x => !x.teste && grupo.has(x.jid) && new Date(x.em).getTime() >= new Date(env.em).getTime())
    p.orcamentos += peds.length
    p.valorOrcamentos = Math.round((p.valorOrcamentos + peds.reduce((s, x) => s + x.total, 0)) * 100) / 100
    const pagos = peds.filter(x => x.sinalPagoEm)
    p.sinalPago += pagos.length
    p.valorSinal = Math.round((p.valorSinal + pagos.reduce((s, x) => s + x.sinal, 0)) * 100) / 100
    porDia.set(dia, p)
  }
  const lista = [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia))
  return { porDia: lista, total: somarPlacar(lista, "total") }
}

// Por rodada, confere até este tanto da fila (não só o topo). Travas do #307 não mudam: quem é barrado é pulado,
// a rodada segue até achar um elegível ou esgotar o limite. 100 cabe no webhook com maxDuration 120s.
export const MAX_CONFERIR = 100

export type EscolhaFila<T> = { escolhido: T | null; conferidos: number; barrados: Record<string, number> }

// Percorre a fila, aplica a trava em cada um, e devolve o primeiro que passa (ou nenhum).
export function escolherDaFila<T>(fila: T[], travaDe: (alvo: T) => string | null, max = MAX_CONFERIR): EscolhaFila<T> {
  const barrados: Record<string, number> = {}
  let conferidos = 0
  for (const alvo of fila.slice(0, Math.max(0, max))) {
    conferidos++
    const trava = travaDe(alvo)
    if (trava) { barrados[trava] = (barrados[trava] ?? 0) + 1; continue }
    return { escolhido: alvo, conferidos, barrados }
  }
  return { escolhido: null, conferidos, barrados }
}
