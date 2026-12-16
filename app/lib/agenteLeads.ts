// Agente de leads: filtra quem chega pelo anúncio como o Felipe faria e, no modo automático, responde sozinho.
// Aqui ficam só as travas duras (o que nunca sai sem você). O julgamento — quem é ICP, o que dizer —
// está no texto "Filtro de leads" das Configurações, que a IA lê antes de responder.

import type { DadosPedido } from "./atendente"
import { limparAbertura } from "./semNomeFelipe"
export type PerfilLead = "icp" | "medio" | "oportunidade" | "pequeno" | "indefinido" | "nao_lead"

export type LeadAvaliado = {
  perfil: PerfilLead
  quantidade_total: number | null   // quantidade total do lote que o lead disse
  motivo: string
  fornecedor?: boolean              // contato é fornecedor (papel, frasco, gráfica…), não cliente
}

export const ROTULO_PERFIL: Record<PerfilLead, string> = {
  icp: "ICP: 5 mil+",
  medio: "Lead 1 a 5 mil",
  oportunidade: "Oportunidade: outros produtos",
  pequeno: "Lead pequeno",
  indefinido: "Lead: falta volume",
  nao_lead: "Não é lead",
}

// Etiqueta que a conversa recebe (aparece na lista do WhatsApp e no funil)
export const ETIQUETA_PERFIL: Partial<Record<PerfilLead, string>> = { icp: "ICP", medio: "Lead médio", oportunidade: "Oportunidade", pequeno: "Lead pequeno" }

export type AgenteAuto = {
  ligado: boolean
  esperaSeg?: number          // espera o lead terminar de digitar antes de responder (padrão 20 s)
  maxPorDia?: number          // respostas automáticas por conversa em 24 h (padrão 6)
  vitrine?: string            // mensagem do Instagram, mandada uma vez a cada lead depois da primeira resposta
  avisoNumero?: string        // número que recebe o aviso de MQL no WhatsApp (vazio = o seu próprio chat "Você")
  pequenoParceiro?: boolean   // lead pequeno (menos de 1.000): indica o parceiro digital (padrão) · false: você vende em digital
  horario?: HorarioAgente     // quando ele trabalha (sem = todos os dias, 24 h)
  conversaViva?: boolean      // padrão (ausente ou true): MQL, "precisa de você" e preço de Offset não silenciam a conversa; false = volta a silenciar
  janelaLeads?: boolean       // true = volta a valer o horário também para responder lead (padrão: sem janela, 24 h x 7 dias)
}

// Dias da semana (0 = domingo) e faixa de horas de São Paulo em que o agente trabalha. "00:00"–"24:00" = dia todo;
// início depois do fim atravessa a meia-noite (ex.: 20:00–02:00 vale até as 2 h do dia seguinte).
export type HorarioAgente = { dias: number[]; inicio: string; fim: string }
export const HORARIO_PADRAO: HorarioAgente = { dias: [0, 1, 2, 3, 4, 5, 6], inicio: "00:00", fim: "24:00" }

const minutosDe = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0) }
function agoraEmSP(d: Date) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(d)
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.find(x => x.type === "weekday")!.value)
  const h = Number(p.find(x => x.type === "hour")!.value) % 24
  return { dia, min: h * 60 + Number(p.find(x => x.type === "minute")!.value) }
}

export function dentroDoHorario(h: HorarioAgente | null | undefined, d = new Date()): boolean {
  if (!h) return true
  if (!h.dias?.length) return false
  const { dia, min } = agoraEmSP(d)
  const ini = minutosDe(h.inicio), fim = minutosDe(h.fim)
  if (ini === fim) return h.dias.includes(dia)                       // mesma hora nos dois = dia todo
  if (ini < fim) return h.dias.includes(dia) && min >= ini && min < fim
  return (h.dias.includes(dia) && min >= ini) || (h.dias.includes((dia + 6) % 7) && min < fim)   // atravessa a meia-noite
}

// Responder lead que escreveu (Atendente, Retomada, "Ninguém sem resposta", fila): 24 h x 7 dias (ordem do Felipe, 15/12/2026).
// O horário configurado só volta a valer para isso com agenteAuto.janelaLeads = true (como desfazer sem revert).
// Follow-up e outras mensagens nossas sem o lead ter escrito NÃO usam esta função: seguem em dentroDoHorario + 8h–20h.
export function dentroDoHorarioDeLead(auto: { horario?: HorarioAgente | null; janelaLeads?: boolean } | null | undefined, d = new Date()): boolean {
  if (auto?.janelaLeads === true) return dentroDoHorario(auto.horario, d)
  return true
}

// Produto que não fazemos (sacola, saco de lixo…): o lead recebe uma resposta curta, em vez de ficar sem resposta.
const FORA_DO_CATALOGO = /sacolas?\b|sacos?\s+(de|para|pra)\s+(lixo|pl[aá]stico|papel|pano)|\bsacos?\s+pl[aá]stic|ecobag|copos?\s+descart/i
const DO_CATALOGO = /caix|cartuch|r[oó]tulo|etiqueta/i
export function pedeProdutoQueNaoFazemos(textoDoLead: string[]): boolean {
  const t = textoDoLead.slice(-2).join(" \n ")
  return FORA_DO_CATALOGO.test(t) && !DO_CATALOGO.test(textoDoLead.at(-1) ?? "")
}
export const RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS =
  "Oi! Esse produto a gente não faz. Aqui o nosso trabalho é com caixinhas e cartuchos de papel cartão. Se precisar de algo nessa linha, me chama que eu te ajudo."

