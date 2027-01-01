import { reservarTratada } from "@/app/lib/registroAgente"
import { NextRequest, NextResponse, after } from "next/server"
import { transcreverPendentes } from "@/app/lib/transcricao"
import { registrarConexao, registrarRecibos, registrarContatos } from "@/app/lib/whatsappEventos"
import { gravarLote, WaMessage, deveIgnorar, extractBody } from "@/app/lib/whatsappDados"
import { supabase } from "@/app/lib/supabase"
import { agendarResposta, talvezFollowUps, talvezRetomarParados } from "@/app/lib/agenteAuto"
import { talvezAprender } from "@/app/lib/agenteAprende"
import { talvezReativar } from "@/app/lib/reativacaoServidor"
import { talvezRelatorio } from "@/app/lib/marketingServidor"
import { conferirSinais, talvezAcertoSemanal, talvezCorrigirDigital, talvezAjustePontual } from "@/app/lib/digitalServidor"
import { talvezAdicionarIdeias, talvezCadastrarSubcategorias, talvezAdicionarGastosFixos } from "@/app/lib/ideiasServidor"
import { talvezConferirMeta } from "@/app/lib/metaSaldoServidor"
import { talvezTesteAbertura } from "@/app/lib/aberturaABServidor"
import { marcarOrigemPelaFrase, talvezMarcarOrigens, gravarReferral } from "@/app/lib/origensWhatsappServidor"
import { extrairReferral } from "@/app/lib/referralAnuncio"
import { talvezAvisarGastos } from "@/app/lib/gastosServidor"
import { talvezCampanhaDigital } from "@/app/lib/campanhaDigitalServidor"
import { talvezPedirMedida } from "@/app/lib/pedirMedidaServidor"
import { talvezResumoDoDia } from "@/app/lib/animarServidor"
import { talvezMoverRegistroAntigo } from "@/app/lib/agenteAuto"
import { talvezClassificarLeads, talvezAvisarMqlEsperando } from "@/app/lib/classificarLeadServidor"
import { talvezAvisarOrcamentoAtrasando } from "@/app/lib/hojeServidor"

// Espera do modo automático (o lead termina de digitar) + resposta da IA + envio.
// 120s: a Campanha digital v2 confere até 100 da fila pelas travas, não só os 25 primeiros.
export const maxDuration = 120

let ultimaRodada = 0

