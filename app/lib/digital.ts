// Braço digital da ENYLA (pedidos pequenos, produção na Villa): o agente cota sozinho pela tabela da Villa, manda o
// link do sinal (50%) e o sistema segue o pedido. Aqui só as regras puras: medida padrão por ml, cotação, sinal
// único (para reconhecer o Pix no extrato) e o texto que vai para o cliente.

import type { DadosPedido } from "./atendente"
import { precoMaiorQueA3, MAIOR_A3, custoVilla, facaAberta, folhaDaFaca, precoDigital, quantidadesDa, Folha, RegraDigital, REGRA_DIGITAL_PADRAO } from "./precoDigital"
import { nomeParaChamar } from "./nomeDePessoa"

// Caixa padrão por ml (altura × largura × profundidade, cm), tirada das cotações com a Villa; o cliente confirma
export const MEDIDA_PADRAO: { ml: number; a: number; l: number; p: number }[] = [
  { ml: 15, a: 6, l: 2.7, p: 2.7 },
  { ml: 30, a: 9, l: 4, p: 4 },
  { ml: 50, a: 10, l: 5, p: 5 },
  { ml: 100, a: 13.2, l: 6.2, p: 6.2 },
]
// ml próximo da tabela (10 ml → 15, 60 ml → 50, 110 ml → 100); fora de 5–120 ml não chuta
export function padraoDoMl(ml: number | null | undefined) {
  if (!ml || ml < 5 || ml > 120) return null
  return MEDIDA_PADRAO.reduce((m, x) => Math.abs(x.ml - ml) < Math.abs(m.ml - ml) ? x : m)
}

// Medida padrão crescida até caber o frasco que o cliente descreveu ("9,6 com a válvula", "3 x 10 cm"):
// o maior número é a altura (+0,4 cm de folga), o menor é o diâmetro (+0,3 cm). Números com "ml" não contam.
export function caberFrasco(pad: { a: number; l: number; p: number }, frasco: string | null | undefined, alturaCaixa?: number) {
  const nums = (frasco ?? "").replace(/(\d+(?:[.,]\d+)?)\s*ml/gi, " ").match(/\d+(?:[.,]\d+)?/g)?.map(n => Number(n.replace(",", "."))).filter(n => n >= 1 && n <= 30) ?? []
  const r1 = (n: number) => Math.round(n * 10) / 10
  let { a, l, p } = pad
  const ord = [...nums].sort((x, y) => y - x)
  if (ord.length >= 3) { a = r1(ord[0] + 0.4); l = r1(ord[1] + 0.3); p = r1(ord[2] + 0.3) }   // altura × largura × profundidade: caixa justa
  else if (ord.length) {
    a = Math.max(a, r1(ord[0] + 0.4))
    if (ord.length === 2) { const d = r1(ord[1] + 0.3); l = Math.max(l, d); p = Math.max(p, d) }   // altura e diâmetro
  }
  if (alturaCaixa && alturaCaixa > 0 && alturaCaixa <= 30) a = Math.max(a, alturaCaixa)
  return { a, l, p }
}

export const SINAL_DIGITAL = 0.5

import type { SituacaoArte } from "./digitalPrazo"
export type StatusDigital = "aguardando_sinal" | "sinal_pago" | "arte" | "producao" | "enviado" | "cancelado"
export type LinkCartao = { v: number; orderNsu: string; url: string; valor: number; em: string }
export type EdicaoAcomp = { por: string; em: string; motivo: string; arteAprovadaAntes?: string | null; situacaoArteAntes?: string | null; prazoEntregaAntes?: string | null; statusAntes?: string | null; statusDepois?: string | null; enviadoEmAntes?: string | null; entregueEmAntes?: string | null }
export type PedidoDigital = {
  id: string                       // DIG-0001
  jid: string; nome: string | null
  em: string                       // quando cotou
  produto: string | null; ml: number | null
  medidas: { a: number; l: number; p: number }; padrao: boolean   // padrão = medida da tabela por ml (cliente confirma)
  folha: Folha; quantidade: number; faixa: number
  folhaReal?: Folha                // onde a caixa cabe de verdade (custo); "folha" é a tabela do preço de venda
  pedida?: number                  // quantidade que o cliente pediu (a cotação usa a faixa da tabela: 150 → 200)
  negociacao?: Negociacao          // cliente pediu desconto: espera a sua decisão no painel
  termos?: { versao: string; em: string; prazo?: { min: number; max: number; texto: string } }   // termos do pedido aceitos na página (antes do sinal)
  prazoEntrega?: { min: number; max: number; texto: string }   // prazo manual (gravar_digital/tela): vale mais que o retrato dos termos
  grupo?: string                   // mais de uma caixa na mesma conversa: todos os pedidos do grupo têm o id do 1º
  rotulo?: string                  // qual caixa é esta para o cliente ("30 ml", "difusor")
  custo: number; arte: number; margem: number; total: number
  sinal: number                    // valor exato do Pix do sinal (centavos únicos entre os abertos)
  status: StatusDigital
  sinalPagoEm?: string
  vistoEm?: string; ultimaVista?: string; vistas?: number   // quando o cliente abriu a página (só para o seu painel)
  lembretes?: { nivel: number; em: string }[]                // lembretes que o follow-up mandou
  statusEm?: string                                          // última mudança de status
  enviadoEm?: string; entregueEm?: string                    // datas reais de envio e entrega (porta status_digital; só aditivo)
  // Fases 4–6: arte, produção na Villa, restante (com frete) e acerto semanal
  artes?: Arte[]; arteEnviadaEm?: string; arteAprovadaEm?: string; ajustes?: Ajuste[]
  arteAprovadaPor?: { por: string; em: string; trecho: string }   // aprovação confirmada por uma pessoa a partir da sugestão do WhatsApp
  medidasAntes?: { medidas: { a: number; l: number; p: number }; total: number; em: string }[]   // mudanças de medida (a mais recente por último)
  designerAvisadoEm?: string; villaEnviadoEm?: string
  frete?: number; entrega?: Entrega
  prontoEm?: string                                          // material pronto (você marcou): libera o restante
  email?: string                                             // do cliente (opcional, no aceite dos termos): comprovante, arte, envio
  restante?: number; restantePagoEm?: string; pagamentoFinal?: { txId: string; valor: number; data: string; nome: string | null }
  acertadoEm?: string
  situacaoArte?: SituacaoArte; prazoEntregaEm?: string        // acompanhamento (#164): vazios nos pedidos antigos; data YYYY-MM-DD (a porta/tela chamam de prazoEntrega; o objeto prazoEntrega acima é o do #165)
  edicaoAcomp?: EdicaoAcomp   // a última gravação dos campos acima (compatibilidade); o histórico todo está em edicoesAcomp
  edicoesAcomp?: EdicaoAcomp[]   // todas as gravações, da mais antiga à mais recente (só acrescenta)
  lembreteDepois?: string; lembreteParado?: boolean           // lead adiou (espera) · você assumiu a conversa (sem lembrete)
  reenviadoEm?: string                                         // orçamento reenviado com os valores (varredura)
  documento?: string                                         // CPF/CNPJ (cobrança no Asaas e nota)
  teste?: boolean                                            // pedido de teste (você paga para você): fora de Villa, designer, acerto e margem
  asaas?: { cliente?: string; sinal?: CobrancaPix; restante?: CobrancaPix }
  // Cartão na InfinitePay (o link aberto de cada parte; o Pix segue no Asaas)
  infinitepay?: { sinal?: LinkCartao; restante?: LinkCartao }
}
export type CobrancaPix = { id: string; valor: number; payload: string; imagem: string; fatura: string; em: string }
export type Arte = { url: string; nome: string; em: string }
export type Ajuste = { texto: string; em: string }
export type Entrega = { cep: string; endereco: string; em: string }