// Aviso de lead bom, mandado no seu WhatsApp: quem é, o que quer e o link para abrir a conversa
export function textoAvisoMql(a: { nome: string | null; telefone: string | null; perfil: PerfilLead; quantidade: number | null; motivo: string; resumo?: string; dados?: DadosPedido; fichaOffset?: string }) {
  // Ficha Offset (roteiro da CCO): o texto já vem montado por offsetRoteiro.textoFichaOffset
  if (a.fichaOffset) return [a.fichaOffset, a.telefone ? `wa.me/${a.telefone}` : null].filter(Boolean).join("\n")
  const rotulo = a.perfil === "icp" ? "ICP" : a.perfil === "oportunidade" ? "Oportunidade" : "Lead médio"
  // Com os dados: o agente levantou tudo e o orçamento é com você (a ficha vai junto)
  const d = a.dados
  const cx = d?.caixa_cm ? `${d.caixa_cm.frente} x ${d.caixa_cm.lateral} x ${d.caixa_cm.altura} cm` : d?.frasco_cm ? `frasco ${d.frasco_cm}` : null
  const ficha = d ? [
    cx ? `Medida: ${cx}` : null,
    d.modelos ? `Modelos: ${d.modelos}` : null,
    d.acabamento ? `Acabamento: ${d.acabamento}` : null,
    d.referencia ? `Referência: ${d.referencia}` : null,
    d.tem_arte === true ? "Arte: já tem" : d.tem_arte === false ? "Arte: por nossa conta" : null,
  ] : []
  return [
    `${d ? "✅ *Pronto para orçar*" : "🟢 *Novo MQL*"} · ${rotulo}${a.quantidade ? ` · ${a.quantidade.toLocaleString("pt-BR")} un` : ""}`,
    a.nome ? `*${a.nome}*` : null,
    a.resumo || null,
    ...ficha,
    d ? null : a.motivo,
    a.telefone ? `wa.me/${a.telefone}` : null,
  ].filter(Boolean).join("\n")
}

export const VITRINE_PADRAO = "Dá uma olhada no nosso Instagram: instagram.com/enyla.embalagens"

// O lead já viu o Instagram? (você mandou, ou a mensagem de ausência do WhatsApp Business já trouxe o link)
export const jaViuVitrine = (minhas: (string | null)[]) => minhas.some(t => !!t && /instagram\.com\/enyla/i.test(t))

export type RegistroAgente = {
  em: string
  jid: string
  nome: string | null
  perfil: PerfilLead
  enviou: boolean
  texto: string
  motivo: string              // por que enviou ou por que segurou
  passo?: string              // "F1", "F2", "F3", "Sem resposta" (follow-up)
}

// Conversa viva (ordem do Felipe, 15/12): o desvio para o Felipe avisa, mas não cala a IA. Desfazer: agenteAuto.conversaViva = false
export const conversaViva = (auto: { conversaViva?: boolean } | null | undefined) => auto?.conversaViva !== false
// Alertas que seguram mesmo com a conversa viva: desconto e reclamação são decisão só do Felipe
const ALERTAS_QUE_SEGURAM = ["desconto", "reclamacao"]

export type ContextoEnvio = {
  conversaViva?: boolean      // MQL, bom negócio, "precisa de você" e "a IA pediu" avisam o Felipe mas não silenciam (as travas firmes ficam)
  ligado: boolean
  resposta: string
  alerta: string
  podeSozinho: boolean        // a IA achou seguro mandar sem você
  lead: LeadAvaliado
  conversaNova: boolean       // primeira mensagem do contato há poucos dias (não é fornecedor/cliente antigo)
  coletando?: boolean         // lead bom que ainda não passou tudo para orçar: o agente segue levantando os dados
  clienteCadastrado: boolean
  manualRecente: boolean      // você mandou mensagem nos últimos minutos: você está na conversa
  enviadasHoje: number
  maxPorDia: number
  jaEncerrouPequeno: boolean  // o agente já explicou e indicou o parceiro para este lead pequeno
  emMql?: boolean             // já está em MQL: daqui em diante quem atende é você
  precosDoFiltro: string[]    // valores em R$ que estão escritos no filtro (os únicos que podem sair)
  // Ninguém sem resposta: o cliente já esperou (20+ min) e você não respondeu. Só seguram o que não pode sair nunca
  // (não é lead, preço fora da tabela, fala de sistema/robô, resposta enorme); o resto sai e vira aviso para você
  naoDeixarEsperando?: boolean
}

// Valores em reais citados num texto ("R$ 0,85", "R$500", "0,85 centavos")
export function valoresEmReais(t: string): string[] {
  const out = new Set<string>()
  for (const m of t.matchAll(/R\$\s*([\d.]+(?:,\d{1,2})?)/gi)) out.add(m[1].replace(/\./g, ""))
  for (const m of t.matchAll(/\b(\d+,\d{2})\s*centavos/gi)) out.add(m[1])
  return [...out]
}

// Pode sair sem você? Devolve o motivo quando não pode.
// "fundo automático" é tipo de caixa e "ia" é verbo: só o que entrega atendimento automático
const SISTEMA_TEXTO = /\bsistemas?\b|\brob[oô]s?(?![a-z])|\bchatbot|\bbot\b|assistente virtual|intelig[eê]ncia artificial|(atendimento|resposta|mensagem|envio|orçamento)s? autom[aá]tic/i
export const FALA_DE_SISTEMA = { test: (s: string) => SISTEMA_TEXTO.test(s) || /\bIA\b/.test(s) }

