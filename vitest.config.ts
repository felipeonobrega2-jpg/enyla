import { defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  // Testes nunca chamam o Asaas de verdade: no build da Vercel a chave existe e a sincronização do banco ia à rede
  test: { include: ["tests/**/*.test.ts"], environment: "node", env: { ASAAS_API_KEY: "" } },
})