export type Cotacao =
  | { ok: true; medidas: { a: number; l: number; p: number }; padrao: boolean; ml: number | null; folha: Folha; folhaReal: Folha; quantidade: number; faixa: number; pedida: number; custo: number; arte: number; margem: number; total: number; maiorQueA3?: boolean }
  | { ok: false; motivo: string }

// Cota pelo que a IA tirou da conversa: medidas da caixa (ou o padrão do ml) e a quantidade
export function cotarDigital(d: DadosPedido | null, regra: RegraDigital = REGRA_DIGITAL_PADRAO): Cotacao {
  if (!d?.quantidade || d.quantidade < 1) return { ok: false, motivo: "falta a quantidade" }
  const cx = d.caixa_cm && d.caixa_cm.altura > 0 && d.caixa_cm.frente > 0 && d.caixa_cm.lateral > 0 ? d.caixa_cm : null
  // Medida do frasco (altura e diâmetro, ou as três): a caixa sai justa por ela, sem partir do padrão do ml
  const f = !cx && d.frasco_cm ? caberFrasco({ a: 0, l: 0, p: 0 }, d.frasco_cm, d.caixa_cm?.altura) : null
  const doFrasco = f && f.a > 0 && f.l > 0 && f.p > 0 ? f : null
  const pad = cx || doFrasco ? null : padraoDoMl(d.volume_ml)
  if (!cx && !doFrasco && !pad) return { ok: false, motivo: "faltam as medidas (ou o ml)" }
  const medidas = cx ? { a: cx.altura, l: cx.frente, p: cx.lateral } : doFrasco ?? caberFrasco(pad!, d.frasco_cm, d.caixa_cm?.altura)
  const faca = facaAberta(medidas.a, medidas.l, medidas.p)
  const naFolha = folhaDaFaca(faca.largura, faca.altura)
  if (!naFolha) {
    // Maior que A3: regra própria (custo R$ 4,40, venda R$ 7,96 a unidade, final quebrado)
    const g = precoMaiorQueA3(d.quantidade)
    if (!g) return { ok: false, motivo: `caixa maior que A3 acima de ${MAIOR_A3.maxUn} un (consultar)` }
    return { ok: true, medidas, padrao: !cx && !doFrasco, ml: d.volume_ml ?? pad?.ml ?? null, folha: "A3", folhaReal: "A3", maiorQueA3: true, quantidade: g.faixa, faixa: g.faixa, pedida: d.quantidade, custo: g.custo, arte: g.arte, margem: g.margem, total: g.total }
  }
  // Cabe na A4 mas a quantidade passa da tabela A4 (só vai até 100): usa a tabela A3, que é mais cara (nunca cobra a menos)
  const folha = naFolha === "A4" && !custoVilla(d.quantidade, "A4") ? "A3" : naFolha
  const p = precoDigital(d.quantidade, folha, regra, naFolha)
  if (!p) return { ok: false, motivo: `acima de ${Math.max(...quantidadesDa(folha))} un na ${folha} (fora da tabela da Villa)` }
  return { ok: true, medidas, padrao: !cx && !doFrasco, ml: d.volume_ml ?? pad?.ml ?? null, folha, folhaReal: naFolha, quantidade: p.faixa, faixa: p.faixa, pedida: d.quantidade, custo: p.custo, arte: p.arte, margem: p.margem, total: p.total }
}

// Sinal com centavos únicos entre os pedidos esperando Pix (o extrato só mostra valor e nome: assim o Pix acha o pedido)
export function sinalUnico(total: number, abertos: number[]): number {
  let v = Math.round(total * SINAL_DIGITAL * 100)
  const usados = new Set(abertos.map(x => Math.round(x * 100)))
  while (usados.has(v)) v -= 1
  return v / 100
}

export const proximoIdDigital = (pedidos: { id: string }[]) =>
  `DIG-${String(pedidos.reduce((m, p) => Math.max(m, Number(p.id.replace(/\D/g, "")) || 0), 0) + 1).padStart(4, "0")}`

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ")
const cm = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })

// Link da página Pix do sistema (a mesma do sinal da ENYLA)
export const linkPixDigital = (base: string, p: Pick<PedidoDigital, "id" | "sinal" | "nome">) =>
  `${base}/pix/${encodeURIComponent(p.id)}?v=${p.sinal.toFixed(2)}&c=${encodeURIComponent(p.nome || "Cliente")}`

export function textoOrcamentoDigital(p: Pick<PedidoDigital, "quantidade" | "ml" | "medidas" | "padrao" | "total" | "sinal" | "produto">, link: string) {
  const oque = p.ml ? `para frasco de ${p.ml} ml` : p.produto ? `para ${p.produto}` : ""
  return [
    `Fechou! Em impressão digital fica assim:`,
    ``,
    `*${p.quantidade.toLocaleString("pt-BR")} caixinhas* ${oque} (${cm(p.medidas.a)} × ${cm(p.medidas.l)} × ${cm(p.medidas.p)} cm), triplex 300g com laminação fosca ou brilhante, *arte inclusa* (a gente cria pra você).`,
    `Total: *${brl(p.total)}* (${brl(p.total / p.quantidade)} a unidade).`,
    ``,
    `Para começar, o sinal de 50% (*${brl(p.sinal)}*) pelo Pix: ${link}`,
    `Assim que cair, a sua arte já entra na fila.`,
    p.padrao ? `\nUsei a medida padrão de caixa ${oque}. Se o seu frasco for diferente, me manda as medidas que eu ajusto.` : null,
  ].filter(x => x !== null).join("\n")
}

