-- Perfil Hassan e clique do anúncio: medição interna (sem envio à Meta). Só aditiva.
-- 1) Coluna nova com o identificador do clique (ctwaClid ou sourceId do externalAdReply). Nada mais do payload.
ALTER TABLE whatsapp_conversas ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;

-- 2) Preenche perfil_hassan das conversas já classificadas (uma vez; só essa coluna, não apaga nada).
--    icp → sim · medio → parcial · o resto → nao. O código faz o mesmo a cada classificação nova.
UPDATE whatsapp_conversas
SET perfil_hassan = CASE classificacao_guardada->'c'->>'perfil'
      WHEN 'icp' THEN 'sim'
      WHEN 'medio' THEN 'parcial'
      ELSE 'nao'
    END
WHERE classificacao_guardada->'c'->>'perfil' IS NOT NULL
  AND perfil_hassan IS NULL;
