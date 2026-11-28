// Leituras que as travas do atendimento precisam (só no servidor): contatos bloqueados da configuração, lista de exclusão
// do Prospector (opt_out/descartado, vale para todos os canais) e o a receber dos pedidos. Só leitura.
import { lerCampos } from "./configAtomica"
import { aplicarTravas, type Canal, type ContatoBloqueado, type ContextoTravas } from "./travasAtendimento"
import { valoresDoTexto } from "./aprovoDesligado"
import { prospectoDoJid } from "./prospectorTrava"
import { prospectoExcluido } from "./ordemProspecto"
import { valoresEmReais } from "./agenteLeads"

type Resposta = { resposta: string; alerta: string; motivo_alerta: string; pode_enviar_sozinho: boolean }

export async function travasDoAtendimento<T extends Resposta>(a: T, o: { canal?: Canal; jid?: string | null; handle?: string | null; nome?: string | null; telefone?: string | null; ehOffset?: boolean; precosDoFiltro?: string[]; mensagensDoCliente?: string[] }) {
  const cfg = await lerCampos<{ contatosBloqueados?: ContatoBloqueado[] }>(["contatosBloqueados"]).catch(() => ({} as { contatosBloqueados?: ContatoBloqueado[] }))
  const p = o.jid ? await prospectoDoJid(o.jid).catch(() => null) : null
  let pedidos: ContextoTravas["pedidos"]
  // Se o texto fala de saldo, lê o a receber na hora; se não conseguir ler, a lista vazia faz a trava barrar (nada de valor sem conferir)
  if (a.resposta && valoresDoTexto(a.resposta).some(v => v.saldo)) {
    try { pedidos = await (await import("./financeiroExterno")).aReceberDosPedidos() } catch { pedidos = [] }
  }
  return aplicarTravas(a, {
    canal: o.canal ?? "whatsapp", nome: o.nome, telefone: o.telefone ?? o.jid, handle: o.handle,
    contatosBloqueados: cfg.contatosBloqueados, excluido: !!p && prospectoExcluido(p),
    mensagensDoCliente: o.mensagensDoCliente, ehOffset: o.ehOffset, precosPermitidos: o.precosDoFiltro, pedidos,
  })
}

export const precosDoFiltroTexto = (filtro: string): string[] => valoresEmReais(filtro)