// Valores em R$ deste pedido (podem sair nas respostas seguintes sem travar)
export const valoresDoPedido = (p: Pick<PedidoDigital, "total" | "sinal" | "quantidade">) =>
  [p.total, p.sinal, p.total / p.quantidade, p.total - p.sinal].map(v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }))

// Pedido novo a partir da cotação (id e sinal únicos entre os que já existem)
export function montarPedido(pedidos: PedidoDigital[], jid: string, nome: string | null, d: DadosPedido | null, c: Extract<Cotacao, { ok: true }>, agora = new Date()): PedidoDigital {
  const abertos = pedidos.filter(p => p.status === "aguardando_sinal").map(p => p.sinal)
  return {
    id: proximoIdDigital(pedidos), jid, nome, em: agora.toISOString(), produto: d?.produto ?? null, ml: c.ml,
    medidas: c.medidas, padrao: c.padrao, folha: c.folha, folhaReal: c.folhaReal, quantidade: c.quantidade, faixa: c.faixa, ...(c.pedida < c.quantidade ? { pedida: c.pedida } : {}),
    custo: c.custo, arte: c.arte, margem: c.margem, total: c.total, sinal: sinalUnico(c.total, abertos), status: "aguardando_sinal",
  }
}

// O pedido em andamento desta conversa (últimos 30 dias, não cancelado)
export const pedidoDaConversa = (pedidos: PedidoDigital[] | undefined, jid: string, agora = Date.now()) =>
  (pedidos ?? []).find(p => p.jid === jid && p.status !== "cancelado" && agora - new Date(p.em).getTime() < 30 * 86_400_000) ?? null

// Recotar? Só antes do sinal e se mudou a quantidade ou as medidas (ele mandou as do frasco dele)
export const mudouACotacao = (p: PedidoDigital, c: Extract<Cotacao, { ok: true }>) =>
  p.status === "aguardando_sinal" && (p.quantidade !== c.quantidade || p.medidas.a !== c.medidas.a || p.medidas.l !== c.medidas.l || p.medidas.p !== c.medidas.p)

// ── Página do pedido ─────────────────────────────────────────────────────────
export type Briefing = { marca?: string; cores?: string; referencias?: string; laminacao?: "fosca" | "brilho"; arquivos?: { nome: string; url: string }[]; em?: string }
export type PedidoComBriefing = PedidoDigital & { briefing?: Briefing; pagamento?: { txId: string; valor: number; data: string; nome: string | null } }

// As quantidades da tabela da folha deste pedido, com o preço de cada uma
export function opcoesDoPedido(p: Pick<PedidoDigital, "folha" | "folhaReal">, regra: RegraDigital = REGRA_DIGITAL_PADRAO) {
  return quantidadesDa(p.folha).map(q => precoDigital(q, p.folha, regra, p.folhaReal)!).map(x => ({ quantidade: x.faixa, total: x.total, unit: x.total / x.faixa }))
}

// Cliente escolheu outra quantidade na página (só antes do sinal): refaz total e sinal
export function trocarQuantidade(pedidos: PedidoDigital[], p: PedidoDigital, q: number, regra: RegraDigital = REGRA_DIGITAL_PADRAO): PedidoDigital | null {
  if (p.status !== "aguardando_sinal") return null
  const x = precoDigital(q, p.folha, regra, p.folhaReal)
  if (!x || x.faixa !== q) return null
  const abertos = pedidos.filter(o => o.id !== p.id && o.status === "aguardando_sinal").map(o => o.sinal)
  return { ...p, quantidade: q, faixa: q, custo: x.custo, arte: x.arte, margem: x.margem, total: x.total, sinal: sinalUnico(x.total, abertos) }
}

// Medidas novas (cliente fechou e mudou o frasco): recalcula pela tabela com a mesma quantidade. Vale até a arte ser
// aprovada (depois vai para a produção). Sinal já pago fica; o valor novo muda o restante. Arte já feita volta para
// ajuste com a anotação das medidas novas (o Leandro vê na página dele).
export const fmtMedidas = (m: { a: number; l: number; p: number }) => [m.a, m.l, m.p].map(n => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })).join(" × ")
export function trocarMedidas(pedidos: PedidoDigital[], p: PedidoDigital, m: { a: number; l: number; p: number }, regra: RegraDigital = REGRA_DIGITAL_PADRAO, agora = new Date()):
  { ok: true; pedido: PedidoDigital; antes: { medidas: PedidoDigital["medidas"]; total: number } } | { ok: false; motivo: string } {
  if (!["aguardando_sinal", "sinal_pago", "arte"].includes(p.status) || p.arteAprovadaEm) return { ok: false, motivo: "Depois da arte aprovada a caixa já foi para a produção: combine com a Villa." }
  if (!(m.a > 0 && m.l > 0 && m.p > 0)) return { ok: false, motivo: "Informe altura, largura e profundidade." }
  const cot = cotarDigital({ itens: [], produto: p.produto ?? "", volume_ml: null, caixa_cm: { altura: m.a, frente: m.l, lateral: m.p }, frasco_cm: null, quantidade: p.faixa ?? p.quantidade, tem_arte: null, resumo: "" }, regra)
  if (!cot.ok) return { ok: false, motivo: cot.motivo }
  const antes = { medidas: p.medidas, total: p.total }
  const abertos = pedidos.filter(o => o.id !== p.id && o.status === "aguardando_sinal").map(o => o.sinal)
  const nota = `Medidas mudaram: de ${fmtMedidas(p.medidas)} para ${fmtMedidas(cot.medidas)} cm (A × L × P)`
  const temArte = (p.artes?.length ?? 0) > 0
  return { ok: true, antes, pedido: {
    ...p, medidas: cot.medidas, padrao: false, folha: cot.folha, folhaReal: cot.folhaReal,
    custo: cot.custo, arte: cot.arte, margem: cot.margem, total: cot.total,
    ...(p.status === "aguardando_sinal" ? { sinal: sinalUnico(cot.total, abertos) } : {}),
    medidasAntes: [...(p.medidasAntes ?? []), { ...antes, em: agora.toISOString() }].slice(-10),
    ...(temArte ? { ajustes: [...(p.ajustes ?? []), { texto: nota, em: agora.toISOString() }].slice(-20), arteEnviadaEm: undefined } : {}),
  } }
}

