#!/usr/bin/env node
"use strict";

/**
 * Suíte automatizada de validação do Visualizador do Motor de Produto SUSEP.
 *
 * Uso:
 *   node testes/validar-motor.js           # valida sobre os fixtures sintéticos versionados
 *   node testes/validar-motor.js --local   # valida também invariantes genéricas sobre src/js/local-data.js (se existir)
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CHECK_LOCAL = process.argv.includes("--local");

global.window = {};
require(path.join(ROOT, "src", "js", "erp-catalog.js"));
require(path.join(ROOT, "src", "js", "sample-data.js"));
require(path.join(ROOT, "src", "js", "parser.js"));
require(path.join(ROOT, "src", "js", "audit.js"));

const app = global.window.MotorApp;

// 1) Contagem do portfólio sintético & catálogo
assert(app.INITIAL_PRODUCTS.length >= 3, "Esperados ao menos 3 produtos SUSEP de demonstração");
assert(Object.keys(app.DEFAULT_ERP_CATALOG).length >= 8, "Esperados ao menos 8 produtos no catálogo sintético");

// 2) Remoção total de legacyRegulation (raiz e filhos) em todos os produtos
for (const prod of app.INITIAL_PRODUCTS) {
  assert.strictEqual("legacyRegulation" in prod, false, `legacyRegulation não deve existir na raiz de ${prod.susepProductName}`);
  for (const cov of prod.coverages) {
    assert.strictEqual("legacyRegulation" in cov, false, `legacyRegulation não deve existir nas coberturas de ${prod.susepProductName}`);
  }
}

const summary = app.Audit.summarizePortfolio(app.INITIAL_PRODUCTS);
assert.strictEqual(summary.totalProducts, app.INITIAL_PRODUCTS.length);
assert(summary.totalErps >= 7, "Esperados ao menos 7 produtos vinculados no portfólio sintético");
assert(summary.totalCovRows >= 21, "Esperados ao menos 21 registros de cobertura no portfólio sintético");

// 3) Nenhum alerta legacy-mismatch e nenhuma menção à palavra "cluster" na auditoria/diffs
for (const row of summary.rows) {
  assert(!row.audit.issues.some(i => i.id === "legacy-mismatch"), "Regra legacy-mismatch deve ter sido removida");
  for (const issue of row.audit.issues) {
    assert(!/cluster/i.test(issue.title + " " + issue.detail), `Palavra 'cluster' encontrada em auditoria: ${issue.title} - ${issue.detail}`);
  }
  for (const d of row.audit.parity.diffs) {
    assert(!/cluster/i.test(d), `Palavra 'cluster' encontrada em diff: ${d}`);
  }
}

// 4) HABITACIONAL MIP/DFI EXEMPLO GAMMA: 6 coberturas únicas, 3 grupos pai (DFI, MIP Invalidez, MIP Morte), FUNCAP=true, EndossoMensal=true
const hab = summary.rows.find(r => r.product.susepProductName.includes("HABITACIONAL MIP/DFI EXEMPLO GAMMA"));
assert(hab, "HABITACIONAL MIP/DFI EXEMPLO GAMMA deve existir");
assert.strictEqual(hab.product.erpProductIds.length, 4);
assert.strictEqual(hab.uniqueCovs, 6, "Habitacional exemplo deve ter 6 coberturas únicas");
assert.strictEqual(hab.hasMonthlyEndorsement, true);
assert.strictEqual(hab.hasFuncap, true);
assert(hab.techOpinions.includes("InspectionDfi"));
assert(hab.audit.parity.profiles.length >= 2, "Deve identificar perfis distintos no Habitacional");
const habDisplay = app.Audit.summarizeCoveragesForDisplay(hab.product);
assert.strictEqual(habDisplay.length, 3, "Habitacional exemplo deve agrupar em 3 coberturas pai (DFI, MIP Invalidez, MIP Morte)");
assert(habDisplay.some(g => g.displayName.includes("Invalidez")), "Deve distinguir MIP — Invalidez");
assert(habDisplay.some(g => g.displayName.includes("Morte")), "Deve distinguir MIP — Morte");
assert.strictEqual(new Set(hab.audit.parity.diffs).size, hab.audit.parity.diffs.length, "Diffs não devem conter linhas duplicadas");

// 5) PRESTAMISTA EXEMPLO ALPHA: conflito de carência em português (Sem carência vs. 2 anos, sem YEAR)
const prest = summary.rows.find(r => r.product.susepProductName === "PRESTAMISTA EXEMPLO ALPHA");
assert(prest, "PRESTAMISTA EXEMPLO ALPHA deve existir");
assert.strictEqual(prest.audit.parity.classification, "conflicting");
assert(prest.audit.parity.diffs.some(d => /Carência \(Sem carência vs\. 2 anos\)/i.test(d)), "Deve reportar diferença de Carência em português (2 anos)");
assert(!prest.audit.parity.diffs.some(d => /\bYEAR\b/i.test(d)), "Não deve exibir unidade 'YEAR' em inglês");

// 6) AUTO RCFV EXEMPLO BETA: reportPendingDeadLine=15, InspectionRcf -> Vistoria RCF, THIRD -> Terceiro
const rcfv = summary.rows.find(r => r.product.susepProductName.includes("AUTO RCFV EXEMPLO BETA"));
assert(rcfv, "AUTO RCFV EXEMPLO BETA deve existir");
assert.strictEqual(rcfv.uniqueCovs, 3);
assert(rcfv.techOpinions.includes("InspectionRcf"));
assert.strictEqual(app.Parser.formatTechnicalOpinion("InspectionRcf"), "Vistoria RCF");
assert.strictEqual(app.Parser.formatBeneficiary("THIRD"), "Terceiro");
assert.strictEqual(rcfv.product.coverages[0].reportPendingDeadLine.value, 15);

// 7) Integridade de IDs e limpeza de termos na UI (index.html e app.js)
const html = fs.readFileSync(path.join(ROOT, "src", "index.html"), "utf8");
const appJs = fs.readFileSync(path.join(ROOT, "src", "js", "app.js"), "utf8");
const idMatches = [...appJs.matchAll(/getElementById\("([^"]+)"\)/g)].map(m => m[1]);
const dynamicIds = new Set(["btn-portfolio-add"]);
const missingIds = [...new Set(idMatches)].filter(id => !dynamicIds.has(id) && !html.includes(`id="${id}"`));
assert.strictEqual(missingIds.length, 0, "IDs ausentes no HTML: " + missingIds.join(", "));

assert(!/cluster/i.test(html), "index.html não deve conter o termo 'Cluster'");
assert(!/cluster/i.test(appJs), "app.js não deve conter o termo 'Cluster'");
assert(!/legacyRegulation|Regulação Legada/i.test(html), "index.html não deve mencionar legacyRegulation/Regulação Legada");
assert(!/legacyRegulation|Regulação Legada/i.test(appJs), "app.js não deve mencionar legacyRegulation/Regulação Legada");
assert(!/Recursos Especiais/i.test(appJs), "app.js não deve mais usar 'Recursos Especiais'");
assert(/Tipo de Vistoria/.test(appJs), "app.js deve exibir 'Tipo de Vistoria'");
assert(/Regras Gerais, Motivos Recusa &amp; Status/.test(html), "index.html deve ter a aba 'Regras Gerais, Motivos Recusa & Status'");
assert(/Routingkeys de Comunicação\/Email/.test(html), "index.html deve ter a aba 'Routingkeys de Comunicação/Email'");
assert(/Permite Realizar Ajuste na Reserva Acima da IS/.test(appJs), "app.js deve exibir 'Permite Realizar Ajuste na Reserva Acima da IS'");
assert(/PERMITE_RESIDUO_IS\|CHECAR_CARENCIA\|REGRA_ETC/.test(appJs), "app.js deve filtrar tags genéricas de step.rules");

// 8) Consolidação de Routingkeys de Comunicação/Email em todas as coberturas e produtos
const habComms = app.Audit.summarizeCommunicationsForDisplay(hab.product);
assert.strictEqual(habComms.byCoverage.length, 6, "Habitacional exemplo deve listar todas as 6 coberturas em communications");
assert.strictEqual(habComms.stats.totalProfiles, 2, "Habitacional exemplo deve detectar 2 perfis distintos de comunicação");
assert(habComms.stats.tenants.includes("seguradora-exemplo"), "Habitacional exemplo deve listar tenant seguradora-exemplo");
assert.strictEqual(habComms.stats.uniqueContactsCount, 3, "Habitacional exemplo deve detectar os 3 contatos fictícios");
assert(habComms.stats.duplicateEntriesCount > 0, "Habitacional exemplo deve sinalizar duplicidade de routing keys");
assert(habComms.byCoverage.every(c => c.hasErpVariation), "Todas as 6 coberturas do Habitacional devem indicar variação de comunicação entre produtos");

// 9) Auditoria não deve reportar REGRA_ETC como placeholder
for (const row of summary.rows) {
  for (const issue of row.audit.issues) {
    assert(!/REGRA_ETC/i.test(issue.title + " " + issue.detail), `REGRA_ETC não deve aparecer na auditoria: ${issue.detail}`);
  }
}

// 10) Traduções oficiais de beneficiaryTypes, removeBeneficiaryDocumentsErpIds e personCode
assert.strictEqual(app.Parser.formatBeneficiary("THIRD"), "Terceiro");
assert.strictEqual(app.Parser.formatBeneficiary("STIPULATOR"), "Estipulante");
assert.strictEqual(app.Parser.formatBeneficiary("HEIRS"), "Herdeiros");
assert.strictEqual(app.Parser.formatBeneficiary("INSURED"), "Segurado");
assert.strictEqual(app.Parser.formatBeneficiary("REQUESTOR"), "Reclamante");
assert.strictEqual(app.Parser.formatBeneficiary("PROVIDER"), "Prestador / Fornecedor");

assert.strictEqual(app.Parser.formatPersonCode(900001, { "900001": "Estipulante Exemplo S.A." }), "Estipulante Exemplo S.A.");
assert(/900001/.test(app.Parser.formatPersonCode(900001, {})));

const rcfvBenef = app.Audit.summarizeBeneficiaryTypes(rcfv.product);
assert.strictEqual(rcfvBenef.types.length, 1);
assert.strictEqual(rcfvBenef.types[0].code, "THIRD");
assert.strictEqual(rcfvBenef.types[0].label, "Terceiro");

const habBenef = app.Audit.summarizeBeneficiaryTypes(hab.product);
assert.strictEqual(habBenef.types.length, 1);
assert.strictEqual(habBenef.types[0].code, "STIPULATOR");
assert.strictEqual(habBenef.types[0].label, "Estipulante");

const rcfvRemoved = app.Audit.summarizeRemovedBeneficiaryDocs(rcfv.product);
assert.strictEqual(rcfvRemoved.hasAny, true);
assert.strictEqual(rcfvRemoved.totalCoveragesAffected, 3);
assert.strictEqual(rcfvRemoved.uniqueDocIds.length, 5);

const prestRemoved = app.Audit.summarizeRemovedBeneficiaryDocs(prest.product);
assert.strictEqual(prestRemoved.hasAny, false);

assert(/Tipos de Beneficiário do Produto/.test(html), "index.html deve ter a seção 'Tipos de Beneficiário do Produto'");
assert(/Documentos Dispensados para o Beneficiário/.test(html), "index.html deve ter a seção 'Documentos Dispensados para o Beneficiário'");
assert(/Catálogo de Nomes \(Estipulante \/ Pessoa\)/.test(html), "index.html deve ter o catálogo de personCode");
assert(/Lista de Produtos vinculados/.test(appJs), "app.js deve exibir 'Lista de Produtos vinculados' sem resumir");
assert(!/Regras divergem entre ERPs|Diferenças de regras entre Produtos ERP/.test(appJs), "app.js não deve mais exibir alerta vermelho de divergência entre ERPs");
for (const row of summary.rows) {
  assert(!row.audit.issues.some(i => i.id === "erp-parity" && i.level === "err"), "Divergência entre produtos não deve gerar alerta CRÍTICO na auditoria");
}
assert(/id="portfolio-branch-list"/.test(html), "index.html deve usar a distribuição por ramo em largura total");

// 11) Regra isExceededErpIds (Permite Realizar Ajuste na Reserva Acima da IS)
const rcfvReserve = app.Audit.getReserveAboveIsInfo(rcfv.product);
assert.strictEqual(rcfvReserve.allowed, false, "AUTO RCFV possui isExceededErpIds vazio -> Não");

const mipOnlyReserve = app.Audit.getReserveAboveIsInfo(hab.product, [301, 303]);
assert.strictEqual(mipOnlyReserve.allowed, true, "Produtos MIP do Habitacional estão em isExceededErpIds -> Sim");
assert.strictEqual(mipOnlyReserve.matchedErps.length, 2);

const dfiOnlyReserve = app.Audit.getReserveAboveIsInfo(hab.product, [302, 304]);
assert.strictEqual(dfiOnlyReserve.allowed, false, "Produtos DFI do Habitacional NÃO estão em isExceededErpIds -> Não");

// 12) Documentos Automáticos Pagamento Beneficiários (regulationBeneficiaryDocuments + catálogo)
assert.strictEqual(Object.keys(app.DEFAULT_BENEFICIARY_DOC_CATALOG || {}).length, 5, "Esperados 5 documentos de beneficiários no catálogo");
assert.strictEqual(app.Parser.formatRelationship("SPOUSE"), "Cônjuge");
assert.strictEqual(app.Parser.formatRelationship("CHILD"), "Filho(a)");
assert.strictEqual(app.Parser.formatRelationship("SISTER_BROTHER"), "Irmão(ã)");
assert.strictEqual(app.Parser.formatRelationship("MOTHER"), "Mãe");
assert.strictEqual(app.Parser.formatRelationship("FATHER"), "Pai");

const rcfvBenefDocs = app.Audit.summarizeRegulationBeneficiaryDocs(rcfv.product);
assert.strictEqual(rcfvBenefDocs.hasAny, true, "AUTO RCFV exemplo deve possuir documentos automáticos de pagamento a beneficiários");
assert.strictEqual(rcfvBenefDocs.byCoverage.length, 3, "AUTO RCFV exemplo deve listar todas as 3 coberturas");
assert.strictEqual(rcfvBenefDocs.byRelationship.length, 5, "AUTO RCFV exemplo deve listar os 5 parentescos");
assert.strictEqual(rcfvBenefDocs.stats.uniqueDocIdsCount, 5, "AUTO RCFV exemplo deve listar os 5 documentos únicos");
assert.deepStrictEqual(rcfvBenefDocs.stats.configuredErps, [201]);
for (const rel of rcfvBenefDocs.byRelationship) {
  for (const d of rel.docs) {
    assert(d.name && d.name.length > 10, `Documento #${d.id} deve ter nome resolvido`);
  }
}

const habBenefDocs = app.Audit.summarizeRegulationBeneficiaryDocs(hab.product);
assert.strictEqual(habBenefDocs.hasAny, false, "Habitacional exemplo não possui regulationBeneficiaryDocuments");
assert(/Documentos Automáticos Pagamento Beneficiários/.test(html), "index.html deve ter a aba 'Documentos Automáticos Pagamento Beneficiários'");

// 12B) Cenários sintéticos de cobertura parcial e variação de regras entre produtos
const synthPartialProd = {
  susepProductName: "TESTE PARCIAL",
  erpProductIds: [100, 200],
  coverages: [
    {
      product: 100,
      coverageId: 10,
      coverageGroupId: 0,
      coverageName: "MORTE",
      causeTypeId: 1,
      causeType: "CAUSA NATURAL",
      regulationBeneficiaryDocuments: [{ relationshipCode: 2, relationship: "SPOUSE", requiredDocumentIds: [1001, 1002] }]
    },
    {
      product: 200,
      coverageId: 10,
      coverageGroupId: 0,
      coverageName: "MORTE",
      causeTypeId: 1,
      causeType: "CAUSA NATURAL",
      regulationBeneficiaryDocuments: []
    }
  ]
};
const synthPartialRes = app.Audit.summarizeRegulationBeneficiaryDocs(synthPartialProd);
assert.strictEqual(synthPartialRes.stats.configuredErpsCount, 1);
assert.strictEqual(synthPartialRes.stats.totalScopeErpsCount, 2);
assert.deepStrictEqual(synthPartialRes.byCoverage[0].erps, [100]);
assert.deepStrictEqual(synthPartialRes.byCoverage[0].erpsWithoutConfig, [200]);

const synthVariantProd = {
  susepProductName: "TESTE VARIACAO",
  erpProductIds: [100, 200],
  coverages: [
    {
      product: 100,
      coverageId: 10,
      coverageGroupId: 0,
      coverageName: "MORTE",
      causeTypeId: 1,
      causeType: "CAUSA NATURAL",
      regulationBeneficiaryDocuments: [{ relationshipCode: 2, relationship: "SPOUSE", requiredDocumentIds: [1001, 1002] }]
    },
    {
      product: 200,
      coverageId: 10,
      coverageGroupId: 0,
      coverageName: "MORTE",
      causeTypeId: 1,
      causeType: "CAUSA NATURAL",
      regulationBeneficiaryDocuments: [{ relationshipCode: 2, relationship: "SPOUSE", requiredDocumentIds: [1001, 1004, 1005] }]
    }
  ]
};
const synthVariantRes = app.Audit.summarizeRegulationBeneficiaryDocs(synthVariantProd);
assert.strictEqual(synthVariantRes.stats.hasAnyErpVariation, true);
assert.strictEqual(synthVariantRes.byCoverage[0].hasErpVariation, true);
assert.strictEqual(synthVariantRes.byCoverage[0].variants.length, 2);

const stylesCss = fs.readFileSync(path.join(ROOT, "src", "css", "styles.css"), "utf8");
assert(/benef-products-bar/.test(appJs), "app.js deve renderizar a faixa benef-products-bar com os produtos");
assert(/data-filter-product-chip/.test(appJs), "app.js deve suportar filtro clicável por produto nas abas de documentos");
assert(/\.benef-products-bar/.test(stylesCss), "styles.css deve definir estilos para .benef-products-bar");
assert(/\.matrix-cov-prods/.test(stylesCss), "styles.css deve definir estilos para .matrix-cov-prods");

// 13) Documentos por Cobertura com exibição de produtos e detecção de variações
const prestDocs = app.Audit.summarizeCoverageDocsForDisplay(prest.product);
assert.strictEqual(prestDocs.byCoverage.length, 3, "PRESTAMISTA EXEMPLO ALPHA deve ter 3 coberturas em Documentos por Cobertura");
assert.strictEqual(prestDocs.stats.totalProductsInScope, 2);
for (const cov of prestDocs.byCoverage) {
  assert.deepStrictEqual(cov.erps, [101, 102], `Cobertura ${cov.displayName} deve listar produtos [101, 102]`);
  assert.strictEqual(cov.hasErpVariation, false);
}

const synthDocVarProd = {
  susepProductName: "TESTE VAR DOCS",
  erpProductIds: [100, 200],
  coverages: [
    {
      product: 100,
      coverageId: 10,
      coverageGroupId: 0,
      coverageName: "MORTE",
      causeTypeId: 1,
      causeType: "CAUSA NATURAL",
      documentation: [{ erpDocumentId: 2001, type: "CERTIDÃO DE ÓBITO", isRequired: true, isActive: true }]
    },
    {
      product: 200,
      coverageId: 10,
      coverageGroupId: 0,
      coverageName: "MORTE",
      causeTypeId: 1,
      causeType: "CAUSA NATURAL",
      documentation: [
        { erpDocumentId: 2001, type: "CERTIDÃO DE ÓBITO", isRequired: true, isActive: true },
        { erpDocumentId: 2002, type: "DOCUMENTO DE IDENTIFICAÇÃO", isRequired: true, isActive: true }
      ]
    }
  ]
};
const synthDocVarRes = app.Audit.summarizeCoverageDocsForDisplay(synthDocVarProd);
assert.strictEqual(synthDocVarRes.stats.hasAnyVariation, true);
assert.strictEqual(synthDocVarRes.byCoverage[0].hasErpVariation, true);
assert.strictEqual(synthDocVarRes.byCoverage[0].variants.length, 2);
assert(/summarizeCoverageDocsForDisplay/.test(appJs), "app.js deve usar summarizeCoverageDocsForDisplay em renderDocsTab");

// 13B) Nomenclatura de produtos ("ERP" -> "Produto") preservando rótulos de documentos ERP
const visibleHtml = html.replace(/<!--[\s\S]*?-->/g, "");
assert(!/Filtro Produto ERP|Todos os ERPs|Comparar por ERP|Catálogo ERP|Catálogo de Produtos ERP|\bERP\(s\)/.test(visibleHtml), "index.html não deve usar nomenclatura ERP para produtos");
assert(!/Todos os ERPs|Produto ERP|Produtos ERP|entre ERPs|\bERP\(s\)|variações entre ERPs/.test(appJs), "app.js não deve usar nomenclatura ERP para produtos");
assert(/Lista de documentos ERP removidos da exigência do beneficiário/.test(html), "index.html deve preservar o rótulo de documentos ERP");
assert(/Documentos Dispensados \(Códigos ERP\)/.test(appJs), "app.js deve preservar o rótulo de Códigos ERP para documentos");
assert(prest.audit.parity.diffs.some(d => /Produto 101 vs\. Produto 102/.test(d)), "audit.js deve usar 'Produto 101 vs. Produto 102' nos diffs");

// 14) Tradução das etapas da Esteira (Pré-Regulação e Regulação)
assert.strictEqual(app.Parser.formatStepName("STARTED", "preRegulation"), "Pré-aviso Criado");
assert.strictEqual(app.Parser.formatStepName("VALIDATION", "preRegulation"), "Validação");
assert.strictEqual(app.Parser.formatStepName("WAIT_DOCUMENTATION", "preRegulation"), "Aguardando Documentação Inicial");
assert.strictEqual(app.Parser.formatStepName("REVIEW", "preRegulation"), "Análise e Revisão");
assert.strictEqual(app.Parser.formatStepName("CONCLUSION", "preRegulation"), "Conclusão");
assert.strictEqual(app.Parser.formatStepName("PRE_REGULATION", "regulation"), "Pré-Análise");
assert.strictEqual(app.Parser.formatStepName("REGULATION", "regulation"), "Em Regulação");
assert.strictEqual(app.Parser.formatStepName("DECISION", "regulation"), "Decisão");
assert.strictEqual(app.Parser.formatStepName("BENEFICIARIES_INCLUSION", "regulation"), "Inclusão de Beneficiários");
assert.strictEqual(app.Parser.formatStepName("PAYMENT", "regulation"), "Pagamento");
assert.strictEqual(app.Parser.formatStepName("CONCLUSION", "regulation"), "Conclusão");

// 15) Validação opcional de invariantes genéricas sobre dados locais (src/js/local-data.js)
let localCheckSummary = "skipped";
if (CHECK_LOCAL) {
  const localPath = path.join(ROOT, "src", "js", "local-data.js");
  if (fs.existsSync(localPath)) {
    require(localPath);
    const localProducts = app.INITIAL_PRODUCTS || [];
    assert(localProducts.length > 0, "local-data.js deve conter ao menos 1 produto");
    for (const prod of localProducts) {
      assert.strictEqual("legacyRegulation" in prod, false, "legacyRegulation não deve existir no bundle local");
      for (const cov of prod.coverages || []) {
        assert.strictEqual("legacyRegulation" in cov, false, "legacyRegulation não deve existir nas coberturas locais");
      }
      // Garante que todos os sumarizadores rodam sem exceções em cada produto local
      app.Audit.runAudit(prod);
      app.Audit.summarizeCoveragesForDisplay(prod);
      app.Audit.summarizeCoverageDocsForDisplay(prod);
      app.Audit.summarizeRegulationBeneficiaryDocs(prod);
      app.Audit.summarizeCommunicationsForDisplay(prod);
      app.Audit.summarizeBeneficiaryTypes(prod);
      app.Audit.summarizeRemovedBeneficiaryDocs(prod);
      app.Audit.getReserveAboveIsInfo(prod);
    }
    const localSummary = app.Audit.summarizePortfolio(localProducts);
    localCheckSummary = `passed(${localSummary.totalProducts} products, ${localSummary.totalErps} erps, score=${localSummary.avgScore})`;
  } else {
    localCheckSummary = "no-local-data-file";
  }
}

console.log("ALL_TESTS_PASSED=true");
console.log("CHECKED_DOM_IDS=" + new Set(idMatches).size);
console.log("SAMPLE_PORTFOLIO_SCORE=" + summary.avgScore);
console.log("LOCAL_DATA_CHECK=" + localCheckSummary);
