import { lerConfigLinha } from "../../lib/configAtomica"
import { NextRequest, NextResponse } from "next/server"
import { supabase } from "@/app/lib/supabase"
import { mudarConfig } from "@/app/lib/configAtomica"
import { gastosAtuais } from "@/app/lib/gastosServidor"
import { pendencias } from "@/app/lib/pendenciasDono"
import { bancosConectados } from "@/app/lib/bancosConectados"
import { lerContasOpeni, openiConfigurada } from "@/app/lib/openi"
import { tarefasParaLista, marcarTarefa } from "@/app/lib/tarefaFelipe"
import { dispensadasVigentes, chaveDono, separar } from "@/app/lib/pendenciaDispensada"

// "Depende de você" (rota protegida pelo login): o que está parado esperando conta, chave, arquivo ou decisão sua
type Dados = {
  pendenciasDono?: Record<string, string>; digitalContatos?: { villa?: string; designer?: string }; midiaAgente?: { tipo: string; ativo?: boolean }[]
  metaTokenExpiry?: string | number; metaTokenTipo?: string; gastosCfg?: { recargaIA?: { em: string } | null }; pluggy?: { itens?: unknown[] }
}

export async function GET() {
  const { data } = await lerConfigLinha()
  const d = (data?.data ?? {}) as Dados
  const g = await gastosAtuais().catch(() => null)
  const exp = d.metaTokenExpiry ? new Date(typeof d.metaTokenExpiry === "number" && d.metaTokenExpiry < 1e12 ? d.metaTokenExpiry * 1000 : d.metaTokenExpiry) : null
  const lista = pendencias({
    env: { asaas: !!process.env.ASAAS_API_KEY, lalamoveProducao: process.env.LALAMOVE_AMBIENTE === "producao", cronSecret: !!process.env.CRON_SECRET },
    bancosConectados: bancosConectados(d as Parameters<typeof bancosConectados>[0], lerContasOpeni(), { pluggy: !!(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET), openi: openiConfigurada() }),
    metaSaldo: g?.meta?.restante ?? null, metaDiasRestantes: g?.meta?.diasRestantes ?? null,
    metaTokenExpira: exp && !isNaN(exp.getTime()) ? exp.toISOString() : null, metaTokenTipo: d.metaTokenTipo ?? null,
    iaRecargaEm: d.gastosCfg?.recargaIA?.em ?? null, iaDiasRestantes: g?.ia?.diasRestantes ?? null,
    designer: !!d.digitalContatos?.designer, villa: !!d.digitalContatos?.villa,
    videos: (d.midiaAgente ?? []).filter(m => m.tipo === "video" && m.ativo !== false).length,
    feitos: d.pendenciasDono ?? {},
  })
  // Dispensadas com motivo saem da lista (nada é apagado; ver /api/pendencias/dispensadas)
  lista.push(...await tarefasParaLista())   // tarefas que os diretores puseram para o Felipe
  const { visiveis } = separar(lista, p => chaveDono(p.id), await dispensadasVigentes())
  return NextResponse.json({ pendencias: visiveis.map(p => ({ ...p, chave: chaveDono(p.id) })) })
}

// POST { id, feito } marca (ou desmarca) um item manual
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { id?: string; feito?: boolean }
  if (!b.id) return NextResponse.json({ erro: "Faltou o item." }, { status: 400 })
  if (await marcarTarefa(b.id, !!b.feito)) return GET()   // tarefa de diretor: mora em dados_sistema
  await mudarConfig(d => {
    const f = { ...((d as Dados).pendenciasDono ?? {}) }
    if (b.feito) f[b.id!] = new Date().toISOString(); else delete f[b.id!]
    return { pendenciasDono: f }
  })
  return GET()
}
