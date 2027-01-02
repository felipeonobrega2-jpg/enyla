// Roda o classificador NOVO (modeloDe("classificador"), Haiku) contra as últimas classificações gravadas
// (whatsapp_conversas.classificacao_guardada) e reporta a % de concordância do perfil. Só leitura: só SELECT, não grava,
// não muda etiqueta, não envia mensagem. Gasta IA de verdade (origem "teste-classificador"): --limite=N (padrão 100).
//
// Uso (raiz do repositório, SUPABASE_URL e SUPABASE_SERVICE_KEY no .env.local):
//   npx esbuild scripts/concordancia-classificador.mts --bundle --platform=node --format=esm --packages=external --outfile=/tmp/concordancia.mjs
//   node --env-file=.env.local /tmp/concordancia.mjs --limite=100
// Sai com código 1 se a concordância ficar abaixo de 95% (não juntar o PR nesse caso).

import { randomBytes } from "node:crypto"
import { supabase } from "../app/lib/supabase"
import { lerConfigLinha } from "../app/lib/configAtomica"
import { clienteClaude, modeloDe } from "../app/lib/claude"
import { filtroDoAgente } from "../app/lib/agenteLeads"
import { conhecimentoNoPrompt } from "../app/lib/agenteAprende"
import { conversaParaIA, mensagensParaIA, pedidoClassificador, validarClassificacao, type Classificacao } from "../app/lib/classificarLead"
import type { Cfg } from "../app/lib/classificarLeadServidor"
import { concordancia, CONCORDANCIA_MINIMA, type Par } from "../app/lib/concordanciaClassificador"
import { idAnonimo } from "../app/lib/compararClassificador"

const limite = Number(process.argv.find(a => a.startsWith("--limite="))?.split("=")[1] ?? 100)

async function main() {
  const { data } = await lerConfigLinha()
  const cfg = (data?.data ?? {}) as Cfg
  if (!cfg.apiKey) throw new Error("Sem chave da API nas configurações")
  const { data: convs } = await supabase.from("whatsapp_conversas").select("jid, nome, classificacao_guardada")
    .not("classificacao_guardada", "is", null).order("ultima_classificacao_at", { ascending: false }).limit(limite)
  const cliente = clienteClaude(cfg.apiKey, "teste-classificador")
  const ensinado = conhecimentoNoPrompt((cfg.conhecimentoAgente ?? []).filter(i => i.id.startsWith("felipe-")))
  const sal = randomBytes(8).toString("hex")
  const pares: Par[] = []
  for (const c of (convs ?? []) as { jid: string; nome: string | null; classificacao_guardada: { c?: Classificacao } }[]) {
    const gravada = c.classificacao_guardada?.c
    if (!gravada?.perfil) continue
    const { data: msgs } = await supabase.from("whatsapp_mensagens").select("from_me, corpo, tipo, ts").eq("jid", c.jid).order("ts", { ascending: false }).limit(300)
    const ms = mensagensParaIA(((msgs ?? []) as { from_me: boolean; corpo: string | null; tipo: string; ts: string }[]).reverse())
    let nova: Classificacao | null = null
    try {
      const r = await cliente.beta.messages.create(pedidoClassificador({ modelo: modeloDe("classificador"), nome: c.nome, texto: conversaParaIA(ms), filtro: filtroDoAgente(cfg), ensinado }))
      nova = validarClassificacao(JSON.parse(r.content.flatMap(b => b.type === "text" ? [b.text] : []).join("")) as Classificacao, ms.filter(m => !m.from_me).map(m => m.corpo ?? ""))
    } catch { nova = null }
    pares.push({ id: idAnonimo(c.jid, sal), gravada, nova })
  }
  const r = concordancia(pares)
  console.log(`Modelo: ${modeloDe("classificador")} · comparadas ${r.comparadas}/${r.total} · falhas ${r.falhas}`)
  console.log(`Concordância do perfil: ${r.pct ?? "—"}% (${r.iguais}/${r.comparadas}) · mínimo ${CONCORDANCIA_MINIMA}% · ${r.aprovado ? "APROVADO" : "REPROVADO: não juntar"}`)
  for (const d of r.divergencias) console.log(`  ${d.id}: gravada ${d.gravada} → nova ${d.nova}`)
  process.exit(r.aprovado ? 0 : 1)
}
main().catch(e => { console.error(String(e).slice(0, 300)); process.exit(1) })
