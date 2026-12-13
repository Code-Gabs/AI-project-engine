(function (ns) {
  "use strict";

  const BENEFICIARY_LABELS = {
    THIRD: "Terceiro",
    STIPULATOR: "Estipulante",
    HEIRS: "Herdeiros",
    INSURED: "Segurado",
    REQUESTOR: "Reclamante",
    PROVIDER: "Prestador / Fornecedor",
    BENEFICIARY: "Beneficiário",
    LEGAL_HEIR: "Herdeiro Legal"
  };

  const RELATIONSHIP_LABELS = {
    SPOUSE: "Cônjuge",
    CHILD: "Filho(a)",
    SISTER_BROTHER: "Irmão(ã)",
    MOTHER: "Mãe",
    FATHER: "Pai"
  };

  const STEP_LABELS = {
    preRegulation: {
      STARTED: "Pré-aviso Criado",
      VALIDATION: "Validação",
      WAIT_DOCUMENTATION: "Aguardando Documentação Inicial",
      REVIEW: "Análise e Revisão",
      CONCLUSION: "Conclusão"
    },
    regulation: {
      PRE_REGULATION: "Pré-Análise",
      REGULATION: "Em Regulação",
      DECISION: "Decisão",
      BENEFICIARIES_INCLUSION: "Inclusão de Beneficiários",
      PAYMENT: "Pagamento",
      CONCLUSION: "Conclusão"
    }
  };

  const DEFAULT_PERSON_CODE_CATALOG = {};

  const TECHNICAL_OPINION_LABELS = {
    Inspection: "Vistoria",
    InspectionRcf: "Vistoria RCF",
    InspectionDfi: "Vistoria DFI",
    Medical: "Perícia Médica"
  };

  /**
   * Chave canônica única de uma combinação de cobertura no Motor SUSEP.
   * Inclui coverageGroupId e causeTypeId para distinguir ex.: MIP Grupo 0 (Invalidez) vs Grupo 5 (Morte).
   */
  function getCoverageKey(c) {
    if (!c) return "";
    return `${c.coverageId ?? ""}__${c.coverageGroupId ?? ""}__${c.causeTypeId ?? ""}__${c.causeType || ""}`;
  }

  function formatBeneficiary(code) {
    if (!code) return "—";
    const key = String(code).trim().toUpperCase();
    return BENEFICIARY_LABELS[key] || BENEFICIARY_LABELS[code] || String(code);
  }

  function formatRelationship(codeOrEnum) {
    if (codeOrEnum === undefined || codeOrEnum === null || codeOrEnum === "") return "—";
    const key = String(codeOrEnum).trim().toUpperCase();
    const cat = ns.DEFAULT_RELATIONSHIP_CATALOG || {};
    if (cat[key] && cat[key].label) return cat[key].label;
    if (RELATIONSHIP_LABELS[key]) return RELATIONSHIP_LABELS[key];
    // Tenta localizar pelo relationshipCode numérico
    const num = Number(codeOrEnum);
    if (!Number.isNaN(num)) {
      const found = Object.values(cat).find(v => Number(v.code) === num);
      if (found && found.label) return found.label;
    }
    return String(codeOrEnum);
  }

  function formatBeneficiaryDocName(docId, extraDocMap) {
    if (docId === undefined || docId === null || docId === "") return null;
    const key = String(docId).trim();
    const cat = ns.DEFAULT_BENEFICIARY_DOC_CATALOG || {};
    if (cat[key]) return cat[key];
    if (extraDocMap && extraDocMap[key]) return extraDocMap[key];
    return null;
  }

  function formatStepName(codeOrName, phase) {
    if (!codeOrName) return "—";
    const key = String(codeOrName).trim().toUpperCase();
    if (phase && STEP_LABELS[phase] && STEP_LABELS[phase][key]) {
      return STEP_LABELS[phase][key];
    }
    return STEP_LABELS.preRegulation[key] || STEP_LABELS.regulation[key] || String(codeOrName);
  }

  function formatPersonCode(code, customMap) {
    if (code === undefined || code === null || code === "") return "—";
    const key = String(code).trim();
    const mapped = (customMap && customMap[key]) || (ns.DEFAULT_PERSON_CODE_CATALOG && ns.DEFAULT_PERSON_CODE_CATALOG[key]) || DEFAULT_PERSON_CODE_CATALOG[key];
    if (mapped && String(mapped).trim()) {
      return String(mapped).trim();
    }
    return `Pessoa #${key} (sem nome mapeado)`;
  }

  function formatTechnicalOpinion(code) {
    return TECHNICAL_OPINION_LABELS[code] || String(code || "Vistoria");
  }

  function formatDuration(value, type, longForm = true) {
    if (value === undefined || value === null || value === "") return "—";
    const n = Number(value);
    const t = String(type ?? "DAY").toUpperCase();
    if (t === "DAY" || t === "DAYS" || t === "3") {
      return longForm ? `${value} ${n === 1 ? "dia" : "dias"}` : `${value}d`;
    }
    if (t === "MONTH" || t === "MONTHS") {
      return longForm ? `${value} ${n === 1 ? "mês" : "meses"}` : `${value}m`;
    }
    if (t === "YEAR" || t === "YEARS") {
      return longForm ? `${value} ${n === 1 ? "ano" : "anos"}` : `${value}a`;
    }
    return `${value} (${type})`;
  }

  function formatDeadline(dl, longForm = true) {
    if (!dl || dl.value === undefined || dl.value === null) return "—";
    return formatDuration(dl.value, dl.type, longForm);
  }

  function formatBusinessDay(code) {
    const c = String(code || "").toUpperCase();
    if (c === "CALENDAR_DAY") return "dias corridos";
    if (c === "BUSINESS_DAY") return "dias úteis";
    return "";
  }

  function formatWaitingPeriod(wp, withDetails = false) {
    if (!wp || !wp.hasWaitingPeriod) return "Sem carência";
    const base = formatDuration(wp.value, wp.type, true);
    if (!withDetails) return base;
    const bDay = formatBusinessDay(wp.businessDay);
    const parts = [base + (bDay ? ` (${bDay})` : "")];
    if (wp.description) parts.push(wp.description);
    return parts.join(" — ");
  }

  function formatLimitationPeriod(lp) {
    if (!lp) return "Padrão legal";
    if (typeof lp === "object") {
      if (lp.hasLimitationPeriod === false) return "Padrão legal";
      if (lp.value !== undefined && lp.value !== null) {
        const dur = formatDuration(lp.value, lp.type, true);
        return lp.description ? `${dur} — ${lp.description}` : dur;
      }
      if (lp.description) return String(lp.description);
      return "Padrão legal";
    }
    return String(lp);
  }

  /**
   * Identifica quais coverageIds possuem múltiplos coverageGroupId no produto.
   */
  function getMultiGroupCoverageIds(prod) {
    const byId = new Map();
    (prod?.coverages || []).forEach(c => {
      const id = String(c.coverageId);
      if (!byId.has(id)) byId.set(id, new Set());
      byId.get(id).add(String(c.coverageGroupId ?? ""));
    });
    const multi = new Set();
    for (const [id, groups] of byId.entries()) {
      if (groups.size > 1) multi.add(id);
    }
    return multi;
  }

  /**
   * Rótulo amigável de negócio para coberturas diferenciadas por coverageGroupId
   * (ex.: MIP Grupo 0 = Invalidez, MIP Grupo 5 = Morte).
   */
  function getCoverageSubtypeLabel(cov) {
    if (!cov) return "";
    const gid = Number(cov.coverageGroupId);
    const docText = (cov.documentation || []).map(d => String(d.type || "")).join(" ");
    if (gid === 5 || /ÓBITO|OBITO|NECROSC/i.test(docText)) return "Morte";
    if (gid === 0 && /INVALIDEZ|RELATÓRIO MÉDICO|RELATORIO MEDICO/i.test(docText)) return "Invalidez";
    if (gid === 7) return "Invalidez";
    if (gid === 10) return "DFI";
    return `Grupo ${cov.coverageGroupId ?? "—"}`;
  }

  function formatCoverageDisplayName(cov, multiGroupIds) {
    if (!cov) return "Cobertura";
    const base = cov.coverageName || String(cov.coverageId || "Cobertura");
    const hasMulti = multiGroupIds && multiGroupIds.has(String(cov.coverageId));
    if (!hasMulti) return base;
    const sub = getCoverageSubtypeLabel(cov);
    if (sub.startsWith("Grupo ")) return `${base} (${sub})`;
    return `${base} — ${sub} (Grupo ${cov.coverageGroupId})`;
  }

  /**
   * Converte tipos do MongoDB Extended JSON (Shell / Studio 3T / Compass)
   * para JSON padrão antes do JSON.parse.
   */
  function sanitizeMongoJson(raw) {
    return String(raw || "")
      .replace(/^\uFEFF/, "")
      .replace(/ObjectId\(\s*"([^"]+)"\s*\)/g, '"$1"')
      .replace(/ObjectId\(\s*'([^']+)'\s*\)/g, '"$1"')
      .replace(/NumberInt\(\s*"?(-?\d+)"?\s*\)/g, "$1")
      .replace(/NumberLong\(\s*"?(-?\d+)"?\s*\)/g, "$1")
      .replace(/NumberDecimal\(\s*"([^"]+)"\s*\)/g, "$1")
      .replace(/ISODate\(\s*"([^"]+)"\s*\)/g, '"$1"')
      .replace(/ISODate\(\s*'([^']+)'\s*\)/g, '"$1"')
      .replace(/UUID\(\s*"([^"]+)"\s*\)/g, '"$1"')
      .replace(/Timestamp\(\s*(\d+)\s*,\s*(\d+)\s*\)/g, '"$1:$2"');
  }

  /**
   * Normaliza formatos Extended JSON v2 ({ "$oid": "..." }, { "$date": "..." }, { "$numberInt": "1" })
   */
  function unwrapExtendedJsonObjects(value) {
    if (Array.isArray(value)) {
      return value.map(unwrapExtendedJsonObjects);
    }
    if (value && typeof value === "object") {
      const keys = Object.keys(value);
      if (keys.length === 1) {
        if ("$oid" in value) return String(value.$oid);
        if ("$date" in value) {
          return typeof value.$date === "object" && value.$date.$numberLong
            ? new Date(Number(value.$date.$numberLong)).toISOString()
            : String(value.$date);
        }
        if ("$numberInt" in value) return Number(value.$numberInt);
        if ("$numberLong" in value) return Number(value.$numberLong);
        if ("$numberDouble" in value) return Number(value.$numberDouble);
        if ("$numberDecimal" in value) return Number(value.$numberDecimal);
      }
      const out = {};
      for (const k of keys) {
        out[k] = unwrapExtendedJsonObjects(value[k]);
      }
      return out;
    }
    return value;
  }

  /**
   * Extrai múltiplos objetos ou arrays JSON concatenados em uma mesma string
   * (suporta 1 doc, array [...], NDJSON ou vários blocos `{ ... }\n{ ... }`).
   */
  function parseMultiJson(raw) {
    const clean = sanitizeMongoJson(raw).trim();
    if (!clean) return [];

    try {
      const direct = unwrapExtendedJsonObjects(JSON.parse(clean));
      return Array.isArray(direct) ? direct : [direct];
    } catch (_) {
      // Continua para extração de múltiplos blocos JSON concatenados
    }

    const items = [];
    let inString = false;
    let escapeNext = false;
    let depth = 0;
    let startIdx = -1;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inString) {
        if (escapeNext) {
          escapeNext = false;
        } else if (ch === "\\") {
          escapeNext = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === "{" || ch === "[") {
        if (depth === 0) startIdx = i;
        depth++;
      } else if (ch === "}" || ch === "]") {
        depth--;
        if (depth === 0 && startIdx !== -1) {
          const chunk = clean.slice(startIdx, i + 1);
          const parsed = unwrapExtendedJsonObjects(JSON.parse(chunk));
          if (Array.isArray(parsed)) {
            items.push(...parsed);
          } else {
            items.push(parsed);
          }
          startIdx = -1;
        }
      }
    }

    if (items.length === 0) {
      throw new Error("Não foi possível identificar nenhum bloco JSON válido.");
    }
    return items;
  }

  /**
   * Normaliza um produto SUSEP garantindo campos seguros e descartando o campo obsoleto legacyRegulation
   * tanto na raiz quanto em todas as coberturas filhas.
   */
  function normalizeProduct(rawProd) {
    const p = rawProd && typeof rawProd === "object" ? rawProd : {};
    const { legacyRegulation: _dropRootLegacy, ...cleanProd } = p;
    const coverages = Array.isArray(cleanProd.coverages) ? cleanProd.coverages : [];
    let erpIds = Array.isArray(cleanProd.erpProductIds) ? [...cleanProd.erpProductIds] : [];
    if (erpIds.length === 0 && coverages.length > 0) {
      erpIds = Array.from(new Set(coverages.map(c => c.product).filter(v => v !== undefined && v !== null)));
    }

    return {
      ...cleanProd,
      _id: cleanProd._id || `local-${Math.random().toString(36).slice(2, 10)}`,
      _sourceFile: cleanProd._sourceFile || null,
      susepProductNumber: cleanProd.susepProductNumber || "Sem número SUSEP",
      susepProductName: cleanProd.susepProductName || cleanProd.susepProductNumber || "Produto SUSEP",
      active: cleanProd.active !== undefined ? Boolean(cleanProd.active) : true,
      branch: cleanProd.branch || "Ramo não informado",
      branchId: cleanProd.branchId ?? null,
      erpProductIds: erpIds,
      allowedCauseClassificationTypesIds: Array.isArray(cleanProd.allowedCauseClassificationTypesIds) ? cleanProd.allowedCauseClassificationTypesIds : [],
      allowedFollowTypesIds: Array.isArray(cleanProd.allowedFollowTypesIds) ? cleanProd.allowedFollowTypesIds : [],
      allowedMovementsIds: Array.isArray(cleanProd.allowedMovementsIds) ? cleanProd.allowedMovementsIds : [],
      allowedStatusesIds: Array.isArray(cleanProd.allowedStatusesIds) ? cleanProd.allowedStatusesIds : [],
      stipulator: Array.isArray(cleanProd.stipulator) ? cleanProd.stipulator : [],
      isExceededErpIds: Array.isArray(cleanProd.isExceededErpIds) ? cleanProd.isExceededErpIds : [],
      coverages: coverages.map(c => {
        const { legacyRegulation: _dropCovLegacy, ...cleanCov } = c || {};
        return {
          ...cleanCov,
          documentation: Array.isArray(cleanCov.documentation) ? cleanCov.documentation : [],
          steps: {
            preRegulation: Array.isArray(cleanCov.steps?.preRegulation) ? cleanCov.steps.preRegulation : [],
            regulation: Array.isArray(cleanCov.steps?.regulation) ? cleanCov.steps.regulation : []
          },
          refusedReasons: Array.isArray(cleanCov.refusedReasons) ? cleanCov.refusedReasons : [],
          communications: Array.isArray(cleanCov.communications) ? cleanCov.communications : [],
          reiterations: Array.isArray(cleanCov.reiterations) ? cleanCov.reiterations : [],
          beneficiaryTypes: Array.isArray(cleanCov.beneficiaryTypes) ? cleanCov.beneficiaryTypes : [],
          regulationBeneficiaryDocuments: Array.isArray(cleanCov.regulationBeneficiaryDocuments) ? cleanCov.regulationBeneficiaryDocuments : [],
          removeInsuredDocumentsErpIds: Array.isArray(cleanCov.removeInsuredDocumentsErpIds) ? cleanCov.removeInsuredDocumentsErpIds : [],
          removeBeneficiaryDocumentsErpIds: Array.isArray(cleanCov.removeBeneficiaryDocumentsErpIds) ? cleanCov.removeBeneficiaryDocumentsErpIds : [],
          policyConditions: cleanCov.policyConditions || {},
          eligibleForFuncap: Boolean(cleanCov.eligibleForFuncap),
          funcapPaymentDeadLine: cleanCov.funcapPaymentDeadLine || null,
          isMonthlyEndorsement: Boolean(cleanCov.isMonthlyEndorsement),
          reportPendingDeadLine: cleanCov.reportPendingDeadLine || null
        };
      })
    };
  }

  /**
   * Analisa JSON de produtos SUSEP (1 ou vários documentos).
   */
  function parseProductsJson(raw, sourceFile) {
    const blocks = parseMultiJson(raw);
    const extracted = [];

    for (const item of blocks) {
      if (item && Array.isArray(item.coverages)) {
        const norm = normalizeProduct(item);
        if (sourceFile) norm._sourceFile = sourceFile;
        extracted.push(norm);
      } else if (item && Array.isArray(item.data)) {
        for (const inner of item.data) {
          if (inner && Array.isArray(inner.coverages)) {
            const norm = normalizeProduct(inner);
            if (sourceFile) norm._sourceFile = sourceFile;
            extracted.push(norm);
          }
        }
      }
    }

    if (extracted.length === 0) {
      throw new Error("Estrutura não reconhecida: esperado ao menos um produto com campo 'coverages'.");
    }
    return extracted;
  }

  /**
   * Analisa catálogo de nomes ERP (aceita páginas da API concatenadas, array [{code,name}] ou objeto {code:name}).
   */
  function parseErpCatalogJson(raw) {
    const blocks = parseMultiJson(raw);
    const map = {};
    let count = 0;

    for (const item of blocks) {
      if (item && Array.isArray(item.data)) {
        for (const entry of item.data) {
          if (entry && entry.code !== undefined && entry.name) {
            map[String(entry.code)] = String(entry.name).trim();
            count++;
          }
        }
      } else if (item && item.code !== undefined && item.name) {
        map[String(item.code)] = String(item.name).trim();
        count++;
      } else if (item && typeof item === "object" && !Array.isArray(item)) {
        for (const [k, v] of Object.entries(item)) {
          if (/^\d+$/.test(k) && typeof v === "string" && v.trim()) {
            map[k] = v.trim();
            count++;
          }
        }
      }
    }

    if (count === 0) {
      throw new Error("Nenhum par { code, name } de Produto foi encontrado no conteúdo.");
    }
    return { map, count };
  }

  ns.DEFAULT_PERSON_CODE_CATALOG = ns.DEFAULT_PERSON_CODE_CATALOG || { ...DEFAULT_PERSON_CODE_CATALOG };

  ns.Parser = {
    BENEFICIARY_LABELS,
    RELATIONSHIP_LABELS,
    STEP_LABELS,
    getCoverageKey,
    getMultiGroupCoverageIds,
    getCoverageSubtypeLabel,
    formatCoverageDisplayName,
    formatBeneficiary,
    formatRelationship,
    formatBeneficiaryDocName,
    formatStepName,
    formatPersonCode,
    formatTechnicalOpinion,
    formatDuration,
    formatDeadline,
    formatBusinessDay,
    formatWaitingPeriod,
    formatLimitationPeriod,
    sanitizeMongoJson,
    parseMultiJson,
    normalizeProduct,
    parseProductsJson,
    parseErpCatalogJson
  };
})(window.MotorApp = window.MotorApp || {});