export function travaDoEnvio(c: ContextoEnvio): string | null {
  if (!c.ligado) return "modo automático desligado"
  if (!c.resposta.trim()) return "nada a responder"
  if (c.lead.perfil === "nao_lead") return "não é lead"
  if (c.naoDeixarEsperando) {
    if (c.manualRecente) return "você está nessa conversa agora"
    return travaFirme(c)
  }
  if (c.conversaViva) {
    if (c.clienteCadastrado) return "cliente cadastrado: fica com você"
    // contato antigo não segura (ordem do Felipe, 16/12): o agente leva a conversa do início ao fim
    if (c.manualRecente) return "você está nessa conversa agora"
    if (ALERTAS_QUE_SEGURAM.includes(c.alerta)) return `precisa de você (${c.alerta})`
    if (c.enviadasHoje >= c.maxPorDia) return `já respondeu ${c.enviadasHoje}× hoje`
    if (c.jaEncerrouPequeno && c.lead.perfil === "pequeno") return "lead pequeno já foi orientado"
    return travaFirme(c)
  }
  // Lead bom com tudo para orçar fica com você; ainda faltando dado, o agente continua levantando (sem passar preço)
  if (c.emMql && !c.coletando) return "MQL: você atende"
  if (ehQualificado(c.lead.perfil) && !c.coletando) return "bom negócio: foi para MQL, você atende"
  if (c.clienteCadastrado) return "cliente cadastrado: fica com você"
  if (!c.conversaNova) return "contato antigo: fica com você"
  if (c.manualRecente) return "você está nessa conversa agora"
  if (c.alerta !== "nenhum" && c.alerta !== "preco") return `precisa de você (${c.alerta})`
  if (!c.podeSozinho) return "a IA pediu para você decidir"
  if (c.enviadasHoje >= c.maxPorDia) return `já respondeu ${c.enviadasHoje}× hoje`
  if (c.jaEncerrouPequeno && c.lead.perfil === "pequeno") return "lead pequeno já foi orientado"
  return travaFirme(c)
}
// O que nunca sai, nem para não deixar esperando
function travaFirme(c: ContextoEnvio): string | null {
  if (c.resposta.length > 900) return "resposta longa demais"
  // Você é o Felipe: nunca fala de sistema, automático, robô ou IA para o cliente
  if (FALA_DE_SISTEMA.test(c.resposta)) return "precisa de você: a resposta falava de sistema/automático"
  const permitidos = new Set(c.precosDoFiltro)
  const fora = valoresEmReais(c.resposta).filter(v => !permitidos.has(v))
  if (fora.length) return `citou valor que não está no filtro (R$ ${fora.join(", ")})`
  return null
}

// ── Promessa de orçamento sem proposta real ──────────────────────────────────
// "Segue o orçamento", "já te mando", "tô finalizando", "segue em anexo": só podem sair junto de um link /d/DIG-… de
// pedido que existe ou de um PDF realmente anexado. Sem isso, a frase é trocada por "estou preparando" e a pendência
// vai para o Felipe (alerta "decisao_sua"). "Vou preparar o seu orçamento" não promete envio nem anexo: continua válido.
export const TEXTO_PREPARANDO_ORCAMENTO = "Vou preparar o seu orçamento."
const PROMETE_ENVIO = new RegExp([
  String.raw`\b(segue|seguem|aqui est[aá]|segue em anexo|em anexo|anexei|mandei|enviei)\b[^.!?\n]{0,40}\b(or[cç]amento|proposta|pdf|link|valor|anexo)`,
  String.raw`\bsegue(m)? em anexo\b`,
  String.raw`\b(te mand(o|ei)|te envio|te passo|te encaminho)\b[^.!?\n]{0,40}\b(or[cç]amento|proposta|pdf|link|valor)`,
  String.raw`\bj[aá] te (mando|envio|passo|encaminho)\b`,
  String.raw`\b(t[oô]|estou|to) finalizando\b`,
  String.raw`\bvou (montar|finalizar|fechar)\b[^.!?\n]{0,40}\b(or[cç]amento|proposta)\b[^.!?\n]{0,40}\b(mand|envi|passo)`,
  // Promessa em curto prazo (#110): "já monto o orçamento e te mando", "o orçamento já sai", "em instantes te envio o orçamento"
  String.raw`\bj[aá] (monto|fa[cç]o|preparo|fecho)\b[^.!?\n]{0,30}\bor[cç]amento\b[^.!?\n]{0,30}\b(mand|envi|pass)`,
  String.raw`\bor[cç]amento\b[^.!?\n]{0,20}\bj[aá] sai\b`,
  String.raw`\bj[aá] sai\b[^.!?\n]{0,20}\bor[cç]amento\b`,
  String.raw`\bor[cç]amento\b[^.!?\n]{0,20}\bsai (hoje|agora|em instantes|em minutos)\b`,
  String.raw`\b(em instantes|em minutos|daqui a pouco|hoje ainda)\b[^.!?\n]{0,25}\b(mando|envio|passo)\b[^.!?\n]{0,30}\bor[cç]amento\b`,
].join("|"), "i")
export const prometeEnvioDeOrcamento = (t: string) => PROMETE_ENVIO.test(t)

// Links /d/DIG-… do texto que são de pedidos que existem
export const temPropostaReal = (texto: string, idsExistentes: Iterable<string>) => {
  const ids = new Set([...idsExistentes].map(i => i.toUpperCase()))
  return [...texto.matchAll(/\/d\/(DIG-\d+)/gi)].some(m => ids.has(m[1].toUpperCase()))
}

