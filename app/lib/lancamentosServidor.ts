// Leitura completa do livro (LancamentoFinanceiro) no servidor.
// O Supabase devolve no máximo 1.000 linhas por consulta: sem paginar, o corte é silencioso.
// Só leitura. Se uma página falhar, lança o erro: nunca devolve a lista parcial como se fosse a completa.
import type { LancamentoFinanceiro } from "@/app/types"

export const TAMANHO_PAGINA = 1000

type Resposta = { data: unknown[] | null; error: { message: string } | null }
// Construtor de consulta do Supabase (só o que o helper usa); `filtros` devolve a mesma consulta com .eq/.neq/.is/.gte/.lte...
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Consulta = any
export type ClienteLivro = { from: (tabela: string) => { select: (colunas: string) => Consulta } }

export type OpcoesLivro = {
  /** Colunas do select (padrão "*"). */
  colunas?: string
  /** Filtros aplicados em CADA página (neq, is, gte, lte, like...). */
  filtros?: (q: Consulta) => Consulta
  /** Só para teste: cliente no lugar do Supabase real. */
  cliente?: ClienteLivro
}

export async function lerTodosLancamentos<T = LancamentoFinanceiro>(opcoes: OpcoesLivro = {}): Promise<T[]> {
  const cliente = opcoes.cliente ?? (await import("./supabase")).supabase as unknown as ClienteLivro
  const todos: T[] = []
  for (let de = 0; ; de += TAMANHO_PAGINA) {
    let q = cliente.from("LancamentoFinanceiro").select(opcoes.colunas ?? "*")
    if (opcoes.filtros) q = opcoes.filtros(q)
    // Ordem estável (vencimento + id): sem ela o range pode repetir ou pular linha entre páginas
    const { data, error } = (await q.order("dataVencimento", { ascending: false }).order("id").range(de, de + TAMANHO_PAGINA - 1)) as Resposta
    if (error) throw new Error(`Falha ao ler o livro financeiro (linhas ${de} a ${de + TAMANHO_PAGINA - 1}): ${error.message}`)
    const pagina = (data ?? []) as T[]
    todos.push(...pagina)
    if (pagina.length < TAMANHO_PAGINA) break
  }
  return todos
}