// ── Sinal no extrato ─────────────────────────────────────────────────────────
export type EntradaBanco = { id: string; data: string; valor: number; tipo: "entrada" | "saida"; contraparte_nome?: string | null }
// Entrada com o valor exato do sinal, a partir do dia em que cotou, que ainda não pagou outro pedido
export function sinaisPagos(pedidos: PedidoDigital[], extrato: EntradaBanco[], usadas: Set<string>): { id: string; tx: EntradaBanco }[] {
  const out: { id: string; tx: EntradaBanco }[] = []
  const ja = new Set(usadas)
  for (const p of pedidos.filter(x => x.status === "aguardando_sinal")) {
    const dia = new Date(new Date(p.em).getTime() - 3 * 3_600_000).toISOString().slice(0, 10)   // dia em São Paulo
    const tx = extrato.find(t => t.tipo === "entrada" && !ja.has(t.id) && t.data >= dia && Math.round(t.valor * 100) === Math.round(p.sinal * 100))
    if (tx) { out.push({ id: p.id, tx }); ja.add(tx.id) }
  }
  return out
}

// Sinal pago: o pedido entrou na fila de design; a 1ª versão vem com o que ele preencheu na página, e qualquer coisa a
// mais ele avisa por lá. Sem nada preenchido ainda: pede para preencher pela página.
export function textoSinalPago(p: Pick<PedidoDigital, "id" | "sinal">, link: string, temBriefing: boolean) {
  return [
    `Pagamento do sinal confirmado (${brl(p.sinal)}). Obrigado!`,
    temBriefing
      ? `Seu pedido já entrou na fila de design. Em breve te mando a primeira versão da arte, feita com as informações que você colocou na página do pedido. Se quiser acrescentar mais alguma coisa, é só avisar por lá:\n${link}`
      : `Seu pedido já entrou na fila de design. Para a primeira versão sair do seu jeito, coloca na página do pedido o nome da marca, as cores e, se tiver, o logo e referências:\n${link}`,
  ].join("\n\n")
}

// Mensagem curta do orçamento: o preço e o link da página (a escolha da quantidade e o Pix ficam lá)
export function textoLinkPedido(p: Pick<PedidoDigital, "quantidade" | "ml" | "medidas" | "padrao" | "total" | "produto" | "pedida">, link: string) {
  const oque = p.ml ? `para frasco de ${p.ml} ml` : p.produto ? `para ${p.produto}` : ""
  // Pediu entre duas faixas: diz com clareza que pelo mesmo valor sai a faixa de cima (nunca troca calado)
  const faixa = p.pedida && p.pedida < p.quantidade
    ? `Você pediu ${p.pedida.toLocaleString("pt-BR")}: na nossa tabela, até ${p.quantidade.toLocaleString("pt-BR")} sai pelo mesmo valor, então já coloquei ${p.quantidade.toLocaleString("pt-BR")} caixinhas pra você.`
    : null
  return [
    `Montei o seu orçamento em impressão digital, com a *arte inclusa* (a gente cria pra você).`,
    faixa,
    `*${p.quantidade.toLocaleString("pt-BR")} caixinhas* ${oque} (${cm(p.medidas.a)} × ${cm(p.medidas.l)} × ${cm(p.medidas.p)} cm): *${brl(p.total)}*`,
    `Veja a caixa, escolha a quantidade e pague o sinal de 50% pelo Pix aqui: ${link}`,
    p.padrao ? `Usei a medida padrão de caixa ${oque}. Se o seu frasco for diferente, me manda as medidas que eu ajusto.` : null,
  ].filter(x => x !== null).join("\n\n")
}


// A IA escreveu como se o orçamento ou o link tivesse ido ("segue o orçamento", "pague pelo link"), mas a mensagem
// não leva link nenhum: o cliente fica procurando um link que não chegou
const PROMETE_LINK = /\b(segue|seguem|aqui est[aá]|te mand(o|ei)|mandei|enviei|te envio|j[aá] te passo)\b[^.!?\n]{0,40}\b(or[cç]amento|link|valor)|\b(pelo|no|o) link\b|\babr(e|ir) o link\b/i
export const prometeLinkSemLink = (texto: string) => PROMETE_LINK.test(texto) && !/https?:\/\//i.test(texto)
export const TEXTO_PEDE_MEDIDA = "Pra te passar o valor certinho, preciso da medida do frasco: me manda a altura e a largura (ou o diâmetro) em cm?"

// ── Lembrete do pedido (follow-up de quem não pagou o sinal) ─────────────────
// O follow-up do agente (3 h, 24 h, 72 h sem resposta) vira lembrete deste pedido: texto fixo, na voz do Felipe,
// com o link. Nunca conta que viu o cliente abrir a página.
export const DIAS_VALIDADE_DIGITAL = 15
export function pedidoPendente(pedidos: PedidoDigital[] | undefined, jid: string, agora = Date.now()): PedidoDigital | null {
  return (pedidos ?? []).find(p => p.jid === jid && p.status === "aguardando_sinal" && agora - new Date(p.em).getTime() < DIAS_VALIDADE_DIGITAL * 86_400_000) ?? null
}
const primeiroNome = (n: string | null) => nomeParaChamar(n)
// Calibrado em 07/11 (estava repetitivo e insistente): no máximo 2 lembretes por pedido, o 1º depois de ~1 dia,
// o 2º 3 dias depois, textos que variam de lead para lead, nunca "segue o link de novo" para todo mundo.
// Lead que disse que vai se organizar/pagar depois: um lembrete só, sem pressa, 3 dias depois. Você entrou na
// conversa depois da cotação: o pedido é seu, sem lembrete automático.
export const MAX_LEMBRETES_DIGITAL = 2
export const HORAS_LEMBRETE = [20, 72]
export const ADIOU = /amanh[ãa]|semana que vem|m[êe]s que vem|fim do m[êe]s|vou me organizar|me organizar|quando (eu )?receber|depois (eu )?te|te (aviso|chamo|falo|mando)|vou ver|vou pensar|mais pra frente|mais tarde|ainda n[ãa]o (posso|d[áa])|sal[áa]rio|dia \d{1,2}\b/i

// Pronto para lembrar agora? (sem banco: o servidor checa depois se você escreveu na conversa)
export function lembreteDigitalAgora(p: Pick<PedidoDigital, "em" | "lembretes" | "lembreteDepois" | "lembreteParado">, ultimaEnviada: string, agora = Date.now()): 1 | 2 | null {
  const feitos = p.lembretes?.length ?? 0
  if (p.lembreteParado || feitos >= MAX_LEMBRETES_DIGITAL) return null
  if (p.lembreteDepois && agora < new Date(p.lembreteDepois).getTime()) return null
  const desde = Math.max(new Date(ultimaEnviada).getTime(), new Date(p.em).getTime(), feitos ? new Date(p.lembretes![feitos - 1].em).getTime() : 0)
  return agora - desde >= HORAS_LEMBRETE[feitos] * 3_600_000 ? (feitos + 1) as 1 | 2 : null
}

