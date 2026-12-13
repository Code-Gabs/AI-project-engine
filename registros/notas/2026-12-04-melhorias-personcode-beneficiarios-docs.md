# Backlog de Melhorias — `personCode`, `removeBeneficiaryDocumentsErpIds` e `beneficiaryTypes`

- **Data:** 2026-12-04
- **Tema / Tags:** backlog, melhoria-ui, mapeamento-dominio, beneficiarios, documentos

## Resumo

Registro de três pontos de evolução identificados para as próximas rodadas do **Visualizador do Motor de Produto SUSEP**, visando substituir códigos técnicos por nomes legíveis, dar visibilidade clara aos documentos removidos do beneficiário e destacar os tipos de beneficiários na página inicial do produto.

## Detalhes

### 1. Mapeamento de `personCode` → Nome (Estipulante / Pessoa)
- **Objetivo:** deixar de exibir apenas o ID numérico (`Pessoa #900001`, `Pessoa #900002`, etc.) na Ficha Técnica e em *Condições da Apólice & Estipulante*, mostrando o **Nome** correspondente (opcionalmente com o código como referência secundária/tooltip).
- **Observação de segurança:** a correspondência real `personCode → Nome` é mantida apenas localmente no navegador (`localStorage`) e não é versionada no repositório.
- **Dependência:** fornecer/cadastrar localmente o de-para `personCode → Nome` via aba **Importar & Catálogo** (similar ao catálogo de produtos).

### 2. Visão clara e objetiva de `removeBeneficiaryDocumentsErpIds`
- **Objetivo:** criar uma visão dedicada para inspecionar o array `removeBeneficiaryDocumentsErpIds` das coberturas, permitindo conferir de forma rápida e objetiva quais documentos são removidos/dispensados para o beneficiário em cada cobertura.
- **Cenário de uso (ex.: `AUTO RCFV EXEMPLO BETA`):**
  - Quando uma cobertura define códigos ERP em `removeBeneficiaryDocumentsErpIds`, a interface exibe os códigos dispensados e resolve a descrição textual sempre que o documento constar no catálogo de documentos carregado.

### 3. Nova seção na página inicial para `beneficiaryTypes`
- **Objetivo:** criar uma seção em destaque na página inicial do produto (**Visão do Produto & Auditoria**) exibindo os valores de `beneficiaryTypes` como informação importante do produto, com tradução/descrição de negócio de cada enum.
- **Tradução oficial dos enums já mapeados:**
  - `THIRD` → **Terceiro**
  - `STIPULATOR` → **Estipulante**
  - `HEIRS` → **Herdeiros**
  - `INSURED` → **Segurado**
  - `REQUESTOR` → **Reclamante**
  - `PROVIDER` → **Prestador / Fornecedor**
- **Observação:** novos enums podem ser adicionados ao de-para em `src/js/parser.js` conforme surgirem outros produtos.

## Referências

- [src/js/app.js](../../src/js/app.js) — Ficha Técnica, aba *Visão do Produto & Auditoria*, aba *Documentos por Cobertura* e aba *Regras Gerais, Motivos Recusa & Status*
- [src/js/parser.js](../../src/js/parser.js) — formatadores de domínio (`formatBeneficiary`)
- [documentacao/arquitetura/modelo-de-dados.md](../../documentacao/arquitetura/modelo-de-dados.md)

## Próximas Ações

- [x] Fornecer a lista inicial de enums de `beneficiaryTypes` com a tradução oficial (`THIRD`, `STIPULATOR`, `HEIRS`, `INSURED`)
- [x] Implementar seção **Tipos de Beneficiário do Produto** na página inicial do produto (*Visão do Produto & Auditoria*)
- [x] Implementar visão de **Documentos Dispensados para o Beneficiário** (`removeBeneficiaryDocumentsErpIds`) na aba *Documentos por Cobertura*
- [x] Implementar infraestrutura + catálogo editável de **`personCode` → Nome** em todas as telas (salvo em `localStorage`)
- [ ] Adicionar outros enums de `beneficiaryTypes` caso surjam novos produtos
