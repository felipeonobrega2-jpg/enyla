import { lerConfigLinha } from "../../lib/configAtomica"
import { NextRequest, NextResponse } from "next/server"
import { marcarProntoDigital, lerPedido, gravarPedido, linkPedido, linkAcompanhamento, linkDesigner, mandarArte, mandarParaVilla, avisarDesigner, avisarDesignerMedidas, conversaDoPedido, ContatosDigital } from "@/app/lib/digitalServidor"
import { seuNumero, enviar } from "@/app/lib/agenteAuto"
import { pedidoDeTeste, textoLinkPedido, opcoesDoPedido, trocarQuantidade, trocarMedidas, fmtMedidas, aprovarNegociacao, recusarNegociacao, textoNegociacaoAprovada, textoNegociacaoRecusada } from "@/app/lib/digital"
import { supabase } from "@/app/lib/supabase"
import { mudarStatus, trocarFrete, restanteUnico, arteAtual, acertoDaSemana, PedidoComBriefing, StatusDigital, DIAS_VALIDADE_DIGITAL } from "@/app/lib/digital"
import { mudarConfig } from "@/app/lib/configAtomica"
import { lerSugestoes, decidirSugestao } from "@/app/lib/arteAprovadaServidor"
import { auth } from "@/auth"
import { prazoDoPedido } from "@/app/lib/digitalPrazo"
import { gravarDigitalExterno } from "@/app/lib/gravarDigitalExterno"
import { estornarReceitasPendentesDigital } from "@/app/lib/digitalCancelado"

type Dados = { pedidosDigitais?: PedidoComBriefing[]; digitalContatos?: ContatosDigital; digital?: import("@/app/lib/precoDigital").RegraDigital & { prazoPadraoDiasUteis?: number | null } }

// Painel do braço digital (rota protegida pelo login): os pedidos dos últimos 45 dias com o link e o que o cliente fez
export async function GET() {
  const { data } = await lerConfigLinha()
  const d = (data?.data ?? {}) as Dados
  const todos = d.pedidosDigitais ?? []
  const desde = Date.now() - 45 * 86_400_000
  const pedidos = todos.filter(p => new Date(p.em).getTime() >= desde || (p.villaEnviadoEm && !p.acertadoEm)).map(p => ({
    id: p.id, jid: p.jid, nome: p.nome, em: p.em, ml: p.ml, medidas: p.medidas, padrao: p.padrao, folha: p.folha,
    quantidade: p.quantidade, total: p.total, sinal: p.sinal, custo: p.custo, arte: p.arte, margem: p.margem,
    status: p.status, sinalPagoEm: p.sinalPagoEm ?? null, statusEm: p.statusEm ?? null,
    vistoEm: p.vistoEm ?? null, ultimaVista: p.ultimaVista ?? null, vistas: p.vistas ?? 0, lembretes: p.lembretes ?? [],
    briefing: p.briefing ? { marca: p.briefing.marca ?? "", cores: p.briefing.cores ?? "", referencias: p.briefing.referencias ?? "", laminacao: p.briefing.laminacao ?? "fosca", arquivos: (p.briefing.arquivos ?? []).length } : null,
    teste: !!p.teste,
    vence: new Date(new Date(p.em).getTime() + DIAS_VALIDADE_DIGITAL * 86_400_000).toISOString(),
    link: linkPedido(p.id), linkAcompanhamento: linkAcompanhamento(p.id), linkDesigner: linkDesigner(p.id),
    opcoes: p.status === "aguardando_sinal" ? opcoesDoPedido(p, d.digital) : [],
    arteAtual: arteAtual(p), versoes: (p.artes ?? []).length, arteEnviadaEm: p.arteEnviadaEm ?? null, arteAprovadaEm: p.arteAprovadaEm ?? null,
    ajustes: p.ajustes ?? [], designerAvisadoEm: p.designerAvisadoEm ?? null, villaEnviadoEm: p.villaEnviadoEm ?? null,
    frete: p.frete ?? null, restante: p.restante ?? null, restantePagoEm: p.restantePagoEm ?? null, prontoEm: p.prontoEm ?? null, entrega: p.entrega ?? null, acertadoEm: p.acertadoEm ?? null,
    situacaoArte: p.situacaoArte ?? null, prazoEntrega: p.prazoEntregaEm ?? null, edicaoAcomp: p.edicaoAcomp ?? null, edicoesAcomp: p.edicoesAcomp ?? [], prazoCalculado: prazoDoPedido(p, d.digital?.prazoPadraoDiasUteis).texto,
    negociacao: p.negociacao ?? null, termosAceitosEm: p.termos?.em ?? null,
  }))
  const acerto = acertoDaSemana(todos)
  const sug = await lerSugestoes(todos)
  const pedidosComSugestao = pedidos.map(p => ({ ...p, sugestaoArte: sug.find(x => x.pedido === p.id) ?? null }))
  return NextResponse.json({ pedidos: pedidosComSugestao, contatos: d.digitalContatos ?? {}, acerto: { ids: acerto.itens.map(p => p.id), total: acerto.total } })
}

