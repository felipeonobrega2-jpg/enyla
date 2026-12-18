// Travas do atendimento: rodam DEPOIS da IA e ANTES de qualquer envio. Compartilhadas entre canais (WhatsApp agora,
// Instagram depois, issue #300). Não mexem no tom nem no prompt do atendente: só olham o texto pronto e o destino.
//
//   1. Assinatura / "sou o Felipe" / "aqui é o Felipe" e contato pessoal do Felipe (ou mandar o cliente falar com ele):
//      não envia e cria pendência na fila da equipe.
//   2. Offset não é cotado pela IA: nenhum R$ em lead de Offset. Preço de outro serviço só se estiver na tabela do sistema.
//   3. Valor de cobrança ou saldo só sai se bater ao centavo com o a receber do pedido/lote no sistema.
//   4. Bloqueio duro por nome, telefone ou handle: Jacauna, Alan/Alanno Nóbrega (Jerograf) e Terceiriza. Nunca recebem
//      nada, em canal nenhum (vale para qualquer envio, inclusive o do Aprovo e das ordens diretas).
//   5. "Não quero receber" e descarte (lista de exclusão do Prospector) valem para todos os canais.
//
// As funções puras não leem banco; `travasAntesDoEnvio` e `contatoBloqueadoAgora` são os empacotadores de servidor.
import { conferirValores, valoresDoTexto, type PedidoReceber } from "./aprovoDesligado"
import { valoresEmReais } from "./agenteLeads"

export type Canal = "whatsapp" | "instagram" | (string & {})

export type Bloqueio = {
  codigo: "contato_bloqueado" | "assina_como_felipe" | "contato_pessoal" | "preco_offset" | "preco_fora_da_tabela" | "valor_divergente" | "excluido"
  motivo: string
  /** Bloqueio duro: nada sai, em nenhum caminho, e não vira pendência (não há o que a equipe decidir). */
  duro: boolean
  /** Cria pendência na fila da equipe. */
  pendencia: boolean
}

// ── Contatos que nunca recebem nada ───────────────────────────────────────────
// Nome: casa sem acento, sem espaço e sem pontuação ("Alan Nóbrega", "alanno.nobrega", "@terceiriza_oficial").
// Telefones e handles exatos ficam em `contatosBloqueados` no AppConfig (o Felipe preenche; não há número nenhum no código).
const NOMES_BLOQUEADOS: { rotulo: string; padrao: RegExp }[] = [
  { rotulo: "Jacauna", padrao: /jacauna/ },
  { rotulo: "Alan/Alanno Nóbrega (Jerograf)", padrao: /alan+o?nobrega/ },
  { rotulo: "Terceiriza", padrao: /terceiriza/ },
]
/** Telefones (só dígitos) e handles bloqueados que já são conhecidos; mais entram pelo AppConfig `contatosBloqueados`. */
export const TELEFONES_BLOQUEADOS: string[] = []
export const HANDLES_BLOQUEADOS: string[] = []
export type ListaBloqueada = { telefones?: string[]; handles?: string[]; nomes?: string[] }