// Devolve a resposta segura: com proposta real (ou PDF anexado) a fala passa intacta; sem ela, as frases que prometem
// envio saem e, se não sobrar nada, fica "Vou preparar o seu orçamento." Quem chama marca a pendência (decisao_sua).
export function travaPromessaDeOrcamento(resposta: string, o: { idsExistentes: Iterable<string>; pdfAnexado?: boolean }): { resposta: string; reescrita: boolean } {
  if (o.pdfAnexado || !prometeEnvioDeOrcamento(resposta) || temPropostaReal(resposta, o.idsExistentes)) return { resposta, reescrita: false }
  const linhas = resposta.split(/\n/).map(l => l.split(/(?<=[.!?])\s+/).filter(f => !prometeEnvioDeOrcamento(f)).join(" ").trim())
  const resto = linhas.join("\n").replace(/\n{3,}/g, "\n\n").trim()
  return { resposta: resto && /\w/.test(resto) ? resto : TEXTO_PREPARANDO_ORCAMENTO, reescrita: true }
}

// ── Etiquetas e etapas que o agente organiza ─────────────────────────────────
// Lead bom → MQL (você atende, sem o contato perceber a troca). Lead ruim → Descartado.
// Sem resposta → F1, F2, F3 e, por fim, Sem resposta (vai para Perdido).

export const ETIQUETAS_AGENTE = {
  mql: "MQL", descartado: "Descartado", digital: "Digital", f1: "F1", f2: "F2", f3: "F3", semResposta: "Sem resposta",
} as const
export const COR_ETIQUETA_AGENTE: Record<string, string> = {
  "MQL": "#009351", "Descartado": "#a0a0aa", "Digital": "#c2410c", "F1": "#c57800", "F2": "#d56a00", "F3": "#d33a3c", "Sem resposta": "#7a7983",
  "ICP": "#009351", "Lead médio": "#8456e8", "Oportunidade": "#1f7ae0", "Lead pequeno": "#a0a0aa", "Reativação": "#0f8b8d",
}
const FOLLOW = ["F1", "F2", "F3"] as const
const DO_AGENTE: string[] = [...Object.values(ETIQUETAS_AGENTE), ...Object.values(ETIQUETA_PERFIL) as string[]]
export const ehEtiquetaDoAgente = (e: string) => DO_AGENTE.includes(e)

// Bom negócio: caixa em volume ou outros produtos do ramo em que você ganha (frasco, essência, válvula, envase)
export const ehQualificado = (p: PerfilLead) => p === "icp" || p === "medio" || p === "oportunidade"

// Depois de avaliar o lead: etiquetas novas (as suas ficam) e a etapa do funil (null = não mexe)
// digital: você vende o lead pequeno em impressão digital (etiqueta Digital, não vai para Descartado)
export function organizarLead(atuais: string[], perfil: PerfilLead, digital = false): { etiquetas: string[]; etapa: "mql" | "descartado" | null } {
  const suas = atuais.filter(e => !DO_AGENTE.includes(e))
  const perf = ETIQUETA_PERFIL[perfil]
  if (ehQualificado(perfil)) return { etiquetas: [...suas, ETIQUETAS_AGENTE.mql, perf!], etapa: "mql" }
  if (perfil === "pequeno" && digital) return { etiquetas: [...suas, ETIQUETAS_AGENTE.digital, perf!], etapa: null }
  if (perfil === "pequeno") return { etiquetas: [...suas, ETIQUETAS_AGENTE.descartado, perf!], etapa: "descartado" }
  // Indefinido: mantém o que já tinha (inclusive F1/F2/F3); não é lead: não mexe
  return { etiquetas: atuais, etapa: null }
}

// O lead respondeu: sai do follow-up
export const semFollowUp = (atuais: string[]) => atuais.filter(e => !(FOLLOW as readonly string[]).includes(e) && e !== ETIQUETAS_AGENTE.semResposta)

// Horas desde a sua última mensagem para o próximo passo (F1 3 h; F2 1 dia depois; F3 3 dias depois; Sem resposta 4 dias depois)
export const HORAS_FOLLOW = { F1: 3, F2: 24, F3: 72, fim: 96 }

export type PassoFollowUp = { tipo: "mensagem"; nivel: 1 | 2 | 3; etiquetas: string[] } | { tipo: "encerrar"; etiquetas: string[] }

export function proximoFollowUp(atuais: string[], horasDesdeSuaUltima: number): PassoFollowUp | null {
  const nivel = FOLLOW.reduce((n, f, i) => atuais.includes(f) ? i + 1 : n, 0)
  const resto = atuais.filter(e => !(FOLLOW as readonly string[]).includes(e))
  if (atuais.includes(ETIQUETAS_AGENTE.semResposta)) return null
  if (nivel === 3) return horasDesdeSuaUltima >= HORAS_FOLLOW.fim ? { tipo: "encerrar", etiquetas: [...resto, ETIQUETAS_AGENTE.semResposta] } : null
  const proximo = (nivel + 1) as 1 | 2 | 3
  const espera = [HORAS_FOLLOW.F1, HORAS_FOLLOW.F2, HORAS_FOLLOW.F3][nivel]
  return horasDesdeSuaUltima >= espera ? { tipo: "mensagem", nivel: proximo, etiquetas: [...resto, FOLLOW[nivel]] } : null
}

