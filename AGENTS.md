# Orientações do Projeto — project-motor

## Contexto do Domínio
- Este repositório é o **Visualizador de Regras do Motor de Produto SUSEP (Seguros — Regulação de Sinistros)**.
- Todos os nomes de pastas de documentação, orientações, registros e interface devem ser mantidos em **português** (`documentacao/`, `orientacoes/`, `registros/`, `src/`, `testes/`, `scripts/`).

## Estrutura e Separação entre Dados Versionados (Demo) e Dados Reais (Locais)
- **Dados de demonstração (versionados no Git):** `src/js/sample-data.js` e `src/js/erp-catalog.js` contêm exclusivamente **fixtures sintéticos/fictícios**. Nunca sobrescrevê-los com dados reais de produção.
- **Dados reais locais (ignorados no `.gitignore` — NUNCA versionar):**
  - Configurações reais de produtos (MongoDB Extended JSON) ficam apenas localmente em `documentacao/referencias/*.txt` (ou `.json`).
  - Catálogos reais de produtos/documentos ficam apenas localmente em `documentacao/requisitos/*.txt`.
  - O comando `node scripts/sync-dados.js` consolida os arquivos locais em `src/js/local-data.js` (também ignorado no `.gitignore`), que é carregado automaticamente por `src/index.html` quando presente na máquina.

## Arquitetura da Aplicação (Fases 1 e 2)
- `src/index.html` deve continuar funcionando **100% standalone via `file://`** (scripts clássicos em `window.MotorApp`, sem exigir bundler ou servidor HTTP e sem depender de CSS variables externas).
- **Chave canônica de cobertura:** sempre identificar coberturas via `MotorApp.Parser.getCoverageKey(cov)` (`coverageId__coverageGroupId__causeTypeId__causeType`), pois produtos Habitacionais possuem múltiplas entradas para a mesma `coverageId + causeType` diferenciadas por `coverageGroupId` (ex.: MIP Grupo `0` Invalidez vs. Grupo `5` Morte).
- **Paridade entre produtos:** produtos SUSEP podem possuir dezenas de `erpProductIds`. Utilize `MotorApp.Audit.computeErpClusters(prod)` para agrupar perfis idênticos e explicitar diferenças de regras.
- **Segurança e Prevenção de Vazamento:** nunca versionar dados pessoais (PII/e-mails), credenciais, processos SUSEP reais, nomes de parceiros/seguradoras ou dumps de produção. Sempre executar `node scripts/verificar-seguranca.js` (também acionado automaticamente pelo hook `.githooks/pre-commit`) antes de qualquer commit/push.
