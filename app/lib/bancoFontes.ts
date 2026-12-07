// Quais fontes do extrato estão ligadas. O botão "Atualizar extrato" vale se QUALQUER uma estiver (Pluggy, Openi ou Asaas):
// não exige a Pluggy quando a Openi ou o Asaas estão configurados.
import { pluggyConfigurada } from "./pluggy"
import { openiConfigurada, openiJunto, fonteDoExtrato } from "./openi"
import { asaasConfigurado } from "./asaas"

export function fonteConfigurada(bankFeedSource: unknown): boolean {
  const principal = fonteDoExtrato(bankFeedSource) === "openi" ? openiConfigurada() : pluggyConfigurada()
  return principal || openiJunto() || asaasConfigurado()
}
