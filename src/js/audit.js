(function (ns) {
  "use strict";

  function covKey(c) {
    return ns.Parser ? ns.Parser.getCoverageKey(c) : `${c.coverageId}__${c.coverageGroupId ?? ""}__${c.causeTypeId ?? ""}__${c.causeType || ""}`;
  }

  function multiGroups(prod) {
    return ns.Parser ? ns.Parser.getMultiGroupCoverageIds(prod) : new Set();
  }

  function covDisplayName(c, multi) {
    return ns.Parser ? ns.Parser.formatCoverageDisplayName(c, multi) : (c.coverageName || String(c.coverageId || ""));
  }

  function waitingLabel(cov) {
    if (ns.Parser) return ns.Parser.formatWaitingPeriod(cov.policyConditions?.waitingPeriod, false);
    const wp = cov.policyConditions?.waitingPeriod;
    return wp?.hasWaitingPeriod ? `${wp.value} ${wp.type}` : "Sem carência";
  }

  function inspectionLabel(cov) {
    if (!cov.isTechnicalOpinion) return "Não exige vistoria";
    return ns.Parser ? ns.Parser.formatTechnicalOpinion(cov.technicalOpinionType) : (cov.technicalOpinionType || "Vistoria");
  }

  function formatErpGroupLabel(erps) {
    if (!erps || erps.length === 0) return "Produto";
    if (erps.length === 1) return `Produto ${erps[0]}`;
    if (erps.length <= 3) return `Produtos ${erps.join(", ")}`;
    return `${erps.length} produtos (${erps.slice(0, 3).join(", ")}…)`;
  }

  function buildCoverageSignature(cov) {
    const docIds = (cov.documentation || [])
      .map(d => `${d.erpDocumentId}:${d.isRequired ? 1 : 0}:${d.isActive !== false ? 1 : 0}`)
      .sort()
      .join(",");
    const regDays = cov.totalRegulatoryTime?.value ?? "";
    const repDays = cov.reportPendingDeadLine?.value ?? "";
    const funcap = cov.eligibleForFuncap ? `F:${cov.funcapPaymentDeadLine?.value ?? ""}` : "F:0";
    const endor = cov.isMonthlyEndorsement ? "E:1" : "E:0";
    const tech = cov.isTechnicalOpinion ? `T:${cov.technicalOpinionType || "1"}` : "T:0";
    const wait = waitingLabel(cov);
    const ded = cov.policyConditions?.deductible?.hasDeductible ? "1" : "0";
    const preCount = (cov.steps?.preRegulation || []).length;
    const regCount = (cov.steps?.regulation || []).length;
    return [
      covKey(cov),
      cov.active !== false,
      regDays,
      repDays,
      funcap,
      endor,
      tech,
      wait,
      ded,
      `${preCount}/${regCount}`,
      docIds
    ].join("|");
  }

  /**
   * Compara duas configurações de cobertura com a mesma chave canônica e lista diferenças legíveis.
   */
  function diffCoveragePair(a, b) {
    const diffs = [];
    const wA = waitingLabel(a);
    const wB = waitingLabel(b);
    if (wA !== wB) diffs.push(`Carência (${wA} vs. ${wB})`);

    const dA = Boolean(a.policyConditions?.deductible?.hasDeductible);
    const dB = Boolean(b.policyConditions?.deductible?.hasDeductible);
    if (dA !== dB) diffs.push(`Franquia (${dA ? "Sim" : "Não"} vs. ${dB ? "Sim" : "Não"})`);

    const tA = a.totalRegulatoryTime?.value ?? "—";
    const tB = b.totalRegulatoryTime?.value ?? "—";
    if (tA !== tB) diffs.push(`Prazo regulatório (${tA} dias vs. ${tB} dias)`);

    const docsA = (a.documentation || []).map(d => d.erpDocumentId).sort().join(",");
    const docsB = (b.documentation || []).map(d => d.erpDocumentId).sort().join(",");
    if (docsA !== docsB) {
      diffs.push(`Documentos (${(a.documentation || []).length} vs. ${(b.documentation || []).length})`);
    }

    if (Boolean(a.eligibleForFuncap) !== Boolean(b.eligibleForFuncap)) {
      diffs.push(`FUNCAP (${a.eligibleForFuncap ? "Sim" : "Não"} vs. ${b.eligibleForFuncap ? "Sim" : "Não"})`);
    }
    if (Boolean(a.isMonthlyEndorsement) !== Boolean(b.isMonthlyEndorsement)) {
      diffs.push(`Endosso mensal (${a.isMonthlyEndorsement ? "Sim" : "Não"} vs. ${b.isMonthlyEndorsement ? "Sim" : "Não"})`);
    }
    const vA = inspectionLabel(a);
    const vB = inspectionLabel(b);
    if (vA !== vB) {
      diffs.push(`Tipo de Vistoria (${vA} vs. ${vB})`);
    }
    if (Boolean(a.active !== false) !== Boolean(b.active !== false)) {
      diffs.push(`Status (${a.active !== false ? "Ativa" : "Inativa"} vs. ${b.active !== false ? "Ativa" : "Inativa"})`);
    }
    return diffs;
  }

  /**
   * Agrupa erpProductIds com configuração 100% idêntica em Perfis ERP
   * e gera diagnóstico legível citando os códigos ERP reais e o nome amigável da cobertura.
   */
  function computeErpClusters(prod) {
    const erps = prod.erpProductIds || [];
    const covs = prod.coverages || [];
    const multi = multiGroups(prod);

    if (erps.length <= 1) {
      const singleCovs = erps.length === 1 ? covs.filter(c => String(c.product) === String(erps[0])) : [];
      const singleList = erps.length === 1 ? [{
        index: 1,
        erps: [erps[0]],
        erpGroupLabel: formatErpGroupLabel([erps[0]]),
        coverages: singleCovs,
        coverageKeys: new Set(singleCovs.map(covKey)),
        label: singleCovs.map(c => c.coverageName).filter((v, i, a) => a.indexOf(v) === i).join(" + ") || "Configuração única"
      }] : [];
      return {
        classification: "single",
        profiles: singleList,
        clusters: singleList,
        diffs: []
      };
    }

    const bySig = new Map();
    for (const erp of erps) {
      const list = covs.filter(c => String(c.product) === String(erp));
      const sig = list.map(buildCoverageSignature).sort().join("||");
      if (!bySig.has(sig)) {
        const names = Array.from(new Set(list.map(c => c.coverageName).filter(Boolean)));
        bySig.set(sig, {
          erps: [erp],
          coverages: list,
          coverageKeys: new Set(list.map(covKey)),
          label: names.length ? names.slice(0, 2).join(" + ") + (names.length > 2 ? ` (+${names.length - 2})` : "") : "Sem coberturas"
        });
      } else {
        bySig.get(sig).erps.push(erp);
      }
    }

    const profiles = Array.from(bySig.values())
      .sort((a, b) => b.erps.length - a.erps.length)
      .map((pl, idx) => ({
        ...pl,
        index: idx + 1,
        erpGroupLabel: formatErpGroupLabel(pl.erps)
      }));

    if (profiles.length === 1) {
      return { classification: "identical", profiles, clusters: profiles, diffs: [] };
    }

    let hasRuleConflict = false;
    const diffs = [];
    const base = profiles[0];
    const baseMap = new Map(base.coverages.map(c => [covKey(c), c]));

    for (let i = 1; i < profiles.length; i++) {
      const other = profiles[i];
      const otherMap = new Map(other.coverages.map(c => [covKey(c), c]));
      const sharedKeys = [...baseMap.keys()].filter(k => otherMap.has(k));

      if (sharedKeys.length > 0) {
        for (const k of sharedKeys) {
          const d = diffCoveragePair(baseMap.get(k), otherMap.get(k));
          if (d.length > 0) {
            hasRuleConflict = true;
            const c = baseMap.get(k);
            diffs.push(`${base.erpGroupLabel} vs. ${other.erpGroupLabel} · ${covDisplayName(c, multi)} (${c.causeType || "Geral"}): ${d.join(", ")}`);
          }
        }
      }

      const onlyInBase = [...baseMap.keys()].filter(k => !otherMap.has(k));
      const onlyInOther = [...otherMap.keys()].filter(k => !baseMap.has(k));
      if (onlyInBase.length > 0 || onlyInOther.length > 0) {
        if (sharedKeys.length > 0) hasRuleConflict = true;
        const bNames = Array.from(new Set(onlyInBase.map(k => baseMap.get(k).coverageName)));
        const oNames = Array.from(new Set(onlyInOther.map(k => otherMap.get(k).coverageName)));
        diffs.push(`Coberturas diferentes por produto: ${base.erpGroupLabel} possui [${bNames.join(", ") || "—"}] enquanto ${other.erpGroupLabel} possui [${oNames.join(", ") || "—"}]`);
      }
    }

    return {
      classification: hasRuleConflict ? "conflicting" : "distinct-profiles",
      profiles,
      clusters: profiles,
      diffs
    };
  }

  /**
   * Organiza as coberturas de um Produto SUSEP pela hierarquia natural de negócio:
   * Cobertura -> Tipos de Causa, consolidando documentos, prazos, vistoria e eventuais variações entre ERPs.
   */
  function summarizeCoveragesForDisplay(prod, erpFilter = "all") {
    const multi = multiGroups(prod);
    const allCovs = (prod?.coverages || []).filter(c =>
      erpFilter === "all" || String(c.product) === String(erpFilter)
    );

    // 1. Agrupa por chave canônica (Cobertura + Grupo + Tipo de Causa)
    const byCauseKey = new Map();
    for (const c of allCovs) {
      const k = covKey(c);
      if (!byCauseKey.has(k)) {
        byCauseKey.set(k, { key: k, sample: c, items: [c], erps: [c.product] });
      } else {
        const entry = byCauseKey.get(k);
        entry.items.push(c);
        if (!entry.erps.includes(c.product)) entry.erps.push(c.product);
      }
    }

    // 2. Agrupa por Cobertura pai (coverageId + coverageGroupId + coverageName)
    const byParent = new Map();
    for (const entry of byCauseKey.values()) {
      const c = entry.sample;
      const parentKey = `${c.coverageId ?? ""}__${c.coverageGroupId ?? ""}__${String(c.coverageName || "").trim().toUpperCase()}`;
      if (!byParent.has(parentKey)) {
        byParent.set(parentKey, {
          parentKey,
          coverageId: c.coverageId,
          coverageGroupId: c.coverageGroupId,
          displayName: covDisplayName(c, multi),
          causes: [],
          erpsSet: new Set()
        });
      }

      const docs = c.documentation || [];
      const insuredCount = docs.filter(d => d.isInsuredDocument).length;
      const beneficiaryCount = docs.filter(d => d.isBeneficiaryDocument && !d.isInsuredDocument).length;
      const internalCount = docs.filter(d => d.isInternalDocument).length;
      const requiredCount = docs.filter(d => d.isRequired).length;

      // Verifica se há variação de regras entre os ERPs desta mesma cobertura/causa
      const sigGroups = new Map();
      for (const item of entry.items) {
        const sig = buildCoverageSignature(item);
        if (!sigGroups.has(sig)) sigGroups.set(sig, { sample: item, erps: [item.product] });
        else sigGroups.get(sig).erps.push(item.product);
      }

      const erpDiffs = [];
      if (sigGroups.size > 1) {
        const variants = Array.from(sigGroups.values()).sort((a, b) => b.erps.length - a.erps.length);
        const baseVar = variants[0];
        for (let i = 1; i < variants.length; i++) {
          const otherVar = variants[i];
          const pairDiffs = diffCoveragePair(baseVar.sample, otherVar.sample);
          if (pairDiffs.length > 0) {
            erpDiffs.push(`${formatErpGroupLabel(baseVar.erps)} vs. ${formatErpGroupLabel(otherVar.erps)}: ${pairDiffs.join(", ")}`);
          }
        }
      }

      const parent = byParent.get(parentKey);
      entry.erps.forEach(id => parent.erpsSet.add(id));
      parent.causes.push({
        key: entry.key,
        sample: c,
        causeType: c.causeType || "Geral",
        causeTypeId: c.causeTypeId,
        erps: [...entry.erps].sort((a, b) => Number(a) - Number(b)),
        docsCount: docs.length,
        requiredCount,
        insuredCount,
        beneficiaryCount,
        internalCount,
        waitingText: waitingLabel(c),
        inspectionText: inspectionLabel(c),
        hasInspection: Boolean(c.isTechnicalOpinion),
        hasFuncap: Boolean(c.eligibleForFuncap),
        hasMonthlyEndorsement: Boolean(c.isMonthlyEndorsement),
        erpDiffs
      });
    }

    return Array.from(byParent.values()).map(g => ({
      ...g,
      erps: Array.from(g.erpsSet).sort((a, b) => Number(a) - Number(b))
    }));
  }

  function buildDocsListSignature(list) {
    return (Array.isArray(list) ? list : [])
      .filter(Boolean)
      .map(d => [
        d.erpDocumentId ?? "",
        d.isRequired ? 1 : 0,
        d.isActive !== false ? 1 : 0,
        d.isInsuredDocument ? 1 : 0,
        d.isBeneficiaryDocument ? 1 : 0,
        d.isInternalDocument ? 1 : 0,
        d.requiresDataValidation ? 1 : 0,
        d.isReportDocument ? 1 : 0
      ].join(":"))
      .sort()
      .join("||");
  }

  /**
   * Consolida os documentos configurados (`documentation`) por cobertura canônica,
   * preservando todos os códigos de produto vinculados e detectando eventuais variações entre produtos.
   */
  function summarizeCoverageDocsForDisplay(prod, erpFilter = "all") {
    const multi = multiGroups(prod);
    const allCovs = (prod?.coverages || []).filter(c =>
      erpFilter === "all" || String(c.product) === String(erpFilter)
    );

    const byCovMap = new Map();
    const scopeProductsSet = new Set();

    for (const c of allCovs) {
      const ck = covKey(c);
      const docs = Array.isArray(c.documentation) ? c.documentation : [];
      const docSig = buildDocsListSignature(docs);
      if (c.product !== undefined && c.product !== null) {
        scopeProductsSet.add(c.product);
      }

      if (!byCovMap.has(ck)) {
        byCovMap.set(ck, {
          key: ck,
          sample: c,
          coverageId: c.coverageId,
          coverageGroupId: c.coverageGroupId,
          displayName: covDisplayName(c, multi),
          causeType: c.causeType || "Geral",
          erpsSet: new Set(),
          variantsMap: new Map()
        });
      }
      const entry = byCovMap.get(ck);
      if (c.product !== undefined && c.product !== null) {
        entry.erpsSet.add(c.product);
      }

      if (!entry.variantsMap.has(docSig)) {
        entry.variantsMap.set(docSig, {
          sig: docSig,
          erpsSet: new Set(c.product !== undefined && c.product !== null ? [c.product] : []),
          docs: [...docs]
        });
      } else if (c.product !== undefined && c.product !== null) {
        entry.variantsMap.get(docSig).erpsSet.add(c.product);
      }
    }

    const byCoverage = Array.from(byCovMap.values()).map(entry => {
      const erps = Array.from(entry.erpsSet).sort((a, b) => Number(a) - Number(b));
      const variants = Array.from(entry.variantsMap.values())
        .map(v => {
          const sortedErps = Array.from(v.erpsSet).sort((a, b) => Number(a) - Number(b));
          return {
            sig: v.sig,
            erps: sortedErps,
            erpGroupLabel: formatErpGroupLabel(sortedErps),
            docs: v.docs
          };
        })
        .sort((a, b) => b.erps.length - a.erps.length || Number(a.erps[0] ?? 0) - Number(b.erps[0] ?? 0));

      return {
        key: entry.key,
        sample: entry.sample,
        coverageId: entry.coverageId,
        coverageGroupId: entry.coverageGroupId,
        displayName: entry.displayName,
        causeType: entry.causeType,
        erps,
        docs: variants[0]?.docs || [],
        variants,
        hasErpVariation: variants.length > 1
      };
    });

    const scopeProducts = Array.from(scopeProductsSet).sort((a, b) => Number(a) - Number(b));
    return {
      byCoverage,
      stats: {
        totalCoverages: byCoverage.length,
        totalProductsInScope: scopeProducts.length,
        scopeProducts,
        hasAnyVariation: byCoverage.some(c => c.hasErpVariation)
      }
    };
  }

  function buildCommItemSignature(cm) {
    const contacts = (Array.isArray(cm?.contacts) ? cm.contacts : [])
      .map(ct => `${ct.type ?? ""}|${ct.identification || ""}|${ct.name || ""}`)
      .sort()
      .join(";");
    return `${cm?.routingKey || ""}|${cm?.title || ""}|${cm?.tenant || ""}|${contacts}`;
  }

  function buildCommListSignature(list) {
    return (list || []).map(buildCommItemSignature).join("||");
  }

  function annotateCommEntries(list) {
    const raw = Array.isArray(list) ? list : [];
    const counts = new Map();
    for (const cm of raw) {
      const sig = buildCommItemSignature(cm);
      counts.set(sig, (counts.get(sig) || 0) + 1);
    }
    const seen = new Set();
    const items = [];
    let duplicateEntriesCount = 0;
    let withTitleCount = 0;
    let withContactsCount = 0;
    let withTenantCount = 0;

    for (const cm of raw) {
      const sig = buildCommItemSignature(cm);
      if (seen.has(sig)) {
        duplicateEntriesCount++;
        continue;
      }
      seen.add(sig);
      const totalOcc = counts.get(sig) || 1;
      const contacts = Array.isArray(cm.contacts) ? cm.contacts : [];
      const title = cm.title ? String(cm.title).trim() : null;
      const tenant = cm.tenant ? String(cm.tenant).trim() : null;
      if (title) withTitleCount++;
      if (contacts.length > 0) withContactsCount++;
      if (tenant) withTenantCount++;
      items.push({
        routingKey: cm.routingKey || "",
        title,
        tenant,
        contacts,
        occurrenceCount: totalOcc,
        isDuplicate: totalOcc > 1
      });
    }

    return {
      items,
      rawCount: raw.length,
      duplicateEntriesCount,
      withTitleCount,
      withContactsCount,
      withTenantCount
    };
  }

  /**
   * Consolida todas as configurações de communications (Routing Keys / E-mail)
   * percorrendo TODAS as coberturas e ERPs do produto (não apenas a primeira cobertura).
   */
  function summarizeCommunicationsForDisplay(prod, erpFilter = "all") {
    const multi = multiGroups(prod);
    const allCovs = (prod?.coverages || []).filter(c =>
      erpFilter === "all" || String(c.product) === String(erpFilter)
    );

    const byCovMap = new Map();
    const byProfileMap = new Map();
    const uniqueRkSet = new Set();
    const uniqueTitleSet = new Set();
    const uniqueContactSet = new Set();
    const uniqueTenantSet = new Set();

    for (const c of allCovs) {
      const ck = covKey(c);
      const displayName = covDisplayName(c, multi);
      const causeType = c.causeType || "Geral";
      const comms = Array.isArray(c.communications) ? c.communications : [];
      const listSig = buildCommListSignature(comms);

      for (const cm of comms) {
        if (cm.routingKey) uniqueRkSet.add(cm.routingKey);
        if (cm.title && String(cm.title).trim()) uniqueTitleSet.add(String(cm.title).trim());
        if (cm.tenant && String(cm.tenant).trim()) uniqueTenantSet.add(String(cm.tenant).trim());
        (cm.contacts || []).forEach(ct => {
          const id = ct.identification || ct.name;
          if (id) uniqueContactSet.add(String(id).trim().toLowerCase());
        });
      }

      if (!byCovMap.has(ck)) {
        byCovMap.set(ck, {
          key: ck,
          coverageId: c.coverageId,
          coverageGroupId: c.coverageGroupId,
          displayName,
          causeType,
          erpsSet: new Set(),
          variantsMap: new Map()
        });
      }
      const covEntry = byCovMap.get(ck);
      covEntry.erpsSet.add(c.product);
      if (!covEntry.variantsMap.has(listSig)) {
        covEntry.variantsMap.set(listSig, {
          sig: listSig,
          erps: [c.product],
          annotated: annotateCommEntries(comms)
        });
      } else {
        const v = covEntry.variantsMap.get(listSig);
        if (!v.erps.includes(c.product)) v.erps.push(c.product);
      }

      if (!byProfileMap.has(listSig)) {
        byProfileMap.set(listSig, {
          sig: listSig,
          erpsSet: new Set([c.product]),
          covsMap: new Map([[ck, { key: ck, displayName, causeType }]]),
          annotated: annotateCommEntries(comms)
        });
      } else {
        const pEntry = byProfileMap.get(listSig);
        pEntry.erpsSet.add(c.product);
        if (!pEntry.covsMap.has(ck)) {
          pEntry.covsMap.set(ck, { key: ck, displayName, causeType });
        }
      }
    }

    let duplicateEntriesCount = 0;
    const byCoverage = Array.from(byCovMap.values()).map(entry => {
      const variants = Array.from(entry.variantsMap.values())
        .map(v => {
          const sortedErps = [...v.erps].sort((a, b) => Number(a) - Number(b));
          duplicateEntriesCount += v.annotated.duplicateEntriesCount;
          return {
            sig: v.sig,
            erps: sortedErps,
            erpGroupLabel: formatErpGroupLabel(sortedErps),
            items: v.annotated.items,
            rawCount: v.annotated.rawCount,
            duplicateEntriesCount: v.annotated.duplicateEntriesCount,
            withTitleCount: v.annotated.withTitleCount,
            withContactsCount: v.annotated.withContactsCount,
            withTenantCount: v.annotated.withTenantCount
          };
        })
        .sort((a, b) => b.erps.length - a.erps.length || Number(a.erps[0]) - Number(b.erps[0]));

      return {
        key: entry.key,
        coverageId: entry.coverageId,
        coverageGroupId: entry.coverageGroupId,
        displayName: entry.displayName,
        causeType: entry.causeType,
        erps: Array.from(entry.erpsSet).sort((a, b) => Number(a) - Number(b)),
        variants,
        hasErpVariation: variants.length > 1
      };
    });

    const byProfile = Array.from(byProfileMap.values())
      .map(p => {
        const sortedErps = Array.from(p.erpsSet).sort((a, b) => Number(a) - Number(b));
        return {
          sig: p.sig,
          erps: sortedErps,
          erpGroupLabel: formatErpGroupLabel(sortedErps),
          coverages: Array.from(p.covsMap.values()),
          items: p.annotated.items,
          rawCount: p.annotated.rawCount,
          duplicateEntriesCount: p.annotated.duplicateEntriesCount,
          withTitleCount: p.annotated.withTitleCount,
          withContactsCount: p.annotated.withContactsCount,
          withTenantCount: p.annotated.withTenantCount
        };
      })
      .sort((a, b) => b.erps.length - a.erps.length || b.withContactsCount - a.withContactsCount)
      .map((p, idx) => ({ ...p, index: idx + 1 }));

    return {
      byCoverage,
      byProfile,
      stats: {
        totalCoverages: byCoverage.length,
        totalProfiles: byProfile.length,
        uniqueRoutingKeys: uniqueRkSet.size,
        uniqueTitlesCount: uniqueTitleSet.size,
        uniqueContactsCount: uniqueContactSet.size,
        tenants: Array.from(uniqueTenantSet),
        duplicateEntriesCount
      }
    };
  }

  /**
   * Consolida os Tipos de Beneficiário (beneficiaryTypes) configurados nas coberturas do produto.
   */
  function summarizeBeneficiaryTypes(prod, erpFilter = "all") {
    const multi = multiGroups(prod);
    const allCovs = (prod?.coverages || []).filter(c =>
      erpFilter === "all" || String(c.product) === String(erpFilter)
    );

    const byCovMap = new Map();
    for (const c of allCovs) {
      const ck = covKey(c);
      if (!byCovMap.has(ck)) {
        byCovMap.set(ck, {
          key: ck,
          displayName: covDisplayName(c, multi),
          causeType: c.causeType || "Geral",
          typesSet: new Set()
        });
      }
      const entry = byCovMap.get(ck);
      (c.beneficiaryTypes || []).forEach(bt => {
        if (bt) entry.typesSet.add(String(bt).trim());
      });
    }

    const typeMap = new Map();
    const byCoverage = [];
    const signatureSet = new Set();

    for (const entry of byCovMap.values()) {
      const codes = Array.from(entry.typesSet);
      signatureSet.add([...codes].sort().join("|"));
      const formatted = codes.map(code => ({
        code,
        label: ns.Parser ? ns.Parser.formatBeneficiary(code) : code
      }));
      byCoverage.push({
        key: entry.key,
        displayName: entry.displayName,
        causeType: entry.causeType,
        beneficiaryTypes: formatted
      });
      for (const item of formatted) {
        if (!typeMap.has(item.code)) {
          typeMap.set(item.code, {
            code: item.code,
            label: item.label,
            coverageCount: 0,
            coverages: []
          });
        }
        const t = typeMap.get(item.code);
        t.coverageCount++;
        t.coverages.push({
          key: entry.key,
          displayName: entry.displayName,
          causeType: entry.causeType
        });
      }
    }

    return {
      types: Array.from(typeMap.values()).sort((a, b) => b.coverageCount - a.coverageCount || a.label.localeCompare(b.label, "pt-BR")),
      byCoverage,
      totalCoverages: byCoverage.length,
      isUniform: signatureSet.size <= 1
    };
  }

  /**
   * Consolida os documentos removidos/dispensados para beneficiários (removeBeneficiaryDocumentsErpIds)
   * em todas as coberturas do produto, cruzando com nomes de documentos conhecidos quando disponíveis.
   */
  function summarizeRemovedBeneficiaryDocs(prod, erpFilter = "all", extraDocNames = null) {
    const multi = multiGroups(prod);
    const allCovs = (prod?.coverages || []).filter(c =>
      erpFilter === "all" || String(c.product) === String(erpFilter)
    );

    const docNameMap = new Map();
    if (extraDocNames && typeof extraDocNames === "object") {
      Object.entries(extraDocNames).forEach(([k, v]) => {
        if (v) docNameMap.set(String(k), String(v));
      });
    }
    (prod?.coverages || []).forEach(c => {
      (c.documentation || []).forEach(d => {
        if (d && d.erpDocumentId !== undefined && d.type && !docNameMap.has(String(d.erpDocumentId))) {
          docNameMap.set(String(d.erpDocumentId), d.type);
        }
      });
    });

    const byCovMap = new Map();
    const uniqueIdSet = new Set();

    for (const c of allCovs) {
      const removed = Array.isArray(c.removeBeneficiaryDocumentsErpIds)
        ? c.removeBeneficiaryDocumentsErpIds.filter(v => v !== null && v !== undefined && v !== "")
        : [];
      if (removed.length === 0) continue;

      const ck = covKey(c);
      if (!byCovMap.has(ck)) {
        byCovMap.set(ck, {
          key: ck,
          displayName: covDisplayName(c, multi),
          causeType: c.causeType || "Geral",
          erpsSet: new Set(),
          docIdsSet: new Set()
        });
      }
      const entry = byCovMap.get(ck);
      entry.erpsSet.add(c.product);
      removed.forEach(id => {
        entry.docIdsSet.add(Number(id));
        uniqueIdSet.add(Number(id));
      });
    }

    const byCoverage = Array.from(byCovMap.values()).map(entry => {
      const docIds = Array.from(entry.docIdsSet).sort((a, b) => a - b);
      return {
        key: entry.key,
        displayName: entry.displayName,
        causeType: entry.causeType,
        erps: Array.from(entry.erpsSet).sort((a, b) => Number(a) - Number(b)),
        docIds,
        docs: docIds.map(id => ({
          id,
          name: docNameMap.get(String(id)) || null
        }))
      };
    });

    const uniqueDocIds = Array.from(uniqueIdSet).sort((a, b) => a - b);
    return {
      hasAny: byCoverage.length > 0,
      totalCoveragesAffected: byCoverage.length,
      uniqueDocIds,
      uniqueDocs: uniqueDocIds.map(id => ({
        id,
        name: docNameMap.get(String(id)) || null
      })),
      byCoverage
    };
  }

  function buildBenefDocsListSignature(list) {
    return (Array.isArray(list) ? list : [])
      .filter(Boolean)
      .map(item => {
        const relEnum = String(item.relationship || item.relationshipCode || "").trim().toUpperCase();
        const relCode = item.relationshipCode ?? "";
        const docIds = (Array.isArray(item.requiredDocumentIds) ? item.requiredDocumentIds : [])
          .filter(v => v !== null && v !== undefined && v !== "")
          .map(Number)
          .sort((a, b) => a - b)
          .join(",");
        return `${relEnum}:${relCode}:${docIds}`;
      })
      .sort()
      .join("||");
  }

  /**
   * Consolida os documentos automáticos exigidos no pagamento a beneficiários/herdeiros
   * (`regulationBeneficiaryDocuments`) de todas as coberturas do produto.
   */
  function summarizeRegulationBeneficiaryDocs(prod, erpFilter = "all", extraDocNames = null) {
    const multi = multiGroups(prod);
    const allCovs = (prod?.coverages || []).filter(c =>
      erpFilter === "all" || String(c.product) === String(erpFilter)
    );

    const resolveDocName = id => {
      if (ns.Parser && ns.Parser.formatBeneficiaryDocName) {
        const found = ns.Parser.formatBeneficiaryDocName(id, extraDocNames);
        if (found) return found;
      }
      if (extraDocNames && extraDocNames[String(id)]) return extraDocNames[String(id)];
      return null;
    };

    const resolveRelLabel = (relEnum, relCode) => {
      if (ns.Parser && ns.Parser.formatRelationship) {
        const lbl = ns.Parser.formatRelationship(relEnum || relCode);
        if (lbl && lbl !== "—") return lbl;
      }
      return String(relEnum || relCode || "Geral");
    };

    const normalizeRelationshipsList = list => {
      const relMap = new Map();
      for (const item of list) {
        if (!item) continue;
        const relEnum = String(item.relationship || item.relationshipCode || "").trim().toUpperCase();
        const relCode = item.relationshipCode ?? null;
        const relLabel = resolveRelLabel(item.relationship, relCode);
        const docIds = Array.isArray(item.requiredDocumentIds)
          ? item.requiredDocumentIds.filter(v => v !== null && v !== undefined && v !== "").map(Number)
          : [];
        if (!relMap.has(relEnum)) {
          relMap.set(relEnum, {
            relationshipCode: relCode,
            relationship: relEnum,
            relationshipLabel: relLabel,
            docIdsSet: new Set()
          });
        }
        const rEntry = relMap.get(relEnum);
        docIds.forEach(id => rEntry.docIdsSet.add(id));
      }
      return Array.from(relMap.values())
        .map(r => {
          const docIds = Array.from(r.docIdsSet).sort((a, b) => a - b);
          return {
            relationshipCode: r.relationshipCode,
            relationship: r.relationship,
            relationshipLabel: r.relationshipLabel,
            docIds,
            docs: docIds.map(id => ({ id, name: resolveDocName(id) }))
          };
        })
        .sort((a, b) => Number(a.relationshipCode ?? 999) - Number(b.relationshipCode ?? 999) || a.relationshipLabel.localeCompare(b.relationshipLabel, "pt-BR"));
    };

    const byCovMap = new Map();
    const byRelMap = new Map();
    const allCovErpsMap = new Map();
    const uniqueDocIdsSet = new Set();
    const uniqueRelSet = new Set();
    const totalCovGroupsSet = new Set();
    const totalScopeErpsSet = new Set();
    const configuredErpsSet = new Set();

    for (const c of allCovs) {
      const ck = covKey(c);
      totalCovGroupsSet.add(ck);
      if (c.product !== undefined && c.product !== null) {
        totalScopeErpsSet.add(c.product);
        if (!allCovErpsMap.has(ck)) allCovErpsMap.set(ck, new Set());
        allCovErpsMap.get(ck).add(c.product);
      }

      const list = Array.isArray(c.regulationBeneficiaryDocuments) ? c.regulationBeneficiaryDocuments : [];
      if (list.length === 0) continue;

      if (c.product !== undefined && c.product !== null) {
        configuredErpsSet.add(c.product);
      }

      const displayName = covDisplayName(c, multi);
      const causeType = c.causeType || "Geral";
      const listSig = buildBenefDocsListSignature(list);

      if (!byCovMap.has(ck)) {
        byCovMap.set(ck, {
          key: ck,
          coverageId: c.coverageId,
          displayName,
          causeType,
          erpsSet: new Set(),
          relMap: new Map(),
          variantsMap: new Map()
        });
      }
      const covEntry = byCovMap.get(ck);
      if (c.product !== undefined && c.product !== null) {
        covEntry.erpsSet.add(c.product);
      }

      if (!covEntry.variantsMap.has(listSig)) {
        const variantRels = normalizeRelationshipsList(list);
        const variantUniqueDocIds = Array.from(new Set(variantRels.flatMap(r => r.docIds))).sort((a, b) => a - b);
        covEntry.variantsMap.set(listSig, {
          sig: listSig,
          erpsSet: new Set(c.product !== undefined && c.product !== null ? [c.product] : []),
          relationships: variantRels,
          uniqueDocIds: variantUniqueDocIds
        });
      } else if (c.product !== undefined && c.product !== null) {
        covEntry.variantsMap.get(listSig).erpsSet.add(c.product);
      }

      for (const item of list) {
        if (!item) continue;
        const relEnum = String(item.relationship || item.relationshipCode || "").trim().toUpperCase();
        const relCode = item.relationshipCode ?? null;
        const relLabel = resolveRelLabel(item.relationship, relCode);
        const docIds = Array.isArray(item.requiredDocumentIds)
          ? item.requiredDocumentIds.filter(v => v !== null && v !== undefined && v !== "").map(Number)
          : [];

        uniqueRelSet.add(relEnum);
        docIds.forEach(id => uniqueDocIdsSet.add(id));

        if (!covEntry.relMap.has(relEnum)) {
          covEntry.relMap.set(relEnum, {
            relationshipCode: relCode,
            relationship: relEnum,
            relationshipLabel: relLabel,
            docIdsSet: new Set()
          });
        }
        const rEntry = covEntry.relMap.get(relEnum);
        docIds.forEach(id => rEntry.docIdsSet.add(id));

        if (!byRelMap.has(relEnum)) {
          byRelMap.set(relEnum, {
            relationshipCode: relCode,
            relationship: relEnum,
            relationshipLabel: relLabel,
            docIdsSet: new Set(),
            erpsSet: new Set(),
            covsMap: new Map()
          });
        }
        const globalRel = byRelMap.get(relEnum);
        docIds.forEach(id => globalRel.docIdsSet.add(id));
        if (c.product !== undefined && c.product !== null) {
          globalRel.erpsSet.add(c.product);
        }
        if (!globalRel.covsMap.has(ck)) {
          globalRel.covsMap.set(ck, { key: ck, displayName, causeType, erpsSet: new Set() });
        }
        if (c.product !== undefined && c.product !== null) {
          globalRel.covsMap.get(ck).erpsSet.add(c.product);
        }
      }
    }

    const byCoverage = Array.from(byCovMap.values()).map(entry => {
      const relationships = Array.from(entry.relMap.values())
        .map(r => {
          const docIds = Array.from(r.docIdsSet).sort((a, b) => a - b);
          return {
            relationshipCode: r.relationshipCode,
            relationship: r.relationship,
            relationshipLabel: r.relationshipLabel,
            docIds,
            docs: docIds.map(id => ({ id, name: resolveDocName(id) }))
          };
        })
        .sort((a, b) => Number(a.relationshipCode ?? 999) - Number(b.relationshipCode ?? 999) || a.relationshipLabel.localeCompare(b.relationshipLabel, "pt-BR"));

      const covUniqueDocIds = Array.from(new Set(relationships.flatMap(r => r.docIds))).sort((a, b) => a - b);
      const erps = Array.from(entry.erpsSet).sort((a, b) => Number(a) - Number(b));
      const allCoverageErps = Array.from(allCovErpsMap.get(entry.key) || entry.erpsSet).sort((a, b) => Number(a) - Number(b));
      const configuredInCovSet = new Set(erps.map(String));
      const erpsWithoutConfig = allCoverageErps.filter(id => !configuredInCovSet.has(String(id)));
      const variants = Array.from(entry.variantsMap.values())
        .map(v => {
          const sortedErps = Array.from(v.erpsSet).sort((a, b) => Number(a) - Number(b));
          return {
            sig: v.sig,
            erps: sortedErps,
            erpGroupLabel: formatErpGroupLabel(sortedErps),
            relationships: v.relationships,
            uniqueDocIds: v.uniqueDocIds
          };
        })
        .sort((a, b) => b.erps.length - a.erps.length || Number(a.erps[0] ?? 0) - Number(b.erps[0] ?? 0));

      return {
        key: entry.key,
        coverageId: entry.coverageId,
        displayName: entry.displayName,
        causeType: entry.causeType,
        erps,
        allCoverageErps,
        erpsWithoutConfig,
        relationships,
        uniqueDocIds: covUniqueDocIds,
        variants,
        hasErpVariation: variants.length > 1
      };
    });

    const byRelationship = Array.from(byRelMap.values())
      .map(r => {
        const docIds = Array.from(r.docIdsSet).sort((a, b) => a - b);
        const erps = Array.from(r.erpsSet).sort((a, b) => Number(a) - Number(b));
        return {
          relationshipCode: r.relationshipCode,
          relationship: r.relationship,
          relationshipLabel: r.relationshipLabel,
          docIds,
          docs: docIds.map(id => ({ id, name: resolveDocName(id) })),
          erps,
          coverages: Array.from(r.covsMap.values()).map(cv => ({
            key: cv.key,
            displayName: cv.displayName,
            causeType: cv.causeType,
            erps: Array.from(cv.erpsSet).sort((a, b) => Number(a) - Number(b))
          }))
        };
      })
      .sort((a, b) => Number(a.relationshipCode ?? 999) - Number(b.relationshipCode ?? 999) || a.relationshipLabel.localeCompare(b.relationshipLabel, "pt-BR"));

    const configuredErps = Array.from(configuredErpsSet).sort((a, b) => Number(a) - Number(b));

    return {
      hasAny: byCoverage.length > 0,
      byCoverage,
      byRelationship,
      stats: {
        totalCoveragesWithConfig: byCoverage.length,
        totalCoverages: totalCovGroupsSet.size,
        uniqueRelationshipsCount: uniqueRelSet.size,
        uniqueDocIdsCount: uniqueDocIdsSet.size,
        configuredErps,
        configuredErpsCount: configuredErps.length,
        totalScopeErpsCount: totalScopeErpsSet.size,
        hasAnyErpVariation: byCoverage.some(c => c.hasErpVariation)
      }
    };
  }

  /**
   * Verifica via `isExceededErpIds` se os produtos ERP informados (ou do produto SUSEP)
   * permitem realizar ajuste na reserva acima da IS.
   */
  function getReserveAboveIsInfo(prod, erpIds = null) {
    const exceededList = Array.isArray(prod?.isExceededErpIds)
      ? prod.isExceededErpIds.filter(v => v !== null && v !== undefined && v !== "")
      : [];
    const exceededSet = new Set(exceededList.map(String));
    const scopeErps = Array.isArray(erpIds) && erpIds.length > 0
      ? erpIds
      : (Array.isArray(prod?.erpProductIds) ? prod.erpProductIds : []);
    const matchedErps = scopeErps
      .filter(id => exceededSet.has(String(id)))
      .sort((a, b) => Number(a) - Number(b));
    return {
      allowed: matchedErps.length > 0,
      matchedErps,
      totalScopeErps: scopeErps.length,
      allExceededErps: [...exceededList].sort((a, b) => Number(a) - Number(b))
    };
  }

  /**
   * Executa auditoria estrutural e de governança sobre um Produto SUSEP.
   */
  function runAudit(prod) {
    const issues = [];
    const outOfOrderSteps = new Set(); // chave: `${covKey}::${phase}::${code}`
    const covs = prod.coverages || [];

    // 1. Etapas fora de ordem no cadastro (order vs posição)
    let outOfOrderLanes = 0;
    const outOfOrderExamples = [];
    for (const c of covs) {
      const ck = covKey(c);
      for (const phase of ["preRegulation", "regulation"]) {
        const list = (c.steps && c.steps[phase]) || [];
        let laneFlagged = false;
        for (let i = 1; i < list.length; i++) {
          if (Number(list[i].order) < Number(list[i - 1].order)) {
            laneFlagged = true;
            outOfOrderSteps.add(`${ck}::${phase}::${list[i - 1].code}`);
            outOfOrderSteps.add(`${ck}::${phase}::${list[i].code}`);
            if (outOfOrderExamples.length < 2) {
              const prevName = ns.Parser ? ns.Parser.formatStepName(list[i - 1].code || list[i - 1].name, phase) : (list[i - 1].name || list[i - 1].code);
              const curName = ns.Parser ? ns.Parser.formatStepName(list[i].code || list[i].name, phase) : (list[i].name || list[i].code);
              outOfOrderExamples.push(`${prevName} (#${list[i - 1].order}) antes de ${curName} (#${list[i].order})`);
            }
          }
        }
        if (laneFlagged) outOfOrderLanes++;
      }
    }
    if (outOfOrderLanes > 0) {
      issues.push({
        id: "steps-order",
        level: "warn",
        category: "Esteira",
        title: "Etapas fora de ordem no cadastro",
        detail: `Detectado em ${outOfOrderLanes} esteira(s) — ex.: ${outOfOrderExamples[0]}. O diagrama visual reordena automaticamente pela sequência oficial.`
      });
    }

    // 2. Campos de exemplo / placeholder ("string")
    let placeholderMeta = 0;
    let placeholderRefused = 0;
    for (const c of covs) {
      (c.documentation || []).forEach(d => {
        if (Array.isArray(d.metadata) && d.metadata.includes("string")) placeholderMeta++;
      });
      (c.refusedReasons || []).forEach(r => {
        if (r.claimInformationType === "string") placeholderRefused++;
      });
    }
    if (placeholderMeta > 0 || placeholderRefused > 0) {
      const parts = [];
      if (placeholderMeta) parts.push(`${placeholderMeta} documento(s) com metadado genérico ("string")`);
      if (placeholderRefused) parts.push(`${placeholderRefused} motivo(s) de recusa com tipo genérico ("string")`);
      issues.push({
        id: "placeholders",
        level: "info",
        category: "Qualidade de Dados",
        title: "Campos genéricos detectados no cadastro",
        detail: parts.join(" · ") + "."
      });
    }

    // 3. Notificações sem destinatários cadastrados
    let emptyContacts = 0;
    let totalComms = 0;
    for (const c of covs) {
      (c.communications || []).forEach(cm => {
        totalComms++;
        if (!cm.contacts || cm.contacts.length === 0) emptyContacts++;
      });
    }
    if (emptyContacts > 0) {
      issues.push({
        id: "empty-contacts",
        level: "info",
        category: "Notificações",
        title: "Eventos sem destinatários cadastrados",
        detail: `${emptyContacts} de ${totalComms} eventos de notificação estão sem contatos definidos (normal quando o destinatário é resolvido no serviço consumidor).`
      });
    }

    // 4. Integridade entre Produtos vinculados e coberturas
    const declaredErps = new Set((prod.erpProductIds || []).map(String));
    const coverageErps = new Set(covs.map(c => String(c.product)));
    const missingInCovs = [...declaredErps].filter(id => !coverageErps.has(id));
    const undeclaredInProd = [...coverageErps].filter(id => !declaredErps.has(id));
    if (missingInCovs.length > 0 || undeclaredInProd.length > 0) {
      const details = [];
      if (missingInCovs.length) details.push(`Produto(s) vinculados sem coberturas configuradas: ${missingInCovs.join(", ")}`);
      if (undeclaredInProd.length) details.push(`Produto(s) presentes nas coberturas mas ausentes na lista vinculada: ${undeclaredInProd.join(", ")}`);
      issues.push({
        id: "erp-integrity",
        level: "err",
        category: "Integridade de Produtos",
        title: "Inconsistência entre Produtos e Coberturas",
        detail: details.join(" · ") + "."
      });
    }

    // 5. Coberturas ou documentos inativos
    const inactiveCovs = covs.filter(c => c.active === false).length;
    const inactiveDocs = covs.reduce((acc, c) => acc + (c.documentation || []).filter(d => d.isActive === false).length, 0);
    if (inactiveCovs > 0 || inactiveDocs > 0) {
      issues.push({
        id: "inactive-items",
        level: "warn",
        category: "Ciclo de Vida",
        title: "Coberturas ou documentos inativos",
        detail: `${inactiveCovs} cobertura(s) inativa(s) e ${inactiveDocs} documento(s) inativo(s) no cadastro.`
      });
    }

    // 6. Consistência de regras entre Produtos (informativo — diferenças entre produtos são esperadas no negócio)
    const parity = computeErpClusters(prod);
    if (parity.classification === "identical") {
      issues.push({
        id: "erp-parity",
        level: "ok",
        category: "Consistência de Produtos",
        title: `Configuração idêntica entre ${(prod.erpProductIds || []).length} produtos`,
        detail: `Todos os produtos (${(prod.erpProductIds || []).join(", ")}) compartilham exatamente as mesmas coberturas, documentos, carências e prazos.`
      });
    }

    // Score de governança (0 a 100)
    const errCount = issues.filter(i => i.level === "err").length;
    const warnCount = issues.filter(i => i.level === "warn").length;
    const infoCount = issues.filter(i => i.level === "info").length;
    const score = Math.max(0, Math.min(100, 100 - errCount * 22 - warnCount * 10 - infoCount * 3));

    return {
      issues,
      outOfOrderSteps,
      parity,
      parityOk: parity.classification === "single" || parity.classification === "identical",
      counts: { err: errCount, warn: warnCount, info: infoCount, total: issues.length },
      score
    };
  }

  /**
   * Consolida métricas de todo o portfólio de produtos SUSEP carregados.
   */
  function summarizePortfolio(products) {
    const list = products || [];
    const branches = new Map();
    const erpSet = new Set();
    const docSet = new Set();
    let totalCovRows = 0;
    let totalUniqueCovs = 0;
    let scoreSum = 0;
    let totalErrs = 0;
    let totalWarns = 0;

    const rows = list.map((p, idx) => {
      const audit = runAudit(p);
      const uniqueCovs = new Set((p.coverages || []).map(covKey)).size;
      const prodDocs = new Set();
      let hasFuncap = false;
      let hasMonthlyEndorsement = false;
      const techOpinions = new Set();

      (p.coverages || []).forEach(c => {
        (c.documentation || []).forEach(d => {
          prodDocs.add(d.erpDocumentId);
          docSet.add(d.erpDocumentId);
        });
        if (c.eligibleForFuncap) hasFuncap = true;
        if (c.isMonthlyEndorsement) hasMonthlyEndorsement = true;
        if (c.isTechnicalOpinion) techOpinions.add(c.technicalOpinionType || "Inspection");
      });

      (p.erpProductIds || []).forEach(id => erpSet.add(String(id)));
      totalCovRows += (p.coverages || []).length;
      totalUniqueCovs += uniqueCovs;
      scoreSum += audit.score;
      totalErrs += audit.counts.err;
      totalWarns += audit.counts.warn;

      const bKey = `${p.branchId ?? "—"} · ${p.branch}`;
      if (!branches.has(bKey)) {
        branches.set(bKey, { label: p.branch, branchId: p.branchId, products: 0, erps: 0, coverages: 0 });
      }
      const b = branches.get(bKey);
      b.products++;
      b.erps += (p.erpProductIds || []).length;
      b.coverages += uniqueCovs;

      return {
        index: idx,
        product: p,
        audit,
        uniqueCovs,
        uniqueDocs: prodDocs.size,
        hasFuncap,
        hasMonthlyEndorsement,
        techOpinions: [...techOpinions]
      };
    });

    return {
      totalProducts: list.length,
      totalBranches: branches.size,
      totalErps: erpSet.size,
      totalUniqueDocs: docSet.size,
      totalCovRows,
      totalUniqueCovs,
      avgScore: list.length ? Math.round(scoreSum / list.length) : 0,
      totalErrs,
      totalWarns,
      branches: Array.from(branches.values()).sort((a, b) => b.erps - a.erps || b.products - a.products),
      rows
    };
  }

  ns.Audit = {
    runAudit,
    buildCoverageSignature,
    computeErpClusters,
    summarizeCoveragesForDisplay,
    summarizeCoverageDocsForDisplay,
    summarizeCommunicationsForDisplay,
    summarizeBeneficiaryTypes,
    summarizeRemovedBeneficiaryDocs,
    summarizeRegulationBeneficiaryDocs,
    getReserveAboveIsInfo,
    summarizePortfolio
  };
})(window.MotorApp = window.MotorApp || {});
