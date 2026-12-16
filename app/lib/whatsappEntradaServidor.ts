// Lê do banco e da Evolution os sinais da entrada do WhatsApp e grava a leitura em AppConfig.whatsappEntrada
// (o Vigia chama a cada 5 min). Só leitura de conexão e mensagens: não envia a cliente, não mexe na instância.
import { supabase } from "./supabase"
import { mudarConfig } from "./configAtomica"
import { lerEntrada, type LeituraEntrada } from "./entradaWhatsApp"

export async function atualizarEntrada(cfg: { whatsappConexao?: { estado?: string; em?: string }; whatsappEntrada?: LeituraEntrada }, agora = new Date()): Promise<LeituraEntrada> {
  const { evo } = await import("./evolution")
  const st = await evo<{ instance?: { state?: string } }>("/instance/connectionState/{i}")
  // Evolution inalcançável: vale o último rótulo gravado pelo webhook
  const estado = st.ok ? st.corpo?.instance?.state ?? null : cfg.whatsappConexao?.estado ?? null
  const con = cfg.whatsappConexao
  const t = agora.getTime()

  const { data: ult } = await supabase.from("whatsapp_mensagens").select("criado_em").eq("from_me", false).not("jid", "like", "%@g.us")
    .order("criado_em", { ascending: false }).limit(1).maybeSingle()
  // Atraso = criado_em (gravada) − ts (enviada), nas mensagens de lead gravadas na última hora
  const { data: rec } = await supabase.from("whatsapp_mensagens").select("ts, criado_em").eq("from_me", false).not("jid", "like", "%@g.us")
    .gte("criado_em", new Date(t - 3600_000).toISOString()).order("criado_em", { ascending: false }).limit(50)
  const atrasos = (rec ?? []).map(m => (new Date(m.criado_em as string).getTime() - new Date(m.ts as string).getTime()) / 60_000).filter(n => isFinite(n))
  const { data: env } = await supabase.from("whatsapp_mensagens").select("id").eq("from_me", true)
    .gte("criado_em", new Date(t - 30 * 60_000).toISOString()).limit(1)

  const l = lerEntrada({
    agora: t, estado, foraDesde: con?.estado && con.estado !== "open" ? con.em : estado !== "open" && estado ? agora.toISOString() : null,
    ultimaGravadaEm: (ult?.criado_em as string | null) ?? null, atrasoMin: atrasos.length ? Math.max(...atrasos) : null, saiuRecente: !!env?.length,
  })
  // Só grava quando a situação ou o texto mudam (evita escrita a cada 5 min)
  const a = cfg.whatsappEntrada
  if (!a || a.situacao !== l.situacao || a.texto !== l.texto || t - new Date(a.em).getTime() > 30 * 60_000)
    await mudarConfig(() => ({ whatsappEntrada: l })).catch(() => null)
  return l
}
