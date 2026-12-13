#!/usr/bin/env node
"use strict";

/**
 * Sincroniza localmente os dados reais da máquina em `src/js/local-data.js`
 * (arquivo listado no `.gitignore` — NUNCA versionado no GitHub) a partir de:
 *   - documentacao/referencias/*.txt e *.json (configurações de produtos SUSEP)
 *   - documentacao/requisitos/lista-nomes-produtos.txt (catálogo de produtos ERP)
 *   - documentacao/requisitos/nomes-documentos-benefiiciarios.txt (docs e parentescos)
 *
 * Os arquivos versionados `src/js/sample-data.js` e `src/js/erp-catalog.js`
 * permanecem intactos com dados sintéticos de demonstração.
 *
 * Uso: node scripts/sync-dados.js
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REF_DIR = path.join(ROOT, "documentacao", "referencias");
const ERP_LIST_FILE = path.join(ROOT, "documentacao", "requisitos", "lista-nomes-produtos.txt");
const BENEF_DOCS_FILE = path.join(ROOT, "documentacao", "requisitos", "nomes-documentos-benefiiciarios.txt");
const OUT_LOCAL_BUNDLE = path.join(ROOT, "src", "js", "local-data.js");

// Reaproveita exatamente o Parser e o Audit da aplicação web
global.window = {};
require(path.join(ROOT, "src", "js", "parser.js"));
require(path.join(ROOT, "src", "js", "audit.js"));
const { Parser, Audit } = global.window.MotorApp;

function parseBeneficiaryDocsCatalog() {
  const docMap = {};
  const relMap = {};
  if (!fs.existsSync(BENEF_DOCS_FILE)) {
    return { docMap, relMap, docCount: 0, relCount: 0 };
  }
  const lines = fs.readFileSync(BENEF_DOCS_FILE, "utf8")
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const normalizeRelLabel = raw => {
    const up = String(raw || "").trim().toUpperCase();
    if (up === "CONJUGÊ" || up === "CONJUGE" || up === "CÔNJUGE") return "Cônjuge";
    if (up === "FILHO(A)") return "Filho(a)";
    if (up === "IRMÃO(A)" || up === "IRMAO(A)") return "Irmão(ã)";
    if (up === "MÃE" || up === "MAE") return "Mãe";
    if (up === "PAI") return "Pai";
    return raw;
  };

  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    const next = lines[i + 1] || "";
    const next2 = lines[i + 2] || "";

    // Padrão de documento: <docId numérico >= 10> seguido de <descrição longa>
    if (/^\d{2,}$/.test(cur) && next.length > 10 && !/^(CONFIGURADO|[A-Z_]+)$/.test(next)) {
      docMap[cur] = next;
    }

    // Padrão de parentesco: <relCode numérico 1-2 dígitos> -> <ENUM_MAIUSCULO> -> <Rótulo PT>
    if (/^\d{1,2}$/.test(cur) && /^[A-Z][A-Z_]+$/.test(next) && next !== "CONFIGURADO" && next2 && !/^\d+$/.test(next2)) {
      relMap[next] = { code: Number(cur), label: normalizeRelLabel(next2) };
    }
  }

  const orderedDocs = {};
  Object.keys(docMap).sort((a, b) => Number(a) - Number(b)).forEach(k => { orderedDocs[k] = docMap[k]; });
  return {
    docMap: orderedDocs,
    relMap,
    docCount: Object.keys(orderedDocs).length,
    relCount: Object.keys(relMap).length
  };
}

function loadLocalCatalogs() {
  let orderedErp = null;
  let erpCount = 0;

  if (fs.existsSync(ERP_LIST_FILE)) {
    const raw = fs.readFileSync(ERP_LIST_FILE, "utf8");
    const { map, count } = Parser.parseErpCatalogJson(raw);
    orderedErp = {};
    Object.keys(map)
      .sort((a, b) => Number(a) - Number(b))
      .forEach(k => { orderedErp[k] = map[k]; });
    erpCount = count;
  } else {
    console.warn(`[AVISO] Catálogo ERP não encontrado em ${ERP_LIST_FILE}; mantendo catálogo sintético padrão.`);
  }

  const benef = parseBeneficiaryDocsCatalog();
  return {
    erpCount,
    erpMap: orderedErp,
    benefDocMap: benef.docCount > 0 ? benef.docMap : null,
    benefRelMap: benef.relCount > 0 ? benef.relMap : null,
    benefDocCount: benef.docCount,
    benefRelCount: benef.relCount
  };
}

function loadLocalProducts() {
  if (!fs.existsSync(REF_DIR)) {
    return [];
  }

  const files = fs.readdirSync(REF_DIR)
    .filter(f => /\.(txt|json)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  if (files.length === 0) {
    return [];
  }

  const allProducts = [];
  const errors = [];

  for (const fname of files) {
    const fullPath = path.join(REF_DIR, fname);
    try {
      const raw = fs.readFileSync(fullPath, "utf8");
      const parsed = Parser.parseProductsJson(raw, fname);
      allProducts.push(...parsed);
    } catch (err) {
      errors.push({ file: fname, message: err.message });
    }
  }

  if (errors.length > 0) {
    console.error("\n[ERRO] Falha ao processar arquivo(s) em documentacao/referencias/:");
    errors.forEach(e => console.error(`  - ${e.file}: ${e.message}`));
    process.exit(1);
  }

  // Ordena por nome SUSEP e número SUSEP
  allProducts.sort((a, b) =>
    String(a.susepProductName).localeCompare(String(b.susepProductName), "pt-BR") ||
    String(a.susepProductNumber).localeCompare(String(b.susepProductNumber), "pt-BR")
  );

  return allProducts;
}

function main() {
  console.log("=== Sincronização Local de Dados · Motor de Produto SUSEP ===\n");
  const catalogs = loadLocalCatalogs();
  const products = loadLocalProducts();

  if (products.length === 0 && !catalogs.erpMap && !catalogs.benefDocMap) {
    console.log("[INFO] Nenhum arquivo local encontrado em documentacao/referencias/ ou documentacao/requisitos/.");
    console.log("[INFO] A aplicação usará automaticamente os dados sintéticos versionados em src/js/sample-data.js.");
    return;
  }

  const generatedAt = new Date().toISOString();
  const lines = [
    "// Dados locais sincronizados automaticamente por scripts/sync-dados.js",
    "// ATENÇÃO: arquivo listado no .gitignore — NÃO versionar no Git/GitHub.",
    `// Atualizado em: ${generatedAt}`,
    "window.MotorApp = window.MotorApp || {};",
    'window.MotorApp.DATA_SOURCE = "local";',
    `window.MotorApp.GENERATED_AT = ${JSON.stringify(generatedAt)};`
  ];

  if (catalogs.erpMap) {
    lines.push(`window.MotorApp.DEFAULT_ERP_CATALOG = ${JSON.stringify(catalogs.erpMap, null, 2)};`);
  }
  if (catalogs.benefDocMap) {
    lines.push(`window.MotorApp.DEFAULT_BENEFICIARY_DOC_CATALOG = ${JSON.stringify(catalogs.benefDocMap, null, 2)};`);
  }
  if (catalogs.benefRelMap) {
    lines.push(`window.MotorApp.DEFAULT_RELATIONSHIP_CATALOG = ${JSON.stringify(catalogs.benefRelMap, null, 2)};`);
  }
  if (products.length > 0) {
    lines.push(`window.MotorApp.INITIAL_PRODUCTS = ${JSON.stringify(products, null, 2)};`);
  }
  lines.push("");

  fs.writeFileSync(OUT_LOCAL_BUNDLE, lines.join("\n"), "utf8");

  if (catalogs.erpMap) {
    console.log(`[OK] Catálogo local sincronizado: ${catalogs.erpCount} produto(s), ${catalogs.benefDocCount} doc(s) beneficiário, ${catalogs.benefRelCount} parentesco(s)`);
  }

  if (products.length > 0) {
    const summary = Audit.summarizePortfolio(products);
    console.log(`[OK] Portfólio local sincronizado: ${summary.totalProducts} produto(s) SUSEP, ${summary.totalErps} produtos vinculados, ${summary.totalCovRows} registros de cobertura -> src/js/local-data.js\n`);

    for (const row of summary.rows) {
      const p = row.product;
      const profiles = (row.audit.parity.profiles || row.audit.parity.clusters || []).length;
      const flags = [
        row.hasFuncap ? "FUNCAP" : null,
        row.hasMonthlyEndorsement ? "EndossoMensal" : null,
        row.techOpinions.length ? row.techOpinions.map(t => Parser.formatTechnicalOpinion(t)).join("/") : null
      ].filter(Boolean).join(", ");
      console.log(
        `  • ${p.susepProductName} (${p.susepProductNumber})\n` +
        `    Ramo: ${p.branch} (${p.branchId}) | Produtos: ${p.erpProductIds.length} (${profiles} perfil[is]: ${row.audit.parity.classification}) | ` +
        `Coberturas × Causas: ${row.uniqueCovs} | Docs únicos: ${row.uniqueDocs} | Saúde: ${row.audit.score}/100` +
        (flags ? ` | Vistoria/Regras: ${flags}` : "")
      );
    }
    console.log(`\nScore médio de governança do portfólio local: ${summary.avgScore}/100`);
  }
}

main();
