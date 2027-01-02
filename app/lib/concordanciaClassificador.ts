// Concordância do classificador novo (Haiku) com as classificações já gravadas (`classificacao_guardada`, feitas pelo
// modelo anterior). Parte pura do script scripts/concordancia-classificador.mts: não lê banco nem chama a IA.
// Só números e id anônimo: nunca nome, telefone nem trecho da conversa.

import type { Classificacao } from "./classificarLead"

export const CONCORDANCIA_MINIMA = 95   // % de perfil igual; abaixo disso não se junta o PR (issue #410)

export type Par = { id: string; gravada: Pick<Classificacao, "perfil">; nova: Pick<Classificacao, "perfil"> | null }

export function concordancia(pares: Par[]) {
  const comparadas = pares.filter(p => p.nova)
  const iguais = comparadas.filter(p => p.nova!.perfil === p.gravada.perfil).length
  const pct = comparadas.length ? Math.round(1000 * iguais / comparadas.length) / 10 : null
  return {
    total: pares.length, comparadas: comparadas.length, falhas: pares.length - comparadas.length, iguais, pct,
    aprovado: pct != null && pct >= CONCORDANCIA_MINIMA,
    divergencias: comparadas.filter(p => p.nova!.perfil !== p.gravada.perfil).map(p => ({ id: p.id, gravada: p.gravada.perfil, nova: p.nova!.perfil })),
  }
}
