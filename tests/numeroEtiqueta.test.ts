import { describe, it, expect } from "vitest"
import { numeroParaEtiqueta } from "../app/lib/agenteAuto"

describe("numeroParaEtiqueta", () => {
  it("usa o telefone só com dígitos", () => expect(numeroParaEtiqueta("+55 (11) 98765-4321", "x@lid")).toBe("5511987654321"))
  it("sem telefone usa o jid, inclusive @lid", () => expect(numeroParaEtiqueta(null, "123456@lid")).toBe("123456@lid"))
  it("telefone curto demais cai no jid", () => expect(numeroParaEtiqueta("123", "5511987654321@s.whatsapp.net")).toBe("5511987654321@s.whatsapp.net"))
})