// POST { id, status } avança ou cancela · { id, acao } frete, arte, Villa, designer · { acertar: ids } · { contatos }
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { teste?: boolean; id?: string; status?: StatusDigital; acao?: string; frete?: number; quantidade?: number; enviar?: boolean; acertar?: string[]; contatos?: ContatosDigital; decisao?: "aprovar" | "recusar" | "eu" | "confirmar" | "descartar"; total?: number; a?: number; l?: number; p?: number; salvar?: boolean; avisarCliente?: boolean }

  // Pedido de teste: na sua conversa com você mesmo, com o link do pedido
  if (b.teste) {
    const num = await seuNumero()
    if (!num) return NextResponse.json({ erro: "Não achei o seu número no WhatsApp conectado." }, { status: 400 })
    const jid = `${num}@s.whatsapp.net`
    let novo: PedidoComBriefing | null = null
    await mudarConfig(d => { const todos = (d as Dados).pedidosDigitais ?? []; novo = pedidoDeTeste(todos, jid) as PedidoComBriefing; return { pedidosDigitais: [...todos, novo] } })
    const p = novo as unknown as PedidoComBriefing
    await enviar({ jid, nome: "Você", telefone: num, etiquetas: null, status_lead: null }, `*Teste* · ${textoLinkPedido(p, linkPedido(p.id))}`).catch(() => null)
    return NextResponse.json({ ok: true, id: p.id, link: linkPedido(p.id), linkDesigner: linkDesigner(p.id) })
  }
  if (b.contatos) {
    const num = (s?: string) => (s ?? "").replace(/\D/g, "").slice(0, 15)
    const c: ContatosDigital = { villa: num(b.contatos.villa), designer: num(b.contatos.designer), designerNome: (b.contatos.designerNome ?? "").trim().slice(0, 60) }
    await mudarConfig(() => ({ digitalContatos: c }))
    return NextResponse.json({ ok: true, contatos: c })
  }
  // Sugestão de "arte aprovada" (cliente aprovou no WhatsApp): só o clique de uma pessoa muda o pedido
  if (b.acao === "arteSugestao") {
    if (!b.id || (b.decisao !== "confirmar" && b.decisao !== "descartar")) return NextResponse.json({ erro: "Faltou o pedido ou a decisão." }, { status: 400 })
    if (!(await auth().catch(() => null))) return NextResponse.json({ erro: "Entre no sistema para decidir." }, { status: 401 })
    const { data } = await lerConfigLinha()
    const r = await decidirSugestao(((data?.data ?? {}) as Dados).pedidosDigitais ?? [], b.id, b.decisao, "Painel (login do sistema)")
    return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: r.erro }, { status: 400 })
  }
  // Painel: situação da arte e prazo de entrega (só esses dois campos, com quem/quando/motivo). Nada é enviado ao cliente.
  if (b.acao === "acomp") {
    if (!(await auth().catch(() => null))) return NextResponse.json({ erro: "Entre no sistema para gravar." }, { status: 401 })
    const r = await gravarDigitalExterno("Painel (login do sistema)", b as unknown as Record<string, unknown>)
    return r.ok ? NextResponse.json({ ok: true, id: r.id, situacaoArte: r.situacaoArte, prazoEntrega: r.prazoEntrega }) : NextResponse.json({ erro: r.erro }, { status: r.status })
  }
  if (b.acertar?.length) {
    const ids = new Set(b.acertar)
    const em = new Date().toISOString()
    await mudarConfig(d => ({ pedidosDigitais: ((d as Dados).pedidosDigitais ?? []).map(p => ids.has(p.id) && p.villaEnviadoEm && !p.acertadoEm ? { ...p, acertadoEm: em } : p) }))
    return NextResponse.json({ ok: true })
  }

  if (!b.id) return NextResponse.json({ erro: "Faltou o pedido." }, { status: 400 })
  const { pedido, cfg } = await lerPedido(b.id)
  if (!pedido) return NextResponse.json({ erro: "Pedido não encontrado." }, { status: 404 })

  if (b.acao === "frete") {
    const novo = await gravarPedido(b.id, (p, todos) => trocarFrete(p, todos, Number(b.frete)) as PedidoComBriefing | null)
    return novo ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Não dá para mudar o frete agora (restante já pago?)." }, { status: 400 })
  }
  // Você muda a quantidade (antes do sinal) e, se quiser, o cliente recebe o orçamento novo com o link
  if (b.acao === "quantidade") {
    const novo = await gravarPedido(b.id, (p, todos) => trocarQuantidade(todos, p, Number(b.quantidade), cfg.digital) as PedidoComBriefing | null)
    if (!novo) return NextResponse.json({ erro: "Não dá para mudar a quantidade (sinal já pago, ou quantidade fora da tabela)." }, { status: 400 })
    if (b.enviar) {
      const c = await conversaDoPedido(novo.jid)
      const env = c ? await enviar(c, textoLinkPedido(novo, linkPedido(novo.id)), undefined, { essencial: true }) : { ids: [], erro: "conversa não encontrada" }
      if (!env.ids.length) return NextResponse.json({ erro: `Quantidade mudou, mas a mensagem não saiu (${env.erro ?? "erro"}). Mande o link à mão.` }, { status: 502 })
    }
    return NextResponse.json({ ok: true })
  }
  // Negociação: aprova um valor (o pedido muda e o cliente recebe o valor novo pelo mesmo link), recusa (o cliente
  // recebe que esse já é o melhor valor) ou "eu" (você responde na conversa; só tira do painel)
  if (b.acao === "negociacao") {
    if (b.decisao === "aprovar") {
      const novo = await gravarPedido(b.id, (p, todos) => aprovarNegociacao(p, todos, Number(b.total)) as PedidoComBriefing | null)
      if (!novo) return NextResponse.json({ erro: "Não deu para mudar o valor (sinal já pago ou valor inválido)." }, { status: 400 })
      const c = await conversaDoPedido(novo.jid)
      const env = c ? await enviar(c, textoNegociacaoAprovada(novo, linkPedido(novo.id)), undefined, { essencial: true }) : { ids: [], erro: "conversa não encontrada" }
      return env.ids.length ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: `Valor mudou, mas a mensagem não saiu (${env.erro ?? "erro"}). Avise o cliente à mão.` }, { status: 502 })
    }
    const novo = await gravarPedido(b.id, p => recusarNegociacao(p) as PedidoComBriefing | null)
    if (!novo) return NextResponse.json({ erro: "Essa negociação já foi decidida." }, { status: 400 })
    if (b.decisao === "recusar") {
      const c = await conversaDoPedido(novo.jid)
      const env = c ? await enviar(c, textoNegociacaoRecusada(novo, linkPedido(novo.id)), undefined, { essencial: true }) : { ids: [], erro: "conversa não encontrada" }
      if (!env.ids.length) return NextResponse.json({ erro: `A mensagem não saiu (${env.erro ?? "erro"}). Responda à mão.` }, { status: 502 })
    }
    return NextResponse.json({ ok: true })
  }
  // Medidas novas: "previa" só calcula; "salvar" grava, avisa o Leandro (se já passou do sinal) e, se pedir, o cliente
  if (b.acao === "medidas") {
    const m = { a: Number(b.a), l: Number(b.l), p: Number(b.p) }
    const todos = (cfg.pedidosDigitais ?? []) as PedidoComBriefing[]
    const t = trocarMedidas(todos, pedido, m, cfg.digital)
    if (!t.ok) return NextResponse.json({ erro: t.motivo }, { status: 400 })
    if (!b.salvar) return NextResponse.json({ ok: true, previa: { medidas: t.pedido.medidas, folha: t.pedido.folha, total: t.pedido.total, antes: t.antes.total, restante: t.pedido.total - (pedido.status === "aguardando_sinal" ? t.pedido.sinal : pedido.sinal), sinalPago: pedido.status !== "aguardando_sinal" } })
    const novo = await gravarPedido(b.id, (p, ts) => { const r = trocarMedidas(ts, p, m, cfg.digital); return r.ok ? r.pedido as PedidoComBriefing : null })
    if (!novo) return NextResponse.json({ erro: "Não deu para mudar as medidas agora." }, { status: 400 })
    const leandro = novo.status === "aguardando_sinal" ? null : await avisarDesignerMedidas(cfg, novo, t.antes.medidas).catch(() => false)
    let cliente: boolean | null = null
    if (b.avisarCliente) {
      const c = await conversaDoPedido(novo.jid)
      const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
      const mudouValor = Math.round(novo.total * 100) !== Math.round(t.antes.total * 100)
      const texto = novo.status === "aguardando_sinal"
        ? textoLinkPedido(novo, linkPedido(novo.id))
        : `Atualizei as medidas da sua caixa para *${fmtMedidas(novo.medidas)} cm* (altura × largura × profundidade).${mudouValor ? ` Com essa medida o pedido fica em *${brl(novo.total)}*: o sinal que você já pagou continua valendo e muda só o restante, que fica ${brl(novo.total - novo.sinal)}.` : " O valor não muda."}

O pedido está aqui: ${linkPedido(novo.id)}`
      const env = c ? await enviar(c, texto, undefined, { essencial: true }) : { ids: [] }
      cliente = env.ids.length > 0
    }
    return NextResponse.json({ ok: true, leandro, cliente })
  }
  if (b.acao === "mandarArte") {
    const r = await mandarArte(b.id)
    return r.erro ? NextResponse.json({ erro: r.erro }, { status: 400 }) : NextResponse.json({ ok: true })
  }
  // Material pronto: libera o restante na página do cliente e avisa ele (WhatsApp pelo sistema; o e-mail sai pelo vigia)
  if (b.acao === "pronto") {
    const r = await marcarProntoDigital(b.id)
    return r.erro ? NextResponse.json({ erro: r.erro }, { status: 400 }) : NextResponse.json({ ok: true, ...(r.aviso ? { aviso: r.aviso } : {}) })
  }
  if (b.acao === "villa") {
    if (!pedido.arteAprovadaEm) return NextResponse.json({ erro: "A arte ainda não foi aprovada." }, { status: 400 })
    await mandarParaVilla(cfg, pedido)
    return NextResponse.json({ ok: true })
  }
  if (b.acao === "designer") {
    const ok = await avisarDesigner(cfg, pedido)
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Cadastre o WhatsApp da designer em Contatos." }, { status: 400 })
  }

  if (!b.status) return NextResponse.json({ erro: "Faltou o status." }, { status: 400 })
  // Arte → produção pelo painel = o cliente aprovou com você (no WhatsApp): o restante é calculado igual
  const novo = await gravarPedido(b.id, (p, todos) => {
    const n = mudarStatus(p, b.status!) as PedidoComBriefing | null
    if (!n || n.status !== "producao" || n.restante != null) return n
    return { ...n, arteAprovadaEm: n.arteAprovadaEm ?? new Date().toISOString(), restante: restanteUnico(n, todos) }
  })
  if (!novo) return NextResponse.json({ erro: "Esse status não vem agora." }, { status: 400 })
  if (novo.status === "cancelado") await estornarReceitasPendentesDigital(novo.id).catch(e => console.error("estorno digital cancelado:", e))
  return NextResponse.json({ ok: true, status: novo.status })
}