const compacto = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "")
// Compara pelos 8 últimos dígitos: ignora 55, DDD e o 9 a mais
const mesmoTelefone = (a: string, b: string) => a.length >= 8 && b.length >= 8 && a.slice(-8) === b.slice(-8)
const limparHandle = (h: string) => compacto(h.replace(/^https?:\/\/(www\.)?(instagram\.com|wa\.me)\//i, "").replace(/^@/, "").split(/[/?]/)[0])

export type DestinoDoEnvio = { nome?: string | null; telefone?: string | null; jid?: string | null; handle?: string | null }

/** O destino é um dos contatos que nunca recebem nada? Devolve o rótulo, ou null. */
export function contatoBloqueado(d: DestinoDoEnvio, extra: ListaBloqueada = {}): string | null {
  const nomes = [d.nome, d.handle].map(compacto).filter(Boolean)
  for (const n of NOMES_BLOQUEADOS) if (nomes.some(x => n.padrao.test(x))) return n.rotulo
  for (const extraNome of extra.nomes ?? []) { const k = compacto(extraNome); if (k && nomes.some(x => x.includes(k))) return extraNome }
  const fones = [d.telefone, d.jid?.endsWith("@s.whatsapp.net") ? d.jid.split("@")[0] : null].map(soDigitos).filter(Boolean)
  for (const t of [...TELEFONES_BLOQUEADOS, ...(extra.telefones ?? [])].map(soDigitos).filter(Boolean)) if (fones.some(f => mesmoTelefone(f, t))) return `telefone final ${t.slice(-4)}`
  const handle = d.handle ? limparHandle(d.handle) : ""
  if (handle) for (const h of [...HANDLES_BLOQUEADOS, ...(extra.handles ?? [])].map(limparHandle)) if (h && h === handle) return `handle @${h}`
  return null
}

// ── Texto que fala como o Felipe, ou passa o contato dele ─────────────────────
// Pega também "Aqui é o Luiz Felipe": o tom é o do Felipe, mas ninguém assina como ele.
const SOU_FELIPE = /\b(?:eu\s+sou|sou|aqui\s+(?:[ée]|e)|meu\s+nome\s+(?:[ée]|e)|quem\s+fala\s+(?:[ée]|e)|fala\s+o)\s+(?:o\s+|a\s+)?(?:luiz\s+)?felipe\b/i
const ASSINATURA = /^[\s\-–—~*_]*(?:(?:att|atenciosamente|abra[çc]os?|valeu|obrigado|at\.)\W{0,3}\s*)?felipe[\s.!*_,]*$/i
const ASSINATURA_NO_FIM = /[\-–—~]\s*felipe[\s.!*_]*$/i
const FALE_COM_FELIPE = /\b(?:fal[ae]|chama|chame|procura|procure|liga|ligue|manda\s+(?:mensagem|msg)|mande\s+(?:mensagem|msg)|entre\s+em\s+contato|contat[ae])\b[^.!?\n]{0,40}\bfelipe\b/i
const CONTATO_DO_FELIPE = /\b(?:whats(?:app)?|zap|telefone|n[úu]mero|celular|contato|instagram|e-?mail)\s+(?:pessoal\s+)?(?:d[oe]|dele)\s+(?:o\s+)?felipe\b|\bfelipe\b[^.!?\n]{0,30}\b(?:whats(?:app)?|celular|n[úu]mero\s+pessoal)\b/i
// Telefone no texto (com ou sem DDD, +55, wa.me): qualquer um vira pendência. A equipe decide se era o da empresa.
const TELEFONE = /(?<!\d)(?:\+?55[\s.-]?)?\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}(?!\d)/

// Frase de apresentação da saudação aprovada ("Aqui é o Luiz Felipe, da Jerograf / ENYLA"), só no começo do texto.
// Ordem do Felipe (15/12/2026): o nome fica na saudação. Vale também quando a IA gera a saudação (resposta atrasada).
const APRESENTACAO_APROVADA = /^\s*(?:(?:oi|ol[áa]|e\s+a[ií]|bom\s+dia|boa\s+tarde|boa\s+noite)\b[^.!?\n]{0,25}[.!?,]?\s*(?:(?:desculp[ae]|perd[aã]o)[^.!?\n]{0,60}[.!?]+\s*)?)?\baqui\s+(?:[ée]|e)\s+(?:o\s+)?(?:luiz\s+)?felipe\s*,?\s*(?:d[aeo]\s+)?(?:jerograf|enyla)(?:\s*\/\s*(?:jerograf|enyla))?/i
export function assinaComoFelipe(texto: string, o: { abertura?: boolean } = {}): boolean {
  // Abertura (primeira mensagem sem IA): o Felipe mandou manter o nome (15/12/2026); fora dela a trava vale
  // (menos a frase de apresentação da saudação aprovada, que não segura nem quando a IA a escreve)
  const sem = texto.replace(APRESENTACAO_APROVADA, "")
  if (!o.abertura && SOU_FELIPE.test(sem)) return true
  const linhas = texto.split(/\n/).map(l => l.trim()).filter(Boolean)
  return linhas.slice(-2).some(l => ASSINATURA.test(l)) || ASSINATURA_NO_FIM.test(texto.trim())
}
export function passaContatoDoFelipe(texto: string, o: { telefonesLiberados?: string[] } = {}): boolean {
  if (FALE_COM_FELIPE.test(texto) || CONTATO_DO_FELIPE.test(texto)) return true
  const m = texto.match(new RegExp(TELEFONE.source, "g")) ?? []
  const liberados = (o.telefonesLiberados ?? []).map(soDigitos).filter(Boolean)
  return m.some(t => !liberados.some(l => mesmoTelefone(soDigitos(t), l)))
}

// ── Preço e valor ─────────────────────────────────────────────────────────────
export type EntradaTravas = {
  texto: string
  canal?: Canal
  destino?: DestinoDoEnvio
  /** Lead de Offset: o Offset não é cotado pela IA, nenhum R$. */
  offset?: boolean
  /** Valores em R$ (como em valoresEmReais: "1000", "0,85") que a tabela do sistema permite. Ausente = não confere tabela. */
  precosPermitidos?: Iterable<string>
  /** O a receber de cada pedido/lote no sistema. Ausente com valor de saldo no texto = não dá para conferir = segura. */
  pedidosAReceber?: PedidoReceber[]
  cliente?: string
  pedido?: string
  /** Cobrança: todo valor do texto é saldo. */
  todosSaoSaldo?: boolean
  /** Já está na lista de exclusão (pediu para não receber ou descartado). */
  excluido?: boolean
  listaBloqueada?: ListaBloqueada
  telefonesLiberados?: string[]
  /** Primeira mensagem (saudação de abertura): a trava SOU_FELIPE não vale, as demais sim. */
  abertura?: boolean
}

/** Primeira trava que segura o envio, na ordem de gravidade, ou null se pode seguir. Pura. */
export function avaliarTravas(e: EntradaTravas): Bloqueio | null {
  const bloqueado = e.destino ? contatoBloqueado(e.destino, e.listaBloqueada) : null
  if (bloqueado) return { codigo: "contato_bloqueado", motivo: `contato bloqueado (${bloqueado}): nunca recebe mensagem`, duro: true, pendencia: false }
  if (e.excluido) return { codigo: "excluido", motivo: "pediu para não receber ou foi descartado (lista de exclusão, vale em todos os canais)", duro: true, pendencia: false }
  const texto = e.texto ?? ""
  if (assinaComoFelipe(texto, { abertura: e.abertura })) return { codigo: "assina_como_felipe", motivo: "o texto assina ou se apresenta como o Felipe", duro: false, pendencia: true }
  if (passaContatoDoFelipe(texto, { telefonesLiberados: e.telefonesLiberados })) return { codigo: "contato_pessoal", motivo: "o texto passa um telefone ou manda o cliente falar com o Felipe", duro: false, pendencia: true }

  const valores = valoresDoTexto(texto)
  const ehOffset = e.offset || (/\boffset\b/i.test(texto) && valores.length > 0)
  if (ehOffset && (valores.length || valoresEmReais(texto).length)) return { codigo: "preco_offset", motivo: "preço de Offset: o Offset não é cotado pela IA", duro: false, pendencia: true }

  const saldo = valores.filter(v => e.todosSaoSaldo || v.saldo)
  if (saldo.length) {
    if (!e.pedidosAReceber) return { codigo: "valor_divergente", motivo: "valor de cobrança ou saldo sem como conferir o a receber no sistema", duro: false, pendencia: true }
    const c = conferirValores(texto, e.pedidosAReceber, { cliente: e.cliente, pedido: e.pedido, todosSaoSaldo: e.todosSaoSaldo })
    if (!c.ok) return { codigo: "valor_divergente", motivo: c.motivo, duro: false, pendencia: true }
  }
  if (e.precosPermitidos) {
    const ok = new Set(e.precosPermitidos)
    const saldoTrechos = new Set(saldo.map(v => v.trecho))
    const outros = valores.filter(v => !saldoTrechos.has(v.trecho)).flatMap(v => valoresEmReais(v.trecho))
    const fora = outros.filter(v => !ok.has(v))
    if (fora.length) return { codigo: "preco_fora_da_tabela", motivo: `preço fora da tabela do sistema (R$ ${fora.join(", ")})`, duro: false, pendencia: true }
  }
  return null
}

export const textoDaPendencia = (b: Bloqueio, o: { canal?: Canal; nome?: string | null; texto: string }) =>
  `Segurei a resposta de ${o.nome ?? "um contato"} (${o.canal ?? "whatsapp"}): ${b.motivo}.\n\nIa mandar:\n${o.texto.trim().slice(0, 1500)}`

// ── Servidor ──────────────────────────────────────────────────────────────────
/** Lista extra de bloqueio (AppConfig `contatosBloqueados`). Erro de leitura = só a lista do código. */
export async function listaBloqueadaDoConfig(): Promise<ListaBloqueada> {
  try {
    const { lerCampos } = await import("./configAtomica")
    const c = await lerCampos<{ contatosBloqueados?: ListaBloqueada }>(["contatosBloqueados"])
    return c.contatosBloqueados ?? {}
  } catch { return {} }
}

/** Bloqueio duro de contato, para a porta de saída de qualquer envio. Devolve o motivo ou null. */
export async function contatoBloqueadoAgora(d: DestinoDoEnvio): Promise<string | null> {
  const rotulo = contatoBloqueado(d, await listaBloqueadaDoConfig())
  return rotulo ? `contato bloqueado (${rotulo}): nunca recebe mensagem` : null
}

/** O destino está na lista de exclusão (opt-out ou descartado), em qualquer canal? Só lê. */
export async function excluidoEmQualquerCanal(jid: string | null | undefined): Promise<boolean> {
  if (!jid) return false
  try {
    const { prospectoDoJid } = await import("./prospectorTrava")
    const { prospectoExcluido } = await import("./ordemProspecto")
    const p = await prospectoDoJid(jid)
    return !!p && prospectoExcluido(p)
  } catch { return false }
}

/** Pendência na fila da equipe (lista "Depende de você"). Mesmo texto e contato = mesma pendência (não duplica). */
export async function criarPendenciaDaTrava(b: Bloqueio, o: { canal?: Canal; nome?: string | null; jid?: string | null; texto: string }): Promise<void> {
  const { supabase } = await import("./supabase")
  const { COLECAO_TAREFA } = await import("./tarefaFelipe")
  let h = 5381
  for (const ch of `${o.jid ?? o.nome}|${b.codigo}|${o.texto}`) h = ((h << 5) + h + ch.charCodeAt(0)) | 0
  const id = `trava-${(h >>> 0).toString(36)}`
  const { data: ja } = await supabase.from("dados_sistema").select("id").eq("colecao", COLECAO_TAREFA).eq("id", id).maybeSingle()
  if (ja) return
  const tarefa = {
    id, titulo: `Resposta segurada: ${o.nome ?? "contato"} (${b.codigo.replace(/_/g, " ")})`.slice(0, 140),
    detalhe: textoDaPendencia(b, o), prazo: null, por: "cco", pedidoPor: "Travas do atendimento", em: new Date().toISOString(),
  }
  await supabase.from("dados_sistema").insert({ colecao: COLECAO_TAREFA, id, dados: tarefa, v: 1, atualizado_em: tarefa.em })
}

/**
 * Tudo junto, para depois da IA e antes do envio: lê o que falta (exclusão, a receber, lista extra), avalia e, se a trava
 * pede, cria a pendência. Devolve o bloqueio (o envio NÃO acontece) ou null.
 */
export async function travasAntesDoEnvio(e: Omit<EntradaTravas, "excluido" | "listaBloqueada" | "pedidosAReceber"> & { jid?: string | null; nome?: string | null }): Promise<Bloqueio | null> {
  const lista = await listaBloqueadaDoConfig()
  const destino = { nome: e.nome, jid: e.jid, ...e.destino }
  let b = avaliarTravas({ ...e, destino, listaBloqueada: lista })
  if (!b || b.codigo === "valor_divergente") {
    // só agora o que custa leitura: exclusão e a receber
    const excluido = await excluidoEmQualquerCanal(e.jid)
    let pedidosAReceber: PedidoReceber[] | undefined
    if (valoresDoTexto(e.texto).some(v => e.todosSaoSaldo || v.saldo)) {
      try { pedidosAReceber = await (await import("./financeiroExterno")).aReceberDosPedidos() } catch { pedidosAReceber = undefined }
    }
    b = avaliarTravas({ ...e, destino, listaBloqueada: lista, excluido, pedidosAReceber })
  }
  if (b?.pendencia) await criarPendenciaDaTrava(b, { canal: e.canal, nome: e.nome, jid: e.jid, texto: e.texto }).catch(() => null)
  return b
}