// Follow-up só em horário comercial (8h às 20h de São Paulo)
export const horarioDeFollowUp = (d = new Date()) => {
  const h = Number(d.toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }))
  return h >= 8 && h < 20
}

// Mensagens separadas por linha em branco viram envios separados (no máximo 3)
// Resposta da IA: no máximo 3 parágrafos. Texto de orçamento do sistema (tem o link do pedido digital) vai inteiro:
// cortar ali sumia o aviso da medida padrão e o fim do lembrete com mais de uma caixa.
export const partesDaResposta = (r: string) => {
  const ps = r.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
  return /\/d\/DIG-\d+/.test(r) ? ps : ps.slice(0, 3)
}

// Respostas automáticas do WhatsApp Business ("fora do horário") não contam como você na conversa. Nem as
// mensagens com botões sem texto (interactive/template) que o app/Meta dispara sozinho em rajada para vários leads
// no mesmo minuto: você digitando sempre tem texto.
// O "já te respondo" que o sistema manda quando a IA cai também não é resposta: o lead continua esperando.
export const TEXTO_SEM_IA = "Oi, tudo bem? Recebi sua mensagem! Já te respondo com os detalhes."
export const ehSeguraSemIA = (t: string | null | undefined) => !!t && /^oi, tudo bem\? recebi sua mensagem! j[áa] te respondo/i.test(t.trim())
export const ehMensagemAutomaticaDoWhatsapp = (t: string | null, tipo?: string | null) =>
  (!!t && /^estou fora do hor[aá]rio/i.test(t.trim())) || ehSeguraSemIA(t) || (!t?.trim() && /interactive|template|buttons|list/i.test(tipo ?? ""))

// Saudação/ausência automática do WhatsApp Business que o LEAD manda ("agradecemos seu contato", "em breve
// retornaremos"). Só para mensagem RECEBIDA; não é a ehMensagemAutomaticaDoWhatsapp (essa é a nossa, de saída).
// Regra barata, sem IA. Pega o template; fala humana com pedido concreto (quantidade, medida) nunca entra.
// Limites conhecidos: template fora dessas frases passa (falso negativo, cai no fluxo normal); humano que escreve
// exatamente "como podemos ajudar?" é segurado (falso positivo, o Felipe recebe o aviso e decide).
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const TEMPLATE_AUTOMATICO = [
  /agradece(mos)? (o |pelo |por seu |pelo seu )?(seu )?contato/,
  /obrigad[oa] (pelo|por entrar em|por seu|pelo seu) contato.{0,40}(como podemos|em breve|retorn)/,
  /como (podemos|posso) (te |lhe |vos )?ajudar/,
  /(em breve|brevemente) (retornaremos|retornarei|responderemos|responderei|entraremos em contato|entrarei em contato)/,
  /(retornaremos|retornarei|responderemos|responderei) (a sua mensagem )?(em breve|assim que)/,
  /no momento nao (podemos|posso|estamos|estou) (te |lhe )?(atender|disponive)/,
  /(estou|estamos) (ausente|ausentes|fora do horario|fora do expediente)/,
  /fora do (nosso )?(horario|expediente) de (atendimento|funcionamento)/,
  /(aviso|mensagem|resposta) automatic[ao]/,
  /mensagem de (ausencia|saudacao)/,
]
const PEDIDO_CONCRETO = /\d[\d.,]*\s*(un\b|unid|caixas?|pecas?|cm\b|mm\b|ml\b|mil\b|k\b)|\b\d{3,}\b/
export function ehSaudacaoAutomaticaDoLead(t: string | null | undefined): boolean {
  const x = semAcento((t ?? "").trim())
  if (!x || x.length > 350 || PEDIDO_CONCRETO.test(x)) return false
  return TEMPLATE_AUTOMATICO.some(r => r.test(x))
}

// Regra de produto (ordem do Felipe, 25/11/2026 8h29): sempre presente nos prompts, mesmo com filtro editado e acima do aprendizado
export const REGRA_PRODUTO = `REGRA SOBRE O PRODUTO (vale sobre qualquer outra instrução ou aprendizado)
Fazemos caixa de medicamento, farmácia, peptídeo, suplemento e de qualquer marca, inclusive marca de terceiro. Nunca desqualifique, segure, mande para revisão nem marque como perdido por isso, e nunca pergunte se o cliente é dono da marca ou se pode usá-la. Qualifique pelo volume, como qualquer lead. Se o aprendizado contradisser esta regra, vale esta regra.`

