// Travas compartilhadas do atendimento (WhatsApp agora; Instagram depois, #300). Rodam DEPOIS da IA e ANTES de qualquer envio.
// Parte pura: sem banco e sem rede (o que depende de leitura entra por `ContextoTravas`; ver travasAtendimentoServidor.ts).
// Quem fala com o cliente é a "equipe ENYLA": nunca o Felipe em primeira pessoa, nunca o contato pessoal dele.
import { valoresDoTexto, conferirValores, type PedidoReceber } from "./aprovoDesligado"
import { pediuParaNaoReceber } from "./atendenteParceiro"
import { chaveTelefone } from "./prospectorEnvio"

export type Canal = "whatsapp" | "instagram"
export type TravaId = "contato_bloqueado" | "exclusao" | "felipe" | "offset_preco" | "preco_tabela" | "saldo"

export type ContatoBloqueado = { nome?: string; telefone?: string; handle?: string }

// Bloqueio duro por nome. Telefone e handle vêm da configuração (`contatosBloqueados` no AppConfig), nunca escritos aqui.
const NOMES_BLOQUEADOS: RegExp[] = [/jacauna/, /\bala+nn?o?\b.*\bnobrega\b/, /\bnobrega\b.*\bala+nn?o?\b/, /terceiriza/]

export type ContextoTravas = {
  canal: Canal
  nome?: string | null                // nome do contato na conversa
  telefone?: string | null            // telefone ou jid do WhatsApp
  handle?: string | null              // @ do Instagram
  contatosBloqueados?: ContatoBloqueado[]
  excluido?: boolean                  // está na lista de exclusão (opt_out/descartado), em qualquer canal
  mensagensDoCliente?: string[]       // o que o cliente escreveu (para "não quero receber")
  ehOffset?: boolean                  // lead de Offset: a IA não cota
  precosPermitidos?: string[]         // valores em R$ da tabela do sistema (os do filtro), como "0,85" ou "500"
  pedidos?: PedidoReceber[]           // a receber do sistema, para conferir saldo e cobrança ao centavo
  cliente?: string | null
}

export type ResultadoTrava = { ok: true } | { ok: false; trava: TravaId; motivo: string; duro: boolean }

const sem = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
const soHandle = (s: string | null | undefined) => sem(s).replace(/^@+/, "").replace(/[^a-z0-9._]/g, "")
const centavosDe = (v: string) => { const [i, d = ""] = v.replace(/\./g, "").split(","); return Number(i) * 100 + Number(d.padEnd(2, "0").slice(0, 2)) }

// ── 1. Contato bloqueado (nunca recebe nada, em canal nenhum) ───────────────────────────────────────────────────────
export function contatoBloqueado(c: Pick<ContextoTravas, "nome" | "telefone" | "handle" | "contatosBloqueados">): string | null {
  const nome = sem(c.nome)
  if (nome && NOMES_BLOQUEADOS.some(r => r.test(nome))) return "contato bloqueado por nome"
  const tel = chaveTelefone((c.telefone ?? "").split("@")[0]), h = soHandle(c.handle)
  for (const b of c.contatosBloqueados ?? []) {
    if (b.nome && nome && nome.includes(sem(b.nome))) return "contato bloqueado por nome"
    if (b.telefone && tel.length >= 10 && chaveTelefone(b.telefone) === tel) return "contato bloqueado por telefone"
    if (b.handle && h && soHandle(b.handle) === h) return "contato bloqueado por handle"
  }
  if (h && NOMES_BLOQUEADOS.some(r => r.test(h.replace(/[._]/g, " ")))) return "contato bloqueado por handle"
  return null
}

// ── 2. Texto que fala ou assina como Felipe, ou manda falar com ele ───────────────────────────────────────────────────
const APRESENTA = /\b(sou|aqui (e|eh)|meu nome (e|eh)|me chamo|fala,?|oi,?|ola,?)\s+(o\s+|a\s+)?felipe\b|\bfelipe (aqui|da enyla|da jerograf|falando)\b|\bfelipe,? (gerente|diretor|dono|socio)/
const CONTATO = /\b(fal(a|e|ar|ando)|conversa(r)?|chama(r)?|ligu?e|ligar|procur(a|e|ar)|mand(a|e|ar)|escrev(a|e|er)|entr(a|e|ar) em contato)\b[^.!?\n]{0,25}?\b(com\s+(o\s+)?|o\s+|pro\s+|para\s+o\s+|ao\s+)felipe\b|\b(numero|telefone|whats(app)?|zap|celular|contato|e-?mail|instagram|insta)\s+(pessoal\s+)?(do|dele,? o)\s+felipe\b|\bfelipe\b[^.!?\n]{0,30}\b(pessoal|particular)\b|\bpessoal\b[^.!?\n]{0,15}\bfelipe\b/
const ASSINATURA = /^[\s\-–—~*_>]*(abra[cç]os?|att|atenciosamente|um abraco|valeu|obrigado|obrigada)?[\s.,:!\-–—~*_]*felipe(\s+[a-z]+){0,2}[\s.!*_]*$/

