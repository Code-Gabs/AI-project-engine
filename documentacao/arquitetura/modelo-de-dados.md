# Modelo de Dados — Motor de Produto SUSEP (Sinistros)

Documentação do schema real identificado nos arquivos de configuração em `documentacao/referencias/` (exportados do **MongoDB** em *MongoDB Extended JSON*).

## 1. Formato de Entrada (MongoDB Extended JSON)

Os arquivos do motor podem conter wrappers nativos do MongoDB Shell / Studio 3T:
- `ObjectId("...")`
- `NumberInt(n)`, `NumberLong(n)`, `NumberDecimal("...")`
- `ISODate("...")`

O parser em `src/js/parser.js` converte automaticamente esses tipos para JSON padrão, aceitando 1 documento, array `[...]` ou vários blocos JSON concatenados.

## 2. Nível Produto SUSEP (Raiz do Documento)

| Campo | Tipo | Descrição |
| --- | --- | --- |
| `_id` | `string` | ObjectId do documento no MongoDB |
| `susepProductNumber` | `string` | Processo SUSEP (ex.: `15414.000001/2025-01`) |
| `susepProductName` | `string` | Nome comercial/técnico do produto SUSEP |
| `active` | `boolean` | Indica se o produto está ativo no motor |
| `branch` / `branchId` | `string` / `number` | Nome e código do ramo (ex.: `39 - PRESTAMISTA COLETIVO`, `62 - RCFV`, `29 - Habitacional MIP`, `48 - Habitacional MIP e DFI`) |
| `erpProductIds` | `number[]` | Lista de códigos de Produtos ERP vinculados ao processo SUSEP (de-para oficial em `documentacao/requisitos/lista-nomes-produtos.txt`) |
| `stipulator` | `array` | Regras de beneficiário estipulante automático (`erpProductIds`, `beneficiary: { personCode, percentage, relationshipCode, relationshipType, justification }`) |
| `allowedStatusesIds` | `number[]` | IDs de status permitidos para o produto |
| `allowedFollowTypesIds` | `number[]` | IDs de tipos de follow-up permitidos |
| `allowedMovementsIds` | `number[]` | IDs de movimentações financeiras/operacionais permitidas |
| `allowedCauseClassificationTypesIds` | `number[]` | IDs de classificações de causa permitidas |
| `isExceededErpIds` | `number[]` | Códigos ERP com regra de excedente |
| `createdAt`, `createdUserName`, `updatedAt`, `updatedUserName` | `string` | Metadados de auditoria |

## 3. Nível Cobertura (`coverages[]`)

Cada elemento de `coverages[]` representa a configuração para uma combinação **`(product, coverageId, coverageGroupId, causeTypeId, causeType)`**.

> **Atenção — Chave Canônica de Cobertura:**
> Nos produtos Habitacionais (como `HABITACIONAL MIP/DFI EXEMPLO GAMMA`), a mesma combinação `(coverageId, causeType)` aparece duas vezes para o mesmo ERP, diferenciada pelo **`coverageGroupId`**:
> - `coverageGroupId: 0` → MIP (Invalidez — relatórios médicos/exames) / RCFV
> - `coverageGroupId: 5` → MIP (Morte — certidão de óbito/IML) / MORTE
> - `coverageGroupId: 7` → Invalidez Permanente Total por Acidente
> - `coverageGroupId: 10` → Danos Físicos ao Imóvel (DFI)
>
> Por isso, a chave canônica adotada na aplicação é `coverageId__coverageGroupId__causeTypeId__causeType`.

### Campos Principais de `coverages[]`

| Campo | Tipo | Descrição |
| --- | --- | --- |
| `product` | `number` | Código do Produto ERP |
| `coverageId`, `coverageName`, `coverageGroupId` | `number` / `string` | Identificação e grupo da cobertura |
| `causeTypeId`, `causeType` | `number` / `string` | Tipo de causa (ex.: `CAUSA ACIDENTAL`, `CAUSA NATURAL`, `CAUSA EXTERNA`, `CAUSA INTERNA`, `LUCROS CESSANTES`, `MORTE`) |
| `active` | `boolean` | Status ativo da cobertura |
| `documentation[]` | `array` | Lista de documentos (`erpDocumentId`, `type`, `isRequired`, `isActive`, `isInsuredDocument`, `isBeneficiaryDocument`, `isInternalDocument`, `isReportDocument`, `requiresDataValidation`, `metadata`, `relatedErpDocumentIds`, `autoRequiredDocumentIds`) |
| `steps.preRegulation[]` / `steps.regulation[]` | `array` | Etapas da esteira (`order`, `sla`, `name`, `code`, `rules[]`, `hasLetter?`) |
| `totalRegulatoryTime` | `{ type, value }` | Prazo regulatório total (ex.: `120 DAY`) |
| `notificationPendingDeadLine`, `regulationPendingDeadLine`, `paymentPendingDeadLine` | `{ type, value }` | Prazos de pendência em aviso, regulação e pagamento |
| `reportPendingDeadLine` | `{ type, value }` | Prazo de pendência de laudo/vistoria (presente em Auto RCFV e Habitacional, ex.: `15 DAY`) |
| `reiterations[]` | `array` | Marcos de reiteração automática (`type`: `Notification` / `Beneficiary` / `Regulation`, `event`, `days`, `description`) |
| `policyConditions` | `object` | `deductible` (franquia), `waitingPeriod` (carência), `limitationPeriod` (prescrição) |
| `refusedReasons[]` | `array` | Motivos de recusa/cancelamento automático (`refusedReasonCode`, `defaultFollow` com tokens `{dataSinistro}`/`{dataComunicacao}`, `followUpTypeCode`, `claimInformationType`) |
| `communications[]` | `array` | Eventos de mensageria (`routingKey`, `title`, `contacts[]`) |
| `beneficiaryTypes` | `string[]` | Tipos de beneficiário permitidos (ex.: `STIPULATOR`, `THIRD`) |
| `isTechnicalOpinion`, `technicalOpinionType` | `boolean` / `string` | **Tipo de Vistoria** configurado para a cobertura (`Inspection` → *Vistoria*, `InspectionRcf` → *Vistoria RCF*, `InspectionDfi` → *Vistoria DFI*) |
| `eligibleForFuncap`, `funcapPaymentDeadLine` | `boolean` / `{ type, value }` | Elegibilidade e prazo de pagamento FUNCAP (ex.: Habitacional MIP, `90 dias`) |
| `isMonthlyEndorsement` | `boolean` | Indica cobertura sujeita a endosso mensal (Habitacional) |

> **Nota sobre campo descontinuado (`legacyRegulation`):** o campo `legacyRegulation` (presente em exports antigos tanto na raiz quanto em `coverages[]`) não é mais utilizado pelo negócio e é descartado automaticamente por `src/js/parser.js` durante a sincronização/importação.