// O orçamento dentro do lembrete: o que é, a quantidade e o valor de cada caixa, com o link logo abaixo. O cliente
// vê o orçamento na própria mensagem (16/11: "não tô achando o seu orçamento", com só o link no lembrete).
export function itensDoLembrete(pedidos: Pick<PedidoDigital, "id" | "quantidade" | "medidas" | "total" | "rotulo" | "ml">[], link: (id: string) => string): string {
  return pedidos.map((p, i) => {
    const medida = `${cm(p.medidas.a)} × ${cm(p.medidas.l)} × ${cm(p.medidas.p)} cm`
    const rot = p.rotulo?.trim()
    const nome = pedidos.length > 1 ? (rot ? rot.replace(/^./, x => x.toUpperCase()) : `Caixa ${i + 1} (${medida})`) : p.ml ? `Caixinha para ${p.ml} ml (${medida})` : `Caixinha ${medida}`
    return `*${nome}* · ${p.quantidade.toLocaleString("pt-BR")} un: *${brl(p.total)}*\n${link(p.id)}`
  }).join("\n\n")
}

const semente = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
// Ordem do Felipe (26/11/2026, 9h18): follow-up automático da Digital DESLIGADO (lembrete, reenvio do orçamento e
// follow-up F1/F2/F3 genérico). Para religar (quando houver follow-up novo com os vídeos), troque para true.
export const FOLLOWUP_DIGITAL_LIGADO = false

// Lead Digital = o mesmo critério que o agente já usa (agenteAuto, retomada e envio): etiqueta "Digital" ou último
// perfil do agente "pequeno". Pedido Digital pendente (aguardando sinal) também conta. Offset não entra.
export function ehLeadDigital(
  c: { etiquetas?: string[] | null },
  perfilDoLog: string | null | undefined,
  pedido: unknown,
): boolean {
  return !!pedido || (c.etiquetas ?? []).includes("Digital") || perfilDoLog === "pequeno"
}

export function followUpDigitalBarrado(
  c: { etiquetas?: string[] | null },
  perfilDoLog: string | null | undefined,
  pedido: unknown,
  ligado: boolean = FOLLOWUP_DIGITAL_LIGADO,
): boolean {
  if (ligado) return false
  return ehLeadDigital(c, perfilDoLog, pedido)
}

// Reenvio do orçamento com os valores (quem recebeu só o link, ou a mensagem não apareceu): uma vez por pedido
export function textoReenvioDigital(nome: string | null, itens: string): string {
  const n = primeiroNome(nome)
  return `${n ? `Oi, ${n}!` : "Oi, tudo bem?"} A mensagem com o seu orçamento pode não ter aparecido direito aí no WhatsApp, então deixo aqui com os valores:\n\n${itens}\n\nArte inclusa (a gente cria pra você). No link você vê a caixa e paga o sinal de 50% pelo Pix. Qualquer dúvida, é só me chamar.`
}

// "itens": o orçamento já escrito (itensDoLembrete), com valor e link de cada caixa
export function textoLembreteDigital(p: Pick<PedidoDigital, "nome" | "quantidade" | "total" | "em"> & { jid?: string }, nivel: 1 | 2, itens: string, opts: { adiou?: boolean } = {}): string {
  const n = primeiroNome(p.nome)
  const ate = new Date(new Date(p.em).getTime() + DIAS_VALIDADE_DIGITAL * 86_400_000).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })
  const q = p.quantidade.toLocaleString("pt-BR")
  const oi = n ? `Oi, ${n}.` : "Oi, tudo bem?"
  const escolher = (xs: string[]) => xs[semente((p.jid ?? p.nome ?? "") + nivel) % xs.length]
  const corpo = `\n\n${itens}\n\nArte inclusa (a gente cria pra você). No link você vê a caixa e paga o sinal de 50% pelo Pix.`
  if (opts.adiou) return `${oi} Sem pressa, só pra você ter à mão o orçamento das caixinhas, que fica valendo até ${ate}:${corpo}`
  if (nivel === 1) return escolher([
    `${oi} Deixo aqui o orçamento das suas caixinhas pra ficar à mão:${corpo}\n\nSe quiser mudar a quantidade ou a medida, me fala.`,
    `${n ? `${n}, ` : ""}conseguiu ver o orçamento? Está aqui embaixo:${corpo}\n\nQualquer dúvida sobre a arte ou o tamanho, é só me chamar.`,
    `${oi} Passando por causa das suas caixinhas. O orçamento está aqui:${corpo}\n\nSe precisar de algum ajuste, me avisa.`,
  ])
  return escolher([
    `${oi} Consigo segurar o valor das ${q} caixinhas até ${ate}:${corpo}`,
    `${oi} Último lembrete do seu orçamento, com o valor garantido até ${ate}:${corpo}\n\nSe mudou alguma coisa, me fala que eu ajusto.`,
  ])
}

// Avanço de status pelo painel (o sinal pago vem do extrato; daí em diante, até as próximas fases, é você)
export const PROXIMO_STATUS: Partial<Record<StatusDigital, StatusDigital>> = { sinal_pago: "arte", arte: "producao", producao: "enviado" }
export const ROTULO_STATUS: Record<StatusDigital, string> = {
  aguardando_sinal: "Esperando sinal", sinal_pago: "Sinal pago", arte: "Arte", producao: "Produção", enviado: "Enviado", cancelado: "Cancelado",
}
export function mudarStatus(p: PedidoDigital, para: StatusDigital, agora = new Date()): PedidoDigital | null {
  const ok = para === "cancelado" ? p.status !== "enviado" && p.status !== "cancelado" : PROXIMO_STATUS[p.status] === para
  return ok ? { ...p, status: para, statusEm: agora.toISOString() } : null
}

// ── Arte (fase 4) ────────────────────────────────────────────────────────────
// Designer sobe a arte → vai para o cliente aprovar pela página → aprovada, vai para a Villa e o pedido entra em produção.
export const arteAtual = (p: Pick<PedidoDigital, "artes">) => (p.artes ?? []).at(-1) ?? null
export const esperandoAprovacao = (p: Pick<PedidoDigital, "status" | "artes" | "arteEnviadaEm" | "arteAprovadaEm">) =>
  p.status === "arte" && !!arteAtual(p) && !!p.arteEnviadaEm && !p.arteAprovadaEm

