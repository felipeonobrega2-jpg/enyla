import { describe, it, expect } from "vitest"
import { lerConferir, PODEM_LER_CAMPANHA_DIGITAL, AJUDA_CAMPANHA_DIGITAL } from "@/app/lib/campanhaDigitalExterno"

describe("porta ?o=campanha_digital", () => {
  it("só CMO, CCO e CTO leem; a ajuda não pede dado sensível", () => {
    expect(PODEM_LER_CAMPANHA_DIGITAL).toEqual(["cmo", "cco", "cto"])
    expect(AJUDA_CAMPANHA_DIGITAL).toMatch(/mascarado/)
    expect(AJUDA_CAMPANHA_DIGITAL).toMatch(/Não envia/)
    expect(AJUDA_CAMPANHA_DIGITAL).not.toMatch(/enyla_[a-z]{3}_/)
  })
  it("conferir= fica entre 0 e 150, padrão 25", () => {
    expect(lerConferir(new URLSearchParams())).toBe(25)
    expect(lerConferir(new URLSearchParams("conferir=10"))).toBe(10)
    expect(lerConferir(new URLSearchParams("conferir=99"))).toBe(99)
    expect(lerConferir(new URLSearchParams("conferir=200"))).toBe(150)
    expect(lerConferir(new URLSearchParams("conferir=-1"))).toBe(25)
    expect(lerConferir(new URLSearchParams("conferir=abc"))).toBe(25)
  })
})