export function falaComoFelipe(texto: string): string | null {
  const t = sem(texto)
  if (APRESENTA.test(t)) return "se apresenta como Felipe"
  const linhas = t.split(/\n/).map(l => l.trim()).filter(Boolean)
  if (linhas.length && ASSINATURA.test(linhas[linhas.length - 1])) return "assina como Felipe"
  if (CONTATO.test(t)) return "passa o contato do Felipe ou manda falar com ele"
  return null
}

// ── 3. Preços ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// Valores citados que NÃO são saldo/cobrança (esses vão para a conferência do saldo)
function precosDoTexto(texto: string): number[] {
  const out = valoresDoTexto(texto).filter(v => !v.saldo).map(v => v.centavos)
  for (const m of texto.matchAll(/\b(\d+,\d{2})\s*centavos/gi)) out.push(centavosDe(m[1]))
  return out
}

export function conferirPreco(texto: string, c: Pick<ContextoTravas, "ehOffset" | "precosPermitidos">): ResultadoTrava {
  const precos = precosDoTexto(texto)
  if (!precos.length) return { ok: true }
  if (c.ehOffset) return { ok: false, trava: "offset_preco", motivo: "Offset não é cotado pela IA: a resposta citava preço", duro: false }
  const tabela = new Set((c.precosPermitidos ?? []).map(centavosDe))
  const fora = precos.filter(p => !tabela.has(p))
  if (fora.length) return { ok: false, trava: "preco_tabela", motivo: `preço fora da tabela do sistema (R$ ${fora.map(p => (p / 100).toFixed(2).replace(".", ",")).join(", ")})`, duro: false }
  return { ok: true }
}

// ── Todas, na ordem. A primeira que barra decide. ─────────────────────────────────────────────────────────────────────────
export function conferirAtendimento(texto: string, c: ContextoTravas): ResultadoTrava {
  const b = contatoBloqueado(c)
  if (b) return { ok: false, trava: "contato_bloqueado", motivo: b, duro: true }
  if (c.excluido || (c.mensagensDoCliente ?? []).some(pediuParaNaoReceber))
    return { ok: false, trava: "exclusao", motivo: "contato na lista de exclusão (não quer receber ou descartado)", duro: true }
  const f = falaComoFelipe(texto)
  if (f) return { ok: false, trava: "felipe", motivo: `a resposta ${f}`, duro: true }
  const p = conferirPreco(texto, c)
  if (!p.ok) return p
  const s = conferirValores(texto, c.pedidos ?? [], { cliente: c.cliente ?? c.nome ?? undefined })
  if (!s.ok) return { ok: false, trava: "saldo", motivo: s.motivo, duro: false }
  return { ok: true }
}

// Aplica ao resultado da IA: se barrou, a resposta não sai (fica vazia) e vira pendência da equipe (alerta "decisao_sua").
// Contato bloqueado e exclusão não geram pendência: simplesmente não se fala com eles.
export function aplicarTravas<T extends { resposta: string; alerta: string; motivo_alerta: string; pode_enviar_sozinho: boolean }>(a: T, c: ContextoTravas): { r: T; trava: ResultadoTrava } {
  const trava: ResultadoTrava = a.resposta?.trim() ? conferirAtendimento(a.resposta, c) : { ok: true }
  if (trava.ok) return { r: a, trava }
  const silencio = trava.trava === "contato_bloqueado" || trava.trava === "exclusao"
  return { trava, r: { ...a, resposta: "", pode_enviar_sozinho: false, alerta: silencio ? "nenhum" : "decisao_sua", motivo_alerta: `Trava (${trava.trava}): ${trava.motivo}. Nada foi enviado${silencio ? "." : "; a equipe revisa."}` } }
}