export function novaArte(p: PedidoDigital, a: Arte): PedidoDigital | null {
  if (!["sinal_pago", "arte"].includes(p.status)) return null
  return { ...p, artes: [...(p.artes ?? []), a].slice(-10), arteEnviadaEm: undefined, arteAprovadaEm: undefined }
}
export function marcarArteEnviada(p: PedidoDigital, agora = new Date()): PedidoDigital | null {
  if (!arteAtual(p) || !["sinal_pago", "arte"].includes(p.status)) return null
  return { ...p, status: "arte", statusEm: p.status === "arte" ? p.statusEm : agora.toISOString(), arteEnviadaEm: agora.toISOString() }
}
export function pedirAjuste(p: PedidoDigital, texto: string, agora = new Date()): PedidoDigital | null {
  if (!esperandoAprovacao(p) || !texto.trim()) return null
  return { ...p, ajustes: [...(p.ajustes ?? []), { texto: texto.trim().slice(0, 1000), em: agora.toISOString() }].slice(-20), arteEnviadaEm: undefined }
}

// Valores ainda esperando Pix (sinais e restantes): os centavos de um pedido não podem repetir em outro
const emAberto = (todos: PedidoDigital[], menos: string) => todos.filter(o => o.id !== menos).flatMap(o =>
  o.status === "aguardando_sinal" ? [o.sinal] : o.restante && !o.restantePagoEm && o.status !== "cancelado" ? [o.restante] : [])
export function restanteUnico(p: Pick<PedidoDigital, "id" | "total" | "sinal" | "frete">, todos: PedidoDigital[]): number {
  let v = Math.round((p.total - p.sinal + (p.frete ?? 0)) * 100)
  const usados = new Set(emAberto(todos, p.id).map(x => Math.round(x * 100)))
  while (usados.has(v)) v -= 1
  return v / 100
}
export function aprovarArte(p: PedidoDigital, todos: PedidoDigital[], agora = new Date()): PedidoDigital | null {
  if (!esperandoAprovacao(p)) return null
  return { ...p, status: "producao", statusEm: agora.toISOString(), arteAprovadaEm: agora.toISOString(), restante: restanteUnico(p, todos) }
}

// ── Restante e frete (fase 5) ────────────────────────────────────────────────
// O frete entra no restante; enquanto o restante não foi pago dá para mudar (o centavo único é refeito)
export function trocarFrete(p: PedidoDigital, todos: PedidoDigital[], frete: number): PedidoDigital | null {
  if (p.restantePagoEm || p.status === "cancelado" || !(frete >= 0) || frete > 2000) return null
  const n = { ...p, frete: Math.round(frete * 100) / 100 }
  return p.restante != null ? { ...n, restante: restanteUnico(n, todos) } : n
}
export function gravarEntrega(p: PedidoDigital, cep: string, endereco: string, agora = new Date()): PedidoDigital | null {
  const c = cep.replace(/\D/g, "")
  if (c.length !== 8 || endereco.trim().length < 5 || p.status === "cancelado") return null
  return { ...p, entrega: { cep: c, endereco: endereco.trim().slice(0, 300), em: agora.toISOString() } }
}
// Restante com o valor exato no extrato, depois da aprovação da arte
export function restantesPagos(pedidos: PedidoDigital[], extrato: EntradaBanco[], usadas: Set<string>): { id: string; tx: EntradaBanco }[] {
  const out: { id: string; tx: EntradaBanco }[] = []
  const ja = new Set(usadas)
  for (const p of pedidos.filter(x => x.restante && !x.restantePagoEm && x.status !== "cancelado" && x.arteAprovadaEm)) {
    const dia = new Date(new Date(p.arteAprovadaEm!).getTime() - 3 * 3_600_000).toISOString().slice(0, 10)
    const tx = extrato.find(t => t.tipo === "entrada" && !ja.has(t.id) && t.data >= dia && Math.round(t.valor * 100) === Math.round(p.restante! * 100))
    if (tx) { out.push({ id: p.id, tx }); ja.add(tx.id) }
  }
  return out
}

// ── Textos (cliente, Villa, designer, você) ──────────────────────────────────
export const textoArteParaAprovar = (p: Pick<PedidoDigital, "nome" | "ajustes">, link: string) => {
  const oi = primeiroNome(p.nome) ? `${primeiroNome(p.nome)}, ` : ""
  return (p.ajustes?.length
    ? `${oi}fiz os ajustes que você pediu. Dá uma olhada e me diz se ficou do jeito que queria:`
    : `${oi}sua arte ficou pronta. Dá uma olhada com calma e, se estiver tudo certo, é só aprovar aqui:`) + `\n${link}\n\nSe quiser mudar alguma coisa, pode pedir pelo mesmo link ou me falar aqui.`
}
export const textoArteAprovada = (p: Pick<PedidoDigital, "restante" | "entrega">, link: string) => [
  `Arte aprovada, já mandei para a produção.`,
  `Quando ficar pronto, fica o restante de *${brl(p.restante ?? 0)}* pelo Pix, antes do envio.${p.entrega ? "" : " Me deixa o CEP e o endereço de entrega no link:"}`,
  p.entrega ? null : link,
].filter(Boolean).join("\n\n")
// Material pronto: só agora o restante (com o frete) é cobrado, antes do envio
export const textoMaterialPronto = (p: Pick<PedidoDigital, "nome" | "restante" | "frete" | "entrega">, link: string) => {
  const oi = primeiroNome(p.nome) ? `${primeiroNome(p.nome)}, ` : ""
  return [
    `${oi}suas caixinhas ficaram prontas!`,
    `Falta só o restante de *${brl(p.restante ?? 0)}*${p.frete ? " (já com o frete)" : ""} pelo Pix para eu despachar.${p.entrega ? "" : " Aproveita e me deixa o CEP e o endereço de entrega:"}`,
    link,
  ].join("\n\n")
}
export const textoRestantePago = (p: Pick<PedidoDigital, "restante">) =>
  `Recebi o restante (${brl(p.restante ?? 0)}). Obrigado! Assim que sair para entrega eu te aviso aqui.`