// Filtro inicial, tirado das conversas reais do Felipe com os leads do anúncio (04/11/2026). Fica editável em Configurações.
export const FILTRO_PADRAO = `OBJETIVO
Descobrir os bons negócios e poupar o meu tempo. Bom negócio é caixa em volume OU os outros produtos do ramo em que eu também ganho: frasco, essência, válvula, envase, produto pronto (frasco + essência + caixa). Lead ruim eu não quero ver; lead bom eu quero receber já qualificado.

${REGRA_PRODUTO}

QUEM É O NOSSO CLIENTE
- Somos gráfica offset. O ponto ótimo é 5.000 unidades no lote total; dentro de 5 mil dá para fazer de 4 a 6 modelos diferentes (depende de quantos cabem numa chapa).
- Referência que eu passo: a caixinha padrão de 100ml (fundo automático, verniz, papel 300g) em 5 mil unidades sai R$ 0,85 a unidade. Não passe nenhum outro valor.
- Pedido mínimo: em torno de 1.000 no total. Regra: quanto menor a caixa, maior precisa ser a quantidade (caixinha de 15ml: umas 1.000 de cada modelo).

FAIXAS
- Menos de 1.000 no total (10, 30, 50, 100, 500…): não é nosso cliente. É a maioria dos leads do anúncio.
- 1.000 a 4.999: atendemos, mas deixe claro que o custo unitário fica mais alto ("é padrão de indústria: quanto menor a quantidade, maior o custo unitário"). Siga levantando os dados.
- 5.000 ou mais, ou recorrente (ex.: 3 mil por semana, 20 mil por mês): cliente ideal. Levante os dados e me chame (decisao_sua): eu assumo.
- Quer frasco, essência, válvula, envase ou o produto pronto em volume (1.000 unidades ou mais, ou recorrente): é oportunidade, mesmo que a caixa seja pouca. Levante o que ele precisa (o quê, quantos, com que frequência, quanto paga hoje) e me chame.
- Outros produtos em pouca quantidade (100 frascos, 300 essências…) NÃO são oportunidade: nesses produtos eu também só ganho em volume. Continua lead pequeno.
- Rótulo/etiqueta não conta como oportunidade (não fazemos; ver O QUE NÃO FAZEMOS). "Comprei 750 rótulos" com 100 caixas é lead pequeno.
- "Estou começando/lançando agora" sozinho não desqualifica; o que desqualifica é o volume do negócio todo.

PRIMEIRA MENSAGEM (lead que chega: "gostaria de saber mais sobre as caixinhas", "posso encomendar?", "boa tarde")
Oi, tudo bem? aqui é da ENYLA 👋 Você já tá vendendo seu produto ou tá lançando agora? E que volume você precisa?

RESPOSTAS QUE EU USO
- Pedido mínimo / quantidade mínima: "O pedido mínimo depende do tamanho da caixa, mas geralmente fica em torno de 1.000. A regra é: quanto menor a caixa, maior precisa ser a quantidade. Qual volume você precisa?"
- Preço sem quantidade: "O valor depende da quantidade e do tamanho da embalagem. O que você precisa?" Se insistir numa média, passe a referência de R$ 0,85 em 5 mil da caixinha de 100ml.
- Tabela de preço / catálogo: não temos. Fabricamos sob demanda: qualquer tamanho, material, acabamento e fecho. Só preciso das medidas e da quantidade.
- Outros produtos (cueca, vela, cosmético, café…): fazemos qualquer tipo de embalagem personalizada.
- Arte: a gente cria a arte também.
- A pergunta que importa é a QUANTIDADE TOTAL. Sem ela, não avance para medidas e acabamentos.

LEAD PEQUENO (menos de 1.000)
- Não gaste tempo. Uma mensagem só, cordial e curta: nossa impressão é offset e não roda essa quantidade; para isso o ideal é impressão digital, e eu tenho um parceiro que faz poucas unidades (com verniz à base d'água).
- Na mesma mensagem, deixe a porta aberta para o resto: se ele precisar de frasco, essência, válvula ou envase, eu tenho fornecedor direto e consigo ajudar. Só vira oportunidade se for em volume (1.000+ ou recorrente); pouca quantidade continua lead pequeno.
- Contato do parceiro de impressão digital (faz poucas unidades): (11) 96843-7324. Passe o número na mensagem.
- Diga para ele falar que veio pelo Luiz, da ENYLA, e pedir o meu cupom quando for fechar. Deseje boa sorte ("todo começo é assim mesmo").
- Depois disso não insista e não faça follow-up. Se ele topar 1.000 ("1000 então"), vira lead normal.

O QUE NÃO FAZEMOS
- Só rótulo/etiqueta: não. Se for caixa + rótulo, fazemos a caixa e ajudamos com o rótulo por parceiro.
- Hot stamping em poucas unidades: nenhuma gráfica offset faz (só o clichê já encarece). Sugira simular o hot stamping na arte, em impressão digital.

LEVANTAR DADOS (1.000 ou mais)
- O que vai na caixa (ml), medidas do frasco ou da caixa (altura x largura x profundidade), quantos modelos/artes, quantidade total, acabamento (verniz, hot stamping, papel metalizado ou triplex 300g), se já tem arte.
- Uma ou duas perguntas por vez. Com tudo em mãos: "vou preparar o seu orçamento" e decisao_sua.

O QUE EU FALO PARA CLIENTE BOM
- Somos um hub comercial: tenho o fornecedor de frasco mais barato do país (importa direto da China), essência (um químico que importa a matéria-prima), válvula e envase. Consigo montar o produto completo: frasco, essência, envase e caixa.
- Prazo médio de produção: de 7 a 14 dias úteis.
- Estamos em São Paulo: Barueri e Brás.
- Amostra, visita, ligação: só eu decido (decisao_sua).

NÃO É LEAD
- Fornecedor (papel, frasco, válvula, essência, gráfica, colagem), parceiro, cliente com pedido em andamento, conversa pessoal: não responda (decisao_sua). Se for fornecedor, marque fornecedor = true.`

export const filtroEfetivo = (t?: string | null) => t?.trim() || FILTRO_PADRAO