// ── Handler principal ─────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // ── Validação de token (query param — Evolution API global webhook não suporta headers customizados)
  const token = req.nextUrl.searchParams.get("token")
  if (!token || token !== process.env.WHATSAPP_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body  = await req.json()
    const event = body.event as string
    // Tarefas periódicas pegam carona nos eventos, mas no máximo 1 vez por minuto (por instância) e só em mensagem
    // nova ou mudança de conexão. Antes rodavam em todo evento (inclusive cada "lida"/"entregue"), e cada uma lê a
    // configuração inteira: com muito volume isso sufocava o banco (12/11: leitura simples levando 20-120 s).
    // 19/11: "1 vez por minuto por instância" não bastava: com muito lead a Vercel abre várias instâncias e cada uma
    // rodava as ~25 tarefas (cada uma lendo o AppConfig de 600 KB). Agora é 1 vez a cada 5 min no sistema todo
    // (trava na tabela leve agente_tratadas, uma linha por janela de 5 min).
    if ((event === "messages.upsert" || event === "connection.update") && Date.now() - ultimaRodada > 60_000
      && (ultimaRodada = Date.now()) && await reservarTratada(`carona:${Math.floor(Date.now() / 300_000)}`).catch(() => false) !== false) {
      // Follow-ups do agente de leads pegam carona nos eventos (no máximo uma rodada a cada 10 min)
      after(() => import("@/app/lib/agendador").then(m => m.marcarRotina("carona", "ok")).catch(() => null))
      after(() => talvezFollowUps().catch(e => console.error("[agente follow-up]", e)))
      // Lead que respondeu enquanto você estava na conversa e ficou sem resposta: o agente retoma
      after(() => talvezRetomarParados(req.nextUrl.origin).catch(e => console.error("[agente retoma]", e)))
      after(() => talvezAprender().catch(e => console.error("[agente aprende]", e)))
      after(() => talvezReativar().catch(e => console.error("[reativação]", e)))
      after(() => talvezRelatorio(req.nextUrl.origin).catch(e => console.error("[marketing]", e)))
      // Braço digital: confere no extrato os sinais esperando Pix (no máximo a cada 5 min; só se há pedido esperando)
      after(() => conferirSinais().then(() => undefined).catch(e => console.error("[digital]", e)))
      after(() => talvezAdicionarIdeias().catch(e => console.error("[ideias]", e)))
      after(() => talvezCadastrarSubcategorias().catch(e => console.error("[subcategorias]", e)))
      after(() => talvezAdicionarGastosFixos().catch(e => console.error("[gastos fixos]", e)))
      // Crédito dos anúncios na Meta (no máximo 1 vez por hora): avisa no celular antes de parar
      after(() => talvezConferirMeta().catch(e => console.error("[meta saldo]", e)))
      after(() => talvezAcertoSemanal().catch(e => console.error("[digital acerto]", e)))
      after(() => talvezCorrigirDigital().catch(e => console.error("[digital custo]", e)))
      after(() => talvezAjustePontual().catch(e => console.error("[digital ajuste]", e)))
      after(() => talvezCampanhaDigital().catch(e => console.error("[campanha digital]", e)))
      after(() => talvezPedirMedida().catch(e => console.error("[pedir medida]", e)))
      after(() => talvezResumoDoDia().catch(e => console.error("[resumo do dia]", e)))
      after(() => talvezMoverRegistroAntigo().catch(e => console.error("[registro do agente]", e)))
      after(() => talvezClassificarLeads().catch(e => console.error("[classificar leads]", e)))
      after(() => talvezAvisarMqlEsperando().catch(e => console.error("[mql esperando]", e)))
      // Bom negócio com tudo para orçar esperando demais (no máximo a cada 15 min)
      after(() => talvezAvisarOrcamentoAtrasando().catch(e => console.error("[orçamento atrasando]", e)))
      after(() => talvezTesteAbertura().catch(e => console.error("[abertura A/B]", e)))
      // Leads do anúncio: conversas recentes sem origem são marcadas pela frase do anúncio (no máximo a cada 30 min)
      after(() => talvezMarcarOrigens().then(() => undefined).catch(e => console.error("[origens]", e)))
      // Gastos: aviso no seu WhatsApp quando IA ou anúncios estão para acabar (confere no máximo a cada 30 min)
      after(() => talvezAvisarGastos().catch(e => console.error("[gastos]", e)))

    }

    // ── messages.upsert — mensagem nova em tempo real
    if (event === "messages.upsert") {
      const data = body.data as WaMessage
      const novas = new Set<string>()
      await gravarLote([data], { contarNaoLidas: true, novas })
      // Mensagem atrasada (a Evolution entregou depois): se o agente já respondeu depois do horário dela, marca para revisão
      if (data?.key?.id && data.key.remoteJid && novas.has(data.key.id) && !data.key.fromMe && !deveIgnorar(data.key.remoteJid))
        after(() => import("@/app/lib/entradaCompleta").then(m => m.conferirAtrasadas([{ id: data.key.id, jid: data.key.remoteJid!, fromMe: false, ts: new Date((Number(data.messageTimestamp) || Date.now() / 1000) * 1000).toISOString() }])).catch(e => console.error("[atrasadas]", e)))
      // Clique no anúncio (o WhatsApp marca a primeira mensagem): grava o referral exato (id do anúncio, link, título,
      // ctwa_clid) e resolve conjunto e campanha pela leitura da Meta. Só leitura; não muda o Atendente nem envia nada.
      const referral = extrairReferral(data)
      if (data?.key?.id && novas.has(data.key.id) && !data.key.fromMe && (referral || /externalAdReply|conversionSource|"ctwa/i.test(JSON.stringify(data)))) {
        const { data: salva } = await supabase.from("whatsapp_mensagens").select("jid, ts").eq("id", data.key.id).maybeSingle()
        if (salva?.jid) {
          await supabase.from("whatsapp_conversas").update({ campanha: JSON.stringify({ canal: "anuncio", entrada: new Date().toISOString() }) }).eq("jid", salva.jid).is("campanha", null)
          if (referral) after(() => gravarReferral(salva.jid, referral, salva.ts).catch(e => console.error("[referral]", e)))
        }
      }
      // Frase pronta do anúncio (o jeito que quase sempre identifica o lead): marca na hora
      else if (data?.key?.id && novas.has(data.key.id) && !data.key.fromMe && !deveIgnorar(data.key.remoteJid ?? "")) {
        const { data: salva } = await supabase.from("whatsapp_mensagens").select("jid, ts").eq("id", data.key.id).maybeSingle()
        if (salva?.jid) await marcarOrigemPelaFrase(salva.jid, extractBody(data).corpo, salva.ts).catch(() => null)
      }
      // Assistente do Felipe: mensagem dele no chat "você mesmo" (só a digitada no celular; os avisos do sistema não)
      // (com o WhatsApp institucional: também a mensagem que chega do número pessoal dele, agenteAuto.avisoNumero)
      if (data?.key?.id && novas.has(data.key.id) && !/^3EB0/i.test(data.key.id) && !deveIgnorar(data.key.remoteJid ?? ""))
        after(() => import("@/app/lib/assistente").then(m => m.talvezAssistente(data.key.id, data.key.remoteJid ?? "", !!data.key.fromMe, extractBody(data).tipo)).catch(e => console.error("[assistente]", e)))
      // Digital: aprovação clara da arte pelo cliente grava arteAprovadaEm na hora (só a não ambígua; sem mensagem, sem mudar etapa)
      if (data?.key?.id && novas.has(data.key.id) && !data.key.fromMe && !deveIgnorar(data.key.remoteJid ?? "") && extractBody(data).tipo === "text")
        after(() => import("@/app/lib/arteAprovadaServidor").then(m => m.gravarAprovacaoDoChat(data.key.remoteJid ?? "", extractBody(data).corpo)).catch(e => console.error("[arte aprovada]", e)))
      // Áudio novo: transcreve depois de responder ao Evolution (não atrasa o recebimento)
      if (data?.message?.audioMessage && data.key?.id) after(() => transcreverPendentes({ ids: [data.key.id] }).catch(() => {}))
      // Agente de leads no modo automático (desligado por padrão; ele mesmo confere as travas)
      if (data?.key?.id && novas.has(data.key.id) && !data.key.fromMe && !deveIgnorar(data.key.remoteJid ?? "") && ["text", "audio", "image", "video", "document"].includes(extractBody(data).tipo)) after(() => agendarResposta(data.key.id, req.nextUrl.origin).catch(e => console.error("[agente]", e)))
      return NextResponse.json({ ok: true })
    }

    // ── messages.set — histórico em lote entregue na conexão inicial da instância
    //    O Evolution dispara este evento ao sincronizar chats do dispositivo.
    //    Caveat: o WhatsApp Web entrega tipicamente os últimos 3 meses de histórico,
    //    não o histórico completo de todos os tempos.
    if (event === "messages.set") {
      // A payload pode vir como array direto ou dentro de { messages: [] }
      const rawData = body.data
      const msgs: WaMessage[] = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.messages)
          ? rawData.messages
          : []

      // Em lote (histórico não conta como "não lida")
      const novasSet = new Set<string>()
      const processed = await gravarLote(msgs, { novas: novasSet })
      const atrasadas = msgs.filter(m => m?.key?.id && m.key.remoteJid && novasSet.has(m.key.id) && !m.key.fromMe && !deveIgnorar(m.key.remoteJid))
        .map(m => ({ id: m.key.id, jid: m.key.remoteJid, fromMe: false, ts: new Date((Number(m.messageTimestamp) || Date.now() / 1000) * 1000).toISOString() }))
      if (atrasadas.length) after(() => import("@/app/lib/entradaCompleta").then(m => m.conferirAtrasadas(atrasadas)).catch(e => console.error("[atrasadas]", e)))
      // Histórico: se a 1ª mensagem do lead veio com referral e ainda não há adId, grava anúncio e conjunto
      const comReferral = msgs.filter(m => m?.key?.id && novasSet.has(m.key.id) && !m.key.fromMe && extrairReferral(m))
      if (comReferral.length) after(() => (async () => {
        for (const m of comReferral) {
          const ref = extrairReferral(m)
          if (!ref || !m.key?.id) continue
          const { data: salva } = await supabase.from("whatsapp_mensagens").select("jid, ts").eq("id", m.key.id).maybeSingle()
          if (salva?.jid) await gravarReferral(salva.jid, ref, salva.ts).catch(e => console.error("[referral]", e))
        }
      })().catch(e => console.error("[referral histórico]", e)))
      return NextResponse.json({ ok: true, processed })
    }

    // ── connection.update — o número conectou ou caiu (Painel avisa)
    if (event === "connection.update") {
      const estado = (body.data?.state ?? body.data?.connection) as string | undefined
      const motivo = Number(body.data?.statusReason ?? body.data?.lastDisconnect?.error?.output?.statusCode ?? 0) || null
      if (estado) await registrarConexao(estado, motivo)
      return NextResponse.json({ ok: true })
    }

    // ── messages.update — entregue / lida
    if (event === "messages.update") {
      await registrarRecibos(Array.isArray(body.data) ? body.data : [body.data]).catch(() => {})
      return NextResponse.json({ ok: true })
    }

    // ── contacts.upsert / contacts.update — nomes dos contatos
    if (event === "contacts.upsert" || event === "contacts.update") {
      await registrarContatos(Array.isArray(body.data) ? body.data : [body.data]).catch(() => {})
      return NextResponse.json({ ok: true })
    }

    // Outros eventos ignorados silenciosamente
    return NextResponse.json({ ok: true })

  } catch (e) {
    console.error("[whatsapp/webhook]", e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
