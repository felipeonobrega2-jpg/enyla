// Quantos bancos conectados e NÃO históricos existem, somando Pluggy e Openi. Alimenta a pendência "Banco conectado".
// Puro: quem chama passa a config, as contas da Openi e o que há de chave na Vercel (nada é lido de process.env aqui).
import { itensAtivosPluggy, contaHistorica } from "./banco"
import type { ContaOpeni } from "./openi"

type Cfg = Parameters<typeof itensAtivosPluggy>[0] & { contas?: { id: string; banco: string; ativa?: boolean }[] }

export function bancosConectados(
  cfg: Cfg, contasOpeni: ContaOpeni[], chaves: { pluggy: boolean; openi: boolean },
): number {
  const pluggy = chaves.pluggy ? itensAtivosPluggy(cfg) : 0
  const openi = chaves.openi
    ? contasOpeni.filter(c => !contaHistorica(cfg.contas, cfg.contasDoBanco, c.conta, c.banco)).length
    : 0
  return pluggy + openi
}