// Você vende o lead pequeno em impressão digital: troca a regra de indicar o parceiro por levantar os dados do orçamento
export const SECAO_DIGITAL = `LEAD PEQUENO (menos de 1.000): VENDEMOS EM IMPRESSÃO DIGITAL
- Poucas unidades a gente também faz, em impressão digital: triplex 300g com laminação fosca ou brilhante, arte inclusa (nossa designer cria). Não indique outra gráfica e não passe contato de parceiro.
- Pedido mínimo: em offset fica em torno de 1.000; abaixo disso, de 20 a 500 caixas, a gente faz em impressão digital.
- O que precisa para o orçamento: a quantidade e o ml do frasco (ou as medidas da caixa: altura x largura x profundidade). Pergunte o que faltar, uma coisa por vez.
- Não escreva preço da impressão digital. Assim que tiver a quantidade e o ml (ou as medidas), o orçamento com o link do sinal de 50% pelo Pix sai na sua próxima mensagem — não anuncie isso, só pergunte o que falta. Depois que ele foi, você pode repetir os valores que estão nele.
- Frete: não fale dele por conta própria. Só se ele perguntar: é calculado no final do pedido, pelo CEP. Prazo: começa depois do sinal; a designer manda a arte para ele aprovar antes de imprimir.
- Hot stamping em digital não dá: sugira simular o hot stamping na arte.
- Modelos ou fragrâncias diferentes: dá para fazer artes diferentes no mesmo pedido (a designer ajusta o nome de cada uma). Pergunte quantas de cada, mas o orçamento é pela quantidade total.
- Deixe a porta aberta para frasco, essência, válvula ou envase (só vira oportunidade em volume: 1.000+ ou recorrente).
- Se ele topar 1.000 ou mais, vira lead normal (offset).`
export function filtroDoModo(filtro: string, parceiro: boolean): string {
  if (parceiro) return filtro
  const faixa = filtro.replace(/^- Menos de 1\.000 no total[^\n]*$/m, "- Menos de 1.000 no total: atendemos em impressão digital (ver LEAD PEQUENO).")
  const sec = /^LEAD PEQUENO[^\n]*\n[\s\S]*?(?=\n\n[A-ZÇÃÕÉÊÍÓÚ][A-ZÇÃÕÉÊÍÓÚ ]+\n|(?![\s\S]))/m
  return sec.test(faixa) ? faixa.replace(sec, SECAO_DIGITAL) : `${faixa}\n\n${SECAO_DIGITAL}\n(Esta regra vale sobre qualquer outra sobre lead pequeno acima.)`
}
type CfgFiltro = { filtroLeads?: string; agenteAuto?: { pequenoParceiro?: boolean } }
/** Filtro como está salvo (com o nome do Felipe na saudação): só para tirar a abertura. */
export const filtroDoAgenteBruto = (cfg: CfgFiltro) => filtroDoModo(filtroEfetivo(cfg.filtroLeads), cfg.agenteAuto?.pequenoParceiro !== false)
/** Filtro para o prompt da IA: sem o nome do Felipe (o resto da conversa fica como está). */
export const filtroDoAgente = (cfg: CfgFiltro) => limparAbertura(filtroDoAgenteBruto(cfg))

// ── Conhecimento que o agente aprende com os seus atendimentos (agenteAprende) ──
export type Conhecimento = { id: string; tema: string; texto: string; em: string }

export const TEMAS = ["preco", "produto", "fornecedor", "prazo", "processo", "venda", "objecao", "recusa", "outro"] as const
export const ROTULO_TEMA: Record<string, string> = {
  preco: "Preço", produto: "Produto", fornecedor: "Fornecedor", prazo: "Prazo", processo: "Processo",
  venda: "Como vende", objecao: "Objeção", recusa: "O que recusa", outro: "Outro",
}
// Texto que vai no prompt do atendente
// Só o que importa nesta conversa: as lições que o Felipe ensinou (id "felipe-…") vão sempre; das outras, as que têm
// mais palavras em comum com o que está sendo falado, até o orçamento de texto. Assim a base pode crescer sem
// virar ruído (antes ia tudo em toda resposta: ~77 mil caracteres, até para um "oi").
const PARADAS = new Set("para pelo pela como mais muito você voce cliente quando onde aqui isso esse essa este esta então entao fazer pode porque sobre depois antes ainda também tambem nosso nossa minha meu seus suas cada quer queria gostaria seria sempre nunca tudo nada".split(" "))
const palavras = (t: string) => new Set((t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]{4,}/g)?.filter(w => !PARADAS.has(w)) ?? [])
export function conhecimentoRelevante(itens: Conhecimento[] | undefined, conversa: string, limiteChars = 30000): Conhecimento[] {
  const todos = itens ?? []
  const fixos = todos.filter(i => i.id.startsWith("felipe-"))
  const doAssunto = palavras(conversa)
  const outros = todos.filter(i => !i.id.startsWith("felipe-")).map(i => {
    const p = palavras(i.texto)
    let comum = 0; for (const w of p) if (doAssunto.has(w)) comum++
    return { i, nota: comum / Math.sqrt(Math.max(4, p.size)) }
  }).sort((a, b) => b.nota - a.nota || String(b.i.em ?? "").localeCompare(String(a.i.em ?? "")))
  const sai = [...fixos]
  let usado = fixos.reduce((t, i) => t + i.texto.length, 0)
  for (const { i, nota } of outros) {
    if (nota <= 0 && sai.length >= fixos.length + 40) break   // sem nada em comum: só um punhado das mais novas
    if (usado + i.texto.length > limiteChars) continue
    sai.push(i); usado += i.texto.length
  }
  return sai
}

export function conhecimentoNoPrompt(itens: Conhecimento[] | undefined) {
  if (!itens?.length) return ""
  const porTema = new Map<string, string[]>()
  for (const i of itens) porTema.set(i.tema, [...(porTema.get(i.tema) ?? []), i.texto])
  return [...porTema].map(([t, l]) => `${ROTULO_TEMA[t] ?? t}:\n${l.map(x => `- ${x}`).join("\n")}`).join("\n\n")
}