const lam = (b?: Briefing) => b?.laminacao === "brilho" ? "laminação brilho" : "laminação fosca"
export function textoParaVilla(p: PedidoComBriefing, arte: string | null) {
  return [
    `*Arte aprovada pelo cliente · ${p.id}* · pode imprimir`,
    `${p.quantidade.toLocaleString("pt-BR")} caixas · ${cm(p.medidas.a)} × ${cm(p.medidas.l)} × ${cm(p.medidas.p)} cm (A × L × P)`,
    `Folha ${p.folhaReal ?? p.folha} · triplex 300g · ${lam(p.briefing)}`,
    arte ? `Arte aprovada: ${arte}` : null,
    `Valor da tabela: ${brl(p.custo)}`,
  ].filter(Boolean).join("\n")
}
// Para o Leandro (arte + produção): o pedido, o briefing do cliente e o link da página da arte. Nunca o valor de venda.
export function textoParaDesigner(p: PedidoComBriefing, link: string) {
  const b = p.briefing ?? {}
  return [
    p.ajustes?.length ? `*Ajuste na arte · ${p.id}*` : `*Pedido novo Enyla · ${p.id}*`,
    `${p.quantidade.toLocaleString("pt-BR")} caixas · ${cm(p.medidas.a)} × ${cm(p.medidas.l)} × ${cm(p.medidas.p)} cm (A × L × P) · folha ${p.folhaReal ?? p.folha} · triplex 300g · ${lam(b)}`,
    p.ml ? `Frasco de ${p.ml} ml${p.produto ? ` (${p.produto})` : ""}` : p.produto ? `Produto: ${p.produto}` : null,
    b.marca ? `Marca: ${b.marca}` : null,
    b.cores ? `Cores: ${b.cores}` : null,
    b.referencias ? `Referências: ${b.referencias}` : null,
    b.arquivos?.length ? `Arquivos do cliente: ${b.arquivos.length} (para baixar na página)` : null,
    p.ajustes?.length ? `\n*O que o cliente pediu para mudar:* ${p.ajustes.at(-1)!.texto}` : null,
    ``,
    `Página do pedido (briefing, arquivos e onde você sobe a arte): ${link}`,
  ].filter(x => x !== null).join("\n")
}

// ── Acerto semanal com a Villa (fase 6) ──────────────────────────────────────
// Toda segunda: o que foi para a Villa e ainda não foi acertado
export function acertoDaSemana(pedidos: PedidoDigital[]) {
  const itens = pedidos.filter(p => p.villaEnviadoEm && !p.acertadoEm && p.status !== "cancelado" && !p.teste).sort((a, b) => a.villaEnviadoEm!.localeCompare(b.villaEnviadoEm!))
  return { itens, total: itens.reduce((a, p) => a + p.custo, 0) }
}
export function textoAcerto(itens: PedidoDigital[], total: number) {
  return [
    `*Acerto da semana com a Villa* · ${itens.length} ${itens.length === 1 ? "pedido" : "pedidos"} · ${brl(total)}`,
    ...itens.map(p => `· ${p.id} · ${p.quantidade.toLocaleString("pt-BR")} caixas ${p.folha} · ${brl(p.custo)}`),
    ``,
    `Para marcar como pago, abra Digital → Acerto.`,
  ].join("\n")
}
// Semana ISO (2026-W45) para mandar o acerto uma vez por semana
export function semanaDe(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dia = x.getUTCDay() || 7
  x.setUTCDate(x.getUTCDate() + 4 - dia)
  const ini = new Date(Date.UTC(x.getUTCFullYear(), 0, 1))
  return `${x.getUTCFullYear()}-W${String(Math.ceil(((x.getTime() - ini.getTime()) / 86_400_000 + 1) / 7)).padStart(2, "0")}`
}

// Pedido de teste: R$ 20 (sinal R$ 10 + restante R$ 10; o Asaas não cobra menos de R$ 10), na sua própria conversa
export function pedidoDeTeste(pedidos: PedidoDigital[], jid: string, agora = new Date()): PedidoDigital {
  return {
    id: proximoIdDigital(pedidos), jid, nome: "Teste (você)", em: agora.toISOString(), produto: "teste", ml: 50,
    medidas: { a: 10, l: 5, p: 5 }, padrao: true, folha: "A4", quantidade: 20, faixa: 20,
    custo: 0, arte: 0, margem: 0, total: 20, sinal: 10, status: "aguardando_sinal", teste: true,
  }
}


// ── Mais de uma caixa na mesma conversa ──────────────────────────────────────
// Cada caixa vira um pedido próprio (cotação, página, sinal e produção separados), e o cliente recebe uma mensagem
// só, com cada caixa identificada e o link dela.
export type CotacaoItem = { rotulo: string; cot: Extract<Cotacao, { ok: true }>; dados: DadosPedido }
export function cotarItens(d: DadosPedido | null, regra: RegraDigital = REGRA_DIGITAL_PADRAO): { ok: true; itens: CotacaoItem[] } | { ok: false; motivo: string } | null {
  const itens = (d?.itens ?? []).filter(i => i && (i.quantidade || i.volume_ml || i.caixa_cm || i.frasco_cm))
  if (!d || itens.length < 2) return null   // uma caixa só: o caminho de sempre
  const out: CotacaoItem[] = []
  for (const [n, it] of itens.entries()) {
    const rotulo = (it.rotulo || "").trim() || `caixa ${n + 1}`
    const dados: DadosPedido = { ...d, itens: [], volume_ml: it.volume_ml, caixa_cm: it.caixa_cm, frasco_cm: it.frasco_cm, quantidade: it.quantidade }
    const cot = cotarDigital(dados, regra)
    if (!cot.ok) return { ok: false, motivo: `${rotulo}: ${cot.motivo}` }
    out.push({ rotulo, cot, dados })
  }
  return { ok: true, itens: out }
}

// Os pedidos do grupo, em sequência (ids e sinais únicos entre si e com os que já existem)
export function montarPedidosDoGrupo(pedidos: PedidoDigital[], jid: string, nome: string | null, itens: CotacaoItem[], agora = new Date()): PedidoDigital[] {
  const novos: PedidoDigital[] = []
  for (const it of itens) {
    const p = montarPedido([...novos, ...pedidos], jid, nome, it.dados, it.cot, agora)
    novos.push({ ...p, grupo: novos[0]?.id ?? p.id, rotulo: it.rotulo })
  }
  return novos
}

// Mudou alguma caixa (quantidade, medida, ou o número de caixas)? Só antes de qualquer sinal
export function mudouOGrupo(anteriores: PedidoDigital[], itens: CotacaoItem[]) {
  if (anteriores.some(p => p.status !== "aguardando_sinal")) return false
  if (anteriores.length !== itens.length) return true
  return itens.some((it, i) => mudouACotacao(anteriores[i], it.cot))
}