// ── Economia de IA sem mudar a resposta ──────────────────────────────────────
// Primeiro contato que é só a mensagem pronta do anúncio (ou um "oi"): a resposta é sempre a sua saudação do filtro.
// Sai sem chamar a IA. Qualquer coisa a mais (pergunta, quantidade, áudio, foto) vai para a IA normalmente.
const SO_ABERTURA = /^(ol[aá]|oi+|opa|e a[ií]|bom dia|boa tarde|boa noite|tudo bem\??|ol[aá],? gostaria (?:de|se) saber mais sobre as caixinhas\.?|posso encomendar\??|ol[aá],? gostaria de solicitar um or[cç]amento\.?|tenho interesse|quero saber mais|informa[cç][oõ]es)[\s!.,?]*$/i

export function saudacaoDoFiltro(filtro: string): string | null {
  const m = filtro.match(/PRIMEIRA MENSAGEM[^\n]*\n([^\n]+)/)
  const t = m?.[1]?.trim()
  return t && !t.startsWith("-") ? t : null
}

export function soAbertura(msgs: { from_me: boolean; corpo: string | null; tipo: string }[]) {
  const doLead = msgs.filter(m => !m.from_me)
  const minhas = msgs.filter(m => m.from_me && !ehMensagemAutomaticaDoWhatsapp(m.corpo, m.tipo))
  return doLead.length > 0 && doLead.length <= 3 && minhas.length === 0
    && doLead.every(m => m.tipo === "text" && !!m.corpo && SO_ABERTURA.test(m.corpo.trim()))
}

// Sem crédito na Anthropic (mensagem da API): o agente avisa você e segue só com o que não precisa de IA
// (também o limite de gasto que você configura no console: "You have reached your specified API usage limits")
export const ehSemCredito = (erro: string) => /credit balance is too low|billing|usage limit/i.test(erro)

// ── Marcos por conversa: o que as regras precisam lembrar por semanas ─────────
// O registro (agenteLog) guarda só os últimos eventos, para a tela; com o volume do anúncio ele cobre ~1 dia.
// Follow-up (14 dias), reativação (45 dias) e "já orientou o lead pequeno" leem daqui.
export type MarcoConversa = {
  em: string                                         // último evento do agente nesta conversa
  passos?: Record<string, string>                    // F1/F2/F3/Sem resposta (tentado), Reativação/Pequeno (enviado), Respondeu → quando
  segurou?: { em: string; motivo: string } | null    // resposta que o agente deixou para você (some quando ele envia)
}
export type Marcos = Record<string, MarcoConversa>
export const DIAS_MARCO = 15
export const DIAS_MARCO_REATIVACAO = 46

export function marcar(m: Marcos, r: RegistroAgente, agora = Date.now()): Marcos {
  const out: Marcos = {}
  for (const [jid, x] of Object.entries(m)) {
    const reativ = x.passos?.["Reativação"]
    if (agora - new Date(x.em).getTime() < DIAS_MARCO * 86_400_000 || (reativ && agora - new Date(reativ).getTime() < DIAS_MARCO_REATIVACAO * 86_400_000)) out[jid] = x
  }
  const e: MarcoConversa = { ...(out[r.jid] ?? {}), em: r.em, passos: { ...(out[r.jid]?.passos ?? {}) } }
  const p = r.passo
  if (p && /^F\d$|^Sem resposta$|^Respondeu$/.test(p)) e.passos![p] = r.em
  if (p === "Reativação" && r.enviou) e.passos!["Reativação"] = r.em
  if (r.enviou && r.perfil === "pequeno") e.passos!["Pequeno"] = r.em
  if (!p) e.segurou = r.enviou ? null : { em: r.em, motivo: r.motivo.slice(0, 80) }
  out[r.jid] = e
  return out
}

// Primeira vez: monta a partir do registro que existe (do mais velho para o mais novo)
export const marcosDoRegistro = (log: RegistroAgente[], agora = Date.now()) => [...log].reverse().reduce((m, r) => marcar(m, r, agora), {} as Marcos)


// ── Retomada: lead que ficou sem resposta ────────────────────────────────────
// Puro (testável): a última mensagem é do lead, tem entre 2 min (a resposta normal ainda pode estar a caminho) e
// `horas`, a conversa é nova, ninguém registrou nada depois dela (falha da IA não conta), não foi retomada antes e
// você não escreveu do celular nas últimas 24 h (lead digital é todo do agente: aí não importa).
export function paradoParaRetomar(o: {
  ultima: { id: string; from_me: boolean; ts: string }; agora: number; feitas: Set<string>; primeiraEm: string | null
  diasConversaNova: number; horas: number; ultimoRegistro: { em: string; motivo?: string } | null; digital: boolean; suasDoCelular: number
}): boolean {
  if (o.ultima.from_me || o.feitas.has(o.ultima.id)) return false
  const idade = o.agora - new Date(o.ultima.ts).getTime()
  if (idade < 5 * 60_000 || idade > o.horas * 3_600_000) return false
  if (!o.primeiraEm || o.agora - new Date(o.primeiraEm).getTime() > o.diasConversaNova * 86_400_000) return false
  const reg = o.ultimoRegistro
  if (reg && new Date(reg.em).getTime() > new Date(o.ultima.ts).getTime() && !/^(IA falhou|não enviou)/.test(reg.motivo ?? "")) return false
  if (o.suasDoCelular > 0 && !o.digital) return false
  return true
}