// Os pedidos abertos do mesmo grupo (lembrete e recotação tratam o grupo junto)
export const pedidosDoGrupo = (pedidos: PedidoDigital[] | undefined, p: Pick<PedidoDigital, "grupo" | "id">) =>
  p.grupo ? (pedidos ?? []).filter(x => x.grupo === p.grupo && x.status !== "cancelado") : (pedidos ?? []).filter(x => x.id === p.id)

const rot = (r: string) => r.charAt(0).toUpperCase() + r.slice(1)

export function textoLinkGrupo(ps: Pick<PedidoDigital, "quantidade" | "ml" | "medidas" | "padrao" | "total" | "produto" | "pedida" | "rotulo">[], links: string[]) {
  const blocos = ps.map((p, i) => [
    `*${rot(p.rotulo ?? `caixa ${i + 1}`)}*: ${p.quantidade.toLocaleString("pt-BR")} caixinhas (${cm(p.medidas.a)} × ${cm(p.medidas.l)} × ${cm(p.medidas.p)} cm): *${brl(p.total)}*`,
    p.pedida && p.pedida < p.quantidade ? `Você pediu ${p.pedida.toLocaleString("pt-BR")}: até ${p.quantidade.toLocaleString("pt-BR")} sai pelo mesmo valor, então já coloquei ${p.quantidade.toLocaleString("pt-BR")}.` : null,
    `Para ver, escolher a quantidade e pagar o sinal de 50% desta: ${links[i]}`,
  ].filter(Boolean).join("\n"))
  const padrao = ps.filter(p => p.padrao).map((p, i) => p.rotulo ?? `caixa ${i + 1}`)
  return [
    `Montei os orçamentos em impressão digital, um para cada caixa, com a *arte inclusa* (a gente cria pra você):`,
    ...blocos,
    `Cada caixa tem o seu pedido: pode fechar as duas juntas ou uma de cada vez.`.replace("as duas", ps.length === 2 ? "as duas" : "todas"),
    padrao.length ? `Usei a medida padrão de caixa para ${padrao.join(" e ")}. Se o seu frasco for diferente, me manda as medidas que eu ajusto.` : null,
  ].filter(x => x !== null).join("\n\n")
}


// ── Negociação (cliente pede desconto antes do sinal) ────────────────────────
// A IA segura a resposta, o pedido guarda o que ele pediu e você decide no painel (avisado no celular). Aprovado,
// o pedido muda de valor (sinal com centavos únicos de novo) e o cliente recebe o valor novo pelo mesmo link.
export type Negociacao = {
  em: string; texto: string                       // a mensagem dele
  pedidoTotal: number | null                      // o total que ele pediu (do valor por unidade × quantidade, se veio assim)
  antes: number                                   // o total do pedido quando ele pediu
  status: "aguardando" | "aprovada" | "recusada"
  decididaEm?: string; total?: number             // o que você aprovou
}

// Total pedido a partir do que a IA leu: total direto, ou por unidade × quantidade
export function totalPedido(c: { total?: number | null; unitario?: number | null } | null | undefined, quantidade: number): number | null {
  if (!c) return null
  if (c.total && c.total > 0) return Math.round(c.total * 100) / 100
  if (c.unitario && c.unitario > 0) return Math.round(c.unitario * quantidade * 100) / 100
  return null
}

export function registrarNegociacao(p: PedidoDigital, texto: string, pedidoTotal: number | null, agora = new Date()): PedidoDigital | null {
  if (p.status !== "aguardando_sinal") return null
  // Já esperando você com o mesmo valor: não duplica o aviso
  if (p.negociacao?.status === "aguardando" && p.negociacao.pedidoTotal === pedidoTotal) return null
  return { ...p, negociacao: { em: agora.toISOString(), texto: texto.slice(0, 500), pedidoTotal, antes: p.total, status: "aguardando" } }
}

export function aprovarNegociacao(p: PedidoDigital, todos: PedidoDigital[], total: number, agora = new Date()): PedidoDigital | null {
  if (p.status !== "aguardando_sinal" || !(total > 0) || total > p.total * 1.5) return null
  const t = Math.round(total * 100) / 100
  const abertos = todos.filter(o => o.id !== p.id && o.status === "aguardando_sinal").map(o => o.sinal)
  return {
    ...p, total: t, margem: Math.round((t - p.custo - (p.arte ?? 0)) * 100) / 100, sinal: sinalUnico(t, abertos),
    negociacao: { ...(p.negociacao ?? { em: agora.toISOString(), texto: "", pedidoTotal: null, antes: p.total }), status: "aprovada", decididaEm: agora.toISOString(), total: t },
  }
}

export function recusarNegociacao(p: PedidoDigital, agora = new Date()): PedidoDigital | null {
  if (!p.negociacao || p.negociacao.status !== "aguardando") return null
  return { ...p, negociacao: { ...p.negociacao, status: "recusada", decididaEm: agora.toISOString() } }
}

export const textoNegociacaoAprovada = (p: Pick<PedidoDigital, "nome" | "quantidade" | "total" | "sinal">, link: string) => {
  const n = primeiroNome(p.nome)
  return `${n ? `${n}, ` : ""}consegui sim! As ${p.quantidade.toLocaleString("pt-BR")} caixinhas ficam por *${brl(p.total)}* (${brl(p.total / p.quantidade)} a unidade).\n\nJá atualizei o seu pedido: o sinal de 50% fica *${brl(p.sinal)}*, pelo mesmo link:\n${link}`
}
export const textoNegociacaoRecusada = (p: Pick<PedidoDigital, "nome" | "quantidade" | "total">, link: string) => {
  const n = primeiroNome(p.nome)
  return `${n ? `${n}, ` : ""}olhei aqui com carinho, mas nessa quantidade esse já é o melhor valor que consigo: *${brl(p.total)}* pelas ${p.quantidade.toLocaleString("pt-BR")} caixinhas, com a arte inclusa. Se fizer sentido pra você, é só seguir pelo link:\n${link}`
}

// O cliente trouxe dado novo depois da nossa última mensagem (número, foto, arquivo, áudio)? Só aí recota o digital:
// pergunta sem dado ("quanto tempo me entregam?") é respondida, e o orçamento em aberto fica como está.
export function trouxeDadosNovos(mensagens: { from_me: boolean; corpo?: string | null; tipo: string }[]): boolean {
  const ultimaNossa = mensagens.map(m => m.from_me).lastIndexOf(true)
  return mensagens.slice(ultimaNossa + 1).some(m => !m.from_me && (/\d/.test(m.corpo ?? "") || /image|document|audio|ptt/i.test(m.tipo)))
}
