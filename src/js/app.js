(function (ns) {
  "use strict";

  const { Parser, Audit } = ns;

  // =========================================================================
  // 1. APPLICATION STATE
  // =========================================================================
  let products = (ns.INITIAL_PRODUCTS || []).map(Parser.normalizeProduct);
  let erpNameMap = { ...(ns.DEFAULT_ERP_CATALOG || {}) };
  let personNameMap = loadPersonNameMap();
  let selectedSusepIdx = 0;
  let selectedErpId = "all";
  let selectedCovKey = "";
  let selectedDocCovFilter = "all";
  let selectedBenefDocCovFilter = "all";
  let selectedBenefDocRelFilter = "all";
  let selectedCommCovFilter = "all";
  let selectedStepRef = { phase: "preRegulation", code: "" };
  let importMode = "append"; // "append" | "replace"
  let covViewMode = "by-coverage"; // "by-coverage" | "by-erp"
  let docsViewMode = "by-coverage"; // "by-coverage" | "matrix"
  let benefDocsViewMode = "by-coverage"; // "by-coverage" | "by-relationship"
  let commsViewMode = "by-coverage"; // "by-coverage" | "by-profile"
  let erpOnlyCurrentProduct = true;

  // =========================================================================
  // 2. UTILITIES
  // =========================================================================
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function trunc(str, max) {
    const s = String(str ?? "");
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  }

  function loadPersonNameMap() {
    const base = { ...(ns.DEFAULT_PERSON_CODE_CATALOG || {}) };
    try {
      const saved = JSON.parse(localStorage.getItem("motor-susep-person-catalog") || "{}");
      if (saved && typeof saved === "object") {
        Object.entries(saved).forEach(([k, v]) => {
          if (v && String(v).trim()) base[String(k).trim()] = String(v).trim();
        });
      }
    } catch (_) {
      // ignora erro de storage indisponível
    }
    return base;
  }

  function savePersonNameMap() {
    try {
      localStorage.setItem("motor-susep-person-catalog", JSON.stringify(personNameMap));
    } catch (_) {
      // ignora erro de storage indisponível
    }
  }

  function personLabel(code) {
    return Parser.formatPersonCode(code, personNameMap);
  }

  function hasPersonName(code) {
    if (code === undefined || code === null || code === "") return false;
    return Boolean(personNameMap[String(code).trim()]);
  }

  function buildPortfolioDocNameMap() {
    const map = { ...(ns.DEFAULT_BENEFICIARY_DOC_CATALOG || {}) };
    products.forEach(p => {
      (p.coverages || []).forEach(c => {
        (c.documentation || []).forEach(d => {
          if (d && d.erpDocumentId !== undefined && d.type && !map[String(d.erpDocumentId)]) {
            map[String(d.erpDocumentId)] = d.type;
          }
        });
      });
    });
    return map;
  }

  function erpName(id) {
    return erpNameMap[String(id)] || "";
  }

  function erpLabel(id, maxLen = 42) {
    const name = erpName(id);
    if (!name) return `Produto ${id}`;
    return `${id} · ${trunc(name, maxLen)}`;
  }

  function matchesProductQuery(productIds, q) {
    if (!q || !Array.isArray(productIds) || productIds.length === 0) return false;
    return productIds.some(id => `${id} ${erpName(id)}`.toLowerCase().includes(q));
  }

  function renderLinkedProductsBar(productIds, missingIds = [], customLabel = null) {
    const list = Array.isArray(productIds) ? productIds : [];
    const missing = Array.isArray(missingIds) ? missingIds : [];
    if (list.length === 0 && missing.length === 0) return "";
    const labelText = customLabel || (list.length === 1
      ? "Produto com esta configuração:"
      : `Produtos com esta configuração (${list.length}):`);
    return `
      <div class="benef-products-bar">
        <div class="benef-products-row">
          <span class="benef-products-label">${esc(labelText)}</span>
          <div class="benef-products-chips">
            ${list.map(id => {
              const name = erpName(id) || "Sem nome no catálogo";
              const isSelected = String(selectedErpId) === String(id);
              return `<button type="button" class="linked-product-chip ${isSelected ? "is-active" : ""}" data-filter-product-chip="${esc(id)}" title="Clique para filtrar pelo produto ${esc(id)} · ${esc(name)}"><strong class="mono">${esc(id)}</strong> <span>${esc(name)}</span></button>`;
            }).join("")}
          </div>
        </div>
        ${missing.length > 0 ? `
          <div class="benef-products-missing">
            <span class="benef-products-label">Sem configuração nesta cobertura (${missing.length}):</span>
            <div class="benef-products-chips">
              ${missing.map(id => {
                const name = erpName(id) || "Sem nome no catálogo";
                return `<span class="badge badge-muted" title="${esc(id)} · ${esc(name)}"><strong class="mono">${esc(id)}</strong> ${esc(name)}</span>`;
              }).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  function bindProductFilterChips(container) {
    if (!container) return;
    container.querySelectorAll("[data-filter-product-chip]").forEach(btn => {
      btn.addEventListener("click", () => {
        const clickedId = btn.getAttribute("data-filter-product-chip");
        selectedErpId = String(selectedErpId) === String(clickedId) ? "all" : clickedId;
        selectedDocCovFilter = "all";
        selectedBenefDocCovFilter = "all";
        selectedBenefDocRelFilter = "all";
        selectedCommCovFilter = "all";
        renderAll();
      });
    });
  }

  function formatDateBR(iso) {
    if (!iso) return "—";
    const s = String(iso);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return s.slice(0, 10);
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function highlightVars(text) {
    return esc(text).replace(/(\{[a-zA-Z0-9_]+\})/g, '<span class="var-token">$1</span>');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(String(text)).then(() => {
        showToast(`${label || "Texto"} copiado!`);
      }).catch(() => showToast("Não foi possível copiar."));
    } else {
      showToast(String(text));
    }
  }

  function getCurrentProduct() {
    return products[selectedSusepIdx] || products[0];
  }

  function getFilteredCoverages(prod) {
    const covs = prod.coverages || [];
    if (selectedErpId === "all") return covs;
    return covs.filter(c => String(c.product) === String(selectedErpId));
  }

  function getMultiGroupCoverageIds(prod) {
    return Parser.getMultiGroupCoverageIds(prod);
  }

  function covTitleText(cov, multiGroupIds) {
    return Parser.formatCoverageDisplayName(cov, multiGroupIds);
  }

  function getUniqueCoverageGroups(prod) {
    const covs = getFilteredCoverages(prod);
    const map = new Map();
    for (const c of covs) {
      const key = Parser.getCoverageKey(c);
      if (!map.has(key)) {
        map.set(key, { key, sample: c, erps: [c.product], items: [c] });
      } else {
        const g = map.get(key);
        if (!g.erps.includes(c.product)) g.erps.push(c.product);
        g.items.push(c);
      }
    }
    return Array.from(map.values());
  }

  function switchTab(tabId) {
    document.querySelectorAll("[data-tab]").forEach(b => {
      b.setAttribute("aria-selected", String(b.getAttribute("data-tab") === tabId));
    });
    ["portfolio", "dashboard", "flow", "docs", "benef-docs", "rules", "comms", "import"].forEach(id => {
      const el = document.getElementById("panel-" + id);
      if (el) el.classList.toggle("hidden", id !== tabId);
    });
  }

  function selectProductAndOpen(idx, targetTab = "dashboard", erpId = "all") {
    selectedSusepIdx = idx;
    selectedErpId = erpId;
    selectedCovKey = "";
    selectedDocCovFilter = "all";
    selectedBenefDocCovFilter = "all";
    selectedBenefDocRelFilter = "all";
    selectedCommCovFilter = "all";
    selectedStepRef = { phase: "preRegulation", code: "" };
    renderAll();
    if (targetTab) switchTab(targetTab);
  }

  function jumpToCoverageDocs(covKey) {
    selectedDocCovFilter = covKey || "all";
    docsViewMode = "by-coverage";
    renderDocsTab();
    switchTab("docs");
  }

  function jumpToCoverageFlow(covKey) {
    selectedCovKey = covKey || "";
    selectedStepRef = { phase: "preRegulation", code: "" };
    renderFlowTab();
    switchTab("flow");
  }

  // =========================================================================
  // 3. THEME MANAGEMENT
  // =========================================================================
  function initTheme() {
    const saved = localStorage.getItem("motor-susep-theme");
    applyTheme(saved || "light");
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("motor-susep-theme", theme);
    document.getElementById("icon-moon").classList.toggle("hidden", theme === "dark");
    document.getElementById("icon-sun").classList.toggle("hidden", theme !== "dark");
  }

  // =========================================================================
  // 4. HEADER & PORTFOLIO BAR
  // =========================================================================
  function renderHeaderAndPortfolio() {
    const prod = getCurrentProduct();
    const susepSel = document.getElementById("susep-select");
    susepSel.innerHTML = products.map((p, idx) =>
      `<option value="${idx}" ${idx === selectedSusepIdx ? "selected" : ""}>${esc(p.susepProductName)} (${esc(p.susepProductNumber)})</option>`
    ).join("");

    const erpSel = document.getElementById("erp-select");
    const erps = prod.erpProductIds || [];
    erpSel.innerHTML = `<option value="all" ${selectedErpId === "all" ? "selected" : ""}>Todos os Produtos (${erps.length})</option>` +
      erps.map(id => `<option value="${id}" ${String(selectedErpId) === String(id) ? "selected" : ""}>${esc(erpLabel(id, 36))}</option>`).join("");

    const badge = document.getElementById("header-status-badge");
    badge.innerHTML = prod.active ? `<span class="pulse-dot"></span>Ativo` : `Inativo`;
    badge.className = `badge ${prod.active ? "badge-ok" : "badge-err"}`;

    const portBadge = document.getElementById("header-portfolio-badge");
    portBadge.textContent = products.length === 1 ? "1 produto SUSEP" : `${products.length} produtos SUSEP`;
    document.getElementById("tab-count-portfolio").textContent = products.length;

    document.getElementById("header-subtitle").textContent =
      `SUSEP ${prod.susepProductNumber} · Ramo ${prod.branchId ?? "—"} (${prod.branch}) · ${prod.susepProductName}`;

    const bar = document.getElementById("portfolio-bar");
    bar.innerHTML = products.map((p, idx) => {
      const a = Audit.runAudit(p);
      const dotColor = a.score >= 85 ? "var(--ok)" : a.score >= 60 ? "var(--warn)" : "var(--err)";
      const uniqueCovs = new Set((p.coverages || []).map(Parser.getCoverageKey)).size;
      return `
        <button type="button" class="portfolio-chip ${idx === selectedSusepIdx ? "active" : ""}" data-select-prod="${idx}">
          <span class="portfolio-dot" style="background:${dotColor}" title="Saúde do cadastro: ${a.score}/100"></span>
          <div>
            <div class="portfolio-chip-title">${esc(trunc(p.susepProductName, 34))}</div>
            <div class="portfolio-chip-meta mono">${esc(p.susepProductNumber)} · ${(p.erpProductIds || []).length} prod. · ${uniqueCovs} cob.</div>
          </div>
        </button>
      `;
    }).join("") + `
      <button type="button" id="btn-portfolio-add" class="portfolio-add-btn">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        Carregar mais produtos
      </button>
    `;

    bar.querySelectorAll("[data-select-prod]").forEach(btn => {
      btn.addEventListener("click", () => {
        selectProductAndOpen(Number(btn.getAttribute("data-select-prod")), "dashboard");
      });
    });

    const addBtn = document.getElementById("btn-portfolio-add");
    if (addBtn) addBtn.addEventListener("click", () => switchTab("import"));
  }

  // =========================================================================
  // 5. TAB 0: PORTFÓLIO DE PRODUTOS (MULTI-PRODUTO)
  // =========================================================================
  function renderPortfolioTab() {
    const summary = Audit.summarizePortfolio(products);
    const avgColor = summary.avgScore >= 85 ? "var(--ok)" : summary.avgScore >= 60 ? "var(--warn)" : "var(--err)";

    const kpis = [
      {
        label: "Produtos SUSEP",
        value: summary.totalProducts,
        sub: `${summary.totalBranches} ramo(s) de seguro`,
        accent: "var(--primary)",
        iconBg: "var(--primary-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`
      },
      {
        label: "Produtos Cobertos",
        value: summary.totalErps,
        sub: `Catálogo com ${Object.keys(erpNameMap).length} produtos`,
        accent: "var(--teal)",
        iconBg: "var(--teal-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>`
      },
      {
        label: "Coberturas × Causas",
        value: summary.totalUniqueCovs,
        sub: `${summary.totalCovRows} cadastros somando todos os produtos`,
        accent: "var(--violet)",
        iconBg: "var(--violet-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--violet)" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
      },
      {
        label: "Documentos Únicos",
        value: summary.totalUniqueDocs,
        sub: "Documentos distintos no portfólio",
        accent: "var(--sky)",
        iconBg: "var(--sky-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--sky)" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`
      },
      {
        label: "Saúde Média",
        value: `${summary.avgScore}%`,
        sub: `${summary.totalErrs} crítico(s) · ${summary.totalWarns} atenção`,
        accent: avgColor,
        iconBg: summary.avgScore >= 85 ? "var(--ok-soft)" : summary.avgScore >= 60 ? "var(--warn-soft)" : "var(--err-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${avgColor}" stroke-width="2.2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`
      }
    ];

    document.getElementById("portfolio-kpi-grid").innerHTML = kpis.map(k => `
      <div class="kpi-card">
        <div class="kpi-accent" style="background:${k.accent}"></div>
        <div class="kpi-top">
          <span class="kpi-label">${esc(k.label)}</span>
          <span class="kpi-icon" style="background:${k.iconBg}">${k.icon}</span>
        </div>
        <div class="kpi-value mono tabular">${esc(k.value)}</div>
        <div class="kpi-sub" title="${esc(k.sub)}">${esc(k.sub)}</div>
      </div>
    `).join("");

    document.getElementById("portfolio-sync-badge").textContent = ns.GENERATED_AT
      ? `Atualizado em ${formatDateBR(ns.GENERATED_AT)}`
      : `${summary.totalProducts} produto(s)`;

    document.getElementById("portfolio-table-wrap").innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Produto SUSEP</th>
            <th>Ramo</th>
            <th>Produtos / Consistência</th>
            <th style="text-align:center">Coberturas</th>
            <th style="text-align:center">Docs</th>
            <th>Vistoria &amp; Regras</th>
            <th style="text-align:right">Saúde</th>
          </tr>
        </thead>
        <tbody>
          ${summary.rows.map(r => {
            const p = r.product;
            const clClass = r.audit.parity.classification;
            const profileCnt = r.audit.parity.profiles.length;
            const statusBadge = clClass === "identical"
              ? `<span class="badge badge-ok">Regras iguais</span>`
              : clClass === "single"
                ? `<span class="badge badge-muted">Produto único</span>`
                : `<span class="badge badge-info">${profileCnt} perfis de regra</span>`;

            const flags = [
              ...r.techOpinions.map(t => `<span class="badge badge-info">${esc(Parser.formatTechnicalOpinion(t))}</span>`),
              r.hasFuncap ? `<span class="badge flag-violet">FUNCAP</span>` : "",
              r.hasMonthlyEndorsement ? `<span class="badge flag-teal">Endosso Mensal</span>` : ""
            ].filter(Boolean).join(" ");

            const scClass = r.audit.score >= 85 ? "badge-ok" : r.audit.score >= 60 ? "badge-warn" : "badge-err";
            return `
              <tr class="clickable-row" data-open-portfolio-idx="${r.index}">
                <td>
                  <div style="font-weight:700;color:var(--text-primary)">${esc(p.susepProductName)}</div>
                  <div class="mono" style="font-size:11px;color:var(--text-muted)">${esc(p.susepProductNumber)}</div>
                </td>
                <td>
                  <div style="font-size:12px;font-weight:600">${esc(trunc(p.branch, 28))}</div>
                  <div class="mono" style="font-size:11px;color:var(--text-muted)">Ramo ${p.branchId ?? "—"}</div>
                </td>
                <td>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <span class="badge badge-primary mono">${p.erpProductIds.length} ${p.erpProductIds.length === 1 ? "produto" : "produtos"}</span>
                    ${statusBadge}
                  </div>
                </td>
                <td style="text-align:center" title="${p.coverages.length} registros somando todos os produtos">
                  <strong class="mono">${r.uniqueCovs}</strong>
                </td>
                <td style="text-align:center" class="mono"><strong>${r.uniqueDocs}</strong></td>
                <td>${flags || `<span style="color:var(--text-muted);font-size:11.5px">Padrão</span>`}</td>
                <td style="text-align:right"><span class="badge ${scClass} mono">${r.audit.score}%</span></td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    `;

    document.querySelectorAll("[data-open-portfolio-idx]").forEach(row => {
      row.addEventListener("click", () => {
        selectProductAndOpen(Number(row.getAttribute("data-open-portfolio-idx")), "dashboard");
      });
    });

    // Distribuição por Ramo (HTML responsivo em largura total, leitura por extenso)
    const branchCountEl = document.getElementById("portfolio-branch-count");
    branchCountEl.textContent = `${summary.branches.length} ramo(s) SUSEP`;

    const branchListEl = document.getElementById("portfolio-branch-list");
    const maxErps = Math.max(1, ...summary.branches.map(b => b.erps));
    const palette = ["--primary", "--teal", "--violet", "--sky", "--warn"];

    branchListEl.innerHTML = summary.branches.map((b, idx) => {
      const pct = Math.max(4, Math.round((b.erps / maxErps) * 100));
      const col = palette[idx % palette.length];
      const prodLabel = b.products === 1 ? "1 Produto SUSEP" : `${b.products} Produtos SUSEP`;
      const erpLabelTxt = b.erps === 1 ? "1 Produto vinculado" : `${b.erps} Produtos vinculados`;
      const covLabelTxt = b.coverages === 1 ? "1 Cobertura × Causa" : `${b.coverages} Coberturas × Causas`;
      return `
        <div class="branch-dist-item">
          <div class="branch-dist-head">
            <div class="branch-dist-name">${esc(b.label)}</div>
            <span class="badge badge-muted mono">Ramo ${b.branchId ?? "—"}</span>
          </div>
          <div class="branch-dist-metrics">
            <span class="badge badge-primary">${esc(prodLabel)}</span>
            <span class="badge badge-ok">${esc(erpLabelTxt)}</span>
            <span class="badge badge-info">${esc(covLabelTxt)}</span>
          </div>
          <div class="branch-dist-track">
            <div class="branch-dist-fill" style="width:${pct}%;background:var(${col})"></div>
          </div>
        </div>
      `;
    }).join("");

    renderPortfolioGlobalSearch();
  }

  function renderPortfolioGlobalSearch() {
    const input = document.getElementById("portfolio-global-search");
    const clearBtn = document.getElementById("btn-clear-global-search");
    const box = document.getElementById("portfolio-search-results");
    const q = (input.value || "").trim().toLowerCase();

    clearBtn.classList.toggle("hidden", !q);
    if (!q) {
      box.innerHTML = `<div style="font-size:12px;color:var(--text-muted)">Digite um termo acima para pesquisar em todos os ${products.length} produto(s) SUSEP carregados (produtos vinculados, coberturas, documentos, regras da esteira, FUNCAP, tipos de vistoria, etc.).</div>`;
      return;
    }

    const hits = [];
    products.forEach((p, idx) => {
      const multi = getMultiGroupCoverageIds(p);
      if (`${p.susepProductName} ${p.susepProductNumber} ${p.branch} ${p.branchId}`.toLowerCase().includes(q)) {
        hits.push({ idx, tab: "dashboard", erp: "all", covKey: "", kind: "Produto SUSEP", title: p.susepProductName, detail: `${p.susepProductNumber} · ${p.branch}` });
      }
      (p.erpProductIds || []).forEach(id => {
        const name = erpName(id);
        if (`${id} ${name}`.toLowerCase().includes(q)) {
          hits.push({ idx, tab: "dashboard", erp: String(id), covKey: "", kind: `Produto #${id}`, title: name || `Produto ${id}`, detail: `Vinculado a ${p.susepProductName}` });
        }
      });
      const seenCov = new Set();
      const seenDoc = new Set();
      const seenBenefDoc = new Set();
      const seenComm = new Set();
      (p.coverages || []).forEach(c => {
        const ck = Parser.getCoverageKey(c);
        const displayName = covTitleText(c, multi);
        if (!seenCov.has(ck)) {
          seenCov.add(ck);
          const covHay = [
            c.coverageId, c.coverageName, displayName, c.causeType,
            c.eligibleForFuncap ? "funcap" : "",
            c.isMonthlyEndorsement ? "endosso mensal" : "",
            c.isTechnicalOpinion ? `${c.technicalOpinionType} ${Parser.formatTechnicalOpinion(c.technicalOpinionType)} vistoria` : "",
            ...(c.beneficiaryTypes || []).map(b => `${b} ${Parser.formatBeneficiary(b)}`),
            ...(c.steps?.preRegulation || []).flatMap(s => [s.name, Parser.formatStepName(s.code || s.name, "preRegulation"), ...(s.rules || []).filter(r => !/^(PERMITE_RESIDUO_IS|CHECAR_CARENCIA|REGRA_ETC)$/i.test(r))]),
            ...(c.steps?.regulation || []).flatMap(s => [s.name, Parser.formatStepName(s.code || s.name, "regulation"), ...(s.rules || []).filter(r => !/^(PERMITE_RESIDUO_IS|CHECAR_CARENCIA|REGRA_ETC)$/i.test(r))])
          ].join(" ").toLowerCase();
          if (covHay.includes(q)) {
            hits.push({ idx, tab: "flow", erp: "all", covKey: ck, kind: "Cobertura", title: `${displayName} · ${c.causeType || "Geral"}`, detail: p.susepProductName });
          }
        }
        (c.documentation || []).forEach(d => {
          if (seenDoc.has(d.erpDocumentId)) return;
          if (`${d.erpDocumentId} ${d.type}`.toLowerCase().includes(q)) {
            seenDoc.add(d.erpDocumentId);
            hits.push({ idx, tab: "docs", erp: "all", covKey: "", kind: `Doc #${d.erpDocumentId}`, title: trunc(d.type, 72), detail: `Exigido em ${p.susepProductName}` });
          }
        });
        (c.regulationBeneficiaryDocuments || []).forEach(rb => {
          const relLbl = Parser.formatRelationship(rb.relationship || rb.relationshipCode);
          (rb.requiredDocumentIds || []).forEach(docId => {
            const bKey = `${rb.relationship}|${docId}`;
            if (seenBenefDoc.has(bKey)) return;
            const docName = Parser.formatBeneficiaryDocName(docId) || `Doc ERP #${docId}`;
            if (`${docId} ${docName} ${relLbl} ${rb.relationship || ""}`.toLowerCase().includes(q)) {
              seenBenefDoc.add(bKey);
              hits.push({ idx, tab: "benef-docs", erp: "all", covKey: "", kind: `Benef. #${docId}`, title: trunc(`${relLbl} · ${docName}`, 72), detail: `Pgto Beneficiários · ${p.susepProductName}` });
            }
          });
        });
        (c.communications || []).forEach(cm => {
          const commKey = `${cm.routingKey || ""}|${cm.title || ""}|${cm.tenant || ""}`;
          if (seenComm.has(commKey)) return;
          const contactsHay = (cm.contacts || []).map(ct => `${ct.name || ""} ${ct.identification || ""}`).join(" ");
          if (`${cm.routingKey || ""} ${cm.title || ""} ${cm.tenant || ""} ${contactsHay}`.toLowerCase().includes(q)) {
            seenComm.add(commKey);
            hits.push({
              idx,
              tab: "comms",
              erp: "all",
              covKey: ck,
              kind: "Routing Key",
              title: trunc(cm.title || cm.routingKey, 72),
              detail: `${p.susepProductName} · ${trunc(cm.routingKey, 52)}`
            });
          }
        });
      });
    });

    const visible = hits.slice(0, 18);
    if (visible.length === 0) {
      box.innerHTML = `<div class="audit-item level-info"><div class="audit-item-title">Nenhum resultado para "${esc(q)}"</div><p class="audit-item-detail">Tente buscar por código de produto (ex.: 317, 52, 260), cobertura (MIP, MORTE, RCF), tipo de vistoria (Vistoria RCF, Vistoria DFI), FUNCAP ou código de documento.</p></div>`;
      return;
    }

    box.innerHTML = `
      <div style="font-size:12px;color:var(--text-muted)">Encontrados <strong>${hits.length}</strong> resultado(s)${hits.length > visible.length ? ` (exibindo os primeiros ${visible.length})` : ""}:</div>
      <div class="search-results-grid">
        ${visible.map((h, i) => `
          <button type="button" class="search-result-item" data-hit-idx="${i}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <span class="badge badge-primary mono">${esc(h.kind)}</span>
              <span style="font-size:11px;color:var(--primary);font-weight:600">Abrir →</span>
            </div>
            <div style="font-size:12.5px;font-weight:700;color:var(--text-primary)">${esc(h.title)}</div>
            <div style="font-size:11.5px;color:var(--text-muted)">${esc(h.detail)}</div>
          </button>
        `).join("")}
      </div>
    `;

    box.querySelectorAll("[data-hit-idx]").forEach(btn => {
      btn.addEventListener("click", () => {
        const h = visible[Number(btn.getAttribute("data-hit-idx"))];
        selectProductAndOpen(h.idx, h.tab, h.erp);
        if (h.covKey && h.tab === "flow") jumpToCoverageFlow(h.covKey);
      });
    });
  }

  // =========================================================================
  // 6. TAB 1: VISÃO DO PRODUTO & AUDITORIA
  // =========================================================================
  function renderDashboard() {
    const prod = getCurrentProduct();
    const covs = getFilteredCoverages(prod);
    const groups = getUniqueCoverageGroups(prod);
    const multiGroupIds = getMultiGroupCoverageIds(prod);
    const audit = Audit.runAudit(prod);

    const uniqueDocs = new Set();
    covs.forEach(c => (c.documentation || []).forEach(d => uniqueDocs.add(d.erpDocumentId)));

    const totalSteps = groups[0]
      ? ((groups[0].sample.steps?.preRegulation || []).length + (groups[0].sample.steps?.regulation || []).length)
      : 0;
    const rulesCount = (groups[0]?.sample.refusedReasons || []).length;
    const benefDocsSummary = Audit.summarizeRegulationBeneficiaryDocs(prod, selectedErpId);
    const commsSummary = Audit.summarizeCommunicationsForDisplay(prod, selectedErpId);

    document.getElementById("tab-count-audit").textContent = audit.counts.err + audit.counts.warn;
    document.getElementById("tab-count-steps").textContent = totalSteps;
    document.getElementById("tab-count-docs").textContent = uniqueDocs.size;
    document.getElementById("tab-count-benef-docs").textContent = benefDocsSummary.stats.uniqueDocIdsCount;
    document.getElementById("tab-count-rules").textContent = rulesCount;
    document.getElementById("tab-count-comms").textContent = commsSummary.stats.uniqueRoutingKeys;
    document.getElementById("tab-count-erp").textContent = Object.keys(erpNameMap).length;

    const erps = prod.erpProductIds || [];
    const parityLabelMap = {
      single: "Produto único",
      identical: "Regras iguais entre produtos",
      "distinct-profiles": "Perfis por cobertura",
      conflicting: "Regras próprias por produto"
    };
    const scoreColor = audit.score >= 85 ? "var(--ok)" : audit.score >= 60 ? "var(--warn)" : "var(--err)";
    const kpis = [
      {
        label: "Produtos Vinculados",
        value: erps.length,
        sub: `${parityLabelMap[audit.parity.classification] || "Configurado"} · ${erps.slice(0, 3).join(", ")}${erps.length > 3 ? "…" : ""}`,
        accent: "var(--primary)",
        iconBg: "var(--primary-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>`
      },
      {
        label: "Coberturas × Causas",
        value: groups.length,
        sub: `${covs.length} registro(s) no motor`,
        accent: "var(--teal)",
        iconBg: "var(--teal-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
      },
      {
        label: "Documentos Únicos",
        value: uniqueDocs.size,
        sub: "Exigidos nas coberturas",
        accent: "var(--violet)",
        iconBg: "var(--violet-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--violet)" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`
      },
      {
        label: "Status Permitidos",
        value: (prod.allowedStatusesIds || []).length,
        sub: `${(prod.allowedFollowTypesIds || []).length} follow-ups · ${(prod.allowedMovementsIds || []).length} mov.`,
        accent: "var(--sky)",
        iconBg: "var(--sky-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--sky)" stroke-width="2.2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`
      },
      {
        label: "Saúde do Cadastro",
        value: `${audit.score}%`,
        sub: `${audit.counts.err} crítico(s) · ${audit.counts.warn} atenção · ${audit.counts.info} info`,
        accent: scoreColor,
        iconBg: audit.score >= 85 ? "var(--ok-soft)" : audit.score >= 60 ? "var(--warn-soft)" : "var(--err-soft)",
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${scoreColor}" stroke-width="2.2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`
      }
    ];

    document.getElementById("kpi-grid").innerHTML = kpis.map(k => `
      <div class="kpi-card">
        <div class="kpi-accent" style="background:${k.accent}"></div>
        <div class="kpi-top">
          <span class="kpi-label">${esc(k.label)}</span>
          <span class="kpi-icon" style="background:${k.iconBg}">${k.icon}</span>
        </div>
        <div class="kpi-value mono tabular">${esc(k.value)}</div>
        <div class="kpi-sub" title="${esc(k.sub)}">${esc(k.sub)}</div>
      </div>
    `).join("");

    // Ficha Técnica (com Tipo de Vistoria dedicado)
    const stip = (prod.stipulator || [])[0]?.beneficiary;
    const hasFuncap = (prod.coverages || []).some(c => c.eligibleForFuncap);
    const hasEndorsement = (prod.coverages || []).some(c => c.isMonthlyEndorsement);
    const inspectionSet = Array.from(new Set(
      (prod.coverages || [])
        .filter(c => c.isTechnicalOpinion)
        .map(c => Parser.formatTechnicalOpinion(c.technicalOpinionType))
    ));
    const exceededInfo = Audit.getReserveAboveIsInfo(prod, selectedErpId === "all" ? null : [selectedErpId]);
    const extraRules = [
      hasFuncap ? "FUNCAP" : null,
      hasEndorsement ? "Endosso Mensal" : null,
      exceededInfo.allowed ? `Ajuste Reserva > IS (${exceededInfo.matchedErps.length} produto${exceededInfo.matchedErps.length === 1 ? "" : "s"})` : null
    ].filter(Boolean);

    document.getElementById("meta-updated").textContent = prod.updatedAt
      ? `Atualizado em ${formatDateBR(prod.updatedAt)} · ${prod.updatedUserName || "—"}`
      : "Sem data de atualização";

    const facts = [
      { k: "Processo SUSEP", v: prod.susepProductNumber, copy: prod.susepProductNumber, mono: true },
      { k: "Ramo", v: `${prod.branch} (ID ${prod.branchId ?? "—"})` },
      { k: "Tipo de Vistoria", v: inspectionSet.length ? inspectionSet.join(" · ") : "Não exige vistoria" },
      { k: "Estipulante Automático", v: stip ? `${personLabel(stip.personCode)} · ${stip.percentage}%` : "Não configurado", title: stip ? `personCode: ${stip.personCode}` : "" },
      { k: "Regras Adicionais", v: extraRules.length ? extraRules.join(" · ") : "Padrão" },
      { k: "Criado por", v: `${prod.createdUserName || "—"} (${formatDateBR(prod.createdAt)})` }
    ];

    document.getElementById("product-facts").innerHTML = facts.map(f => `
      <div class="fact-box" ${f.title ? `title="${esc(f.title)}"` : ""}>
        <div class="fact-label">${esc(f.k)}</div>
        <div class="fact-value ${f.mono ? "mono" : ""}">
          <span>${esc(f.v)}</span>
          ${f.copy ? `<button type="button" class="copy-mini" data-copy="${esc(f.copy)}" data-copy-label="${esc(f.k)}">Copiar</button>` : ""}
        </div>
      </div>
    `).join("");

    document.getElementById("product-facts").querySelectorAll("[data-copy]").forEach(btn => {
      btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy"), btn.getAttribute("data-copy-label")));
    });

    const linkedStrip = document.getElementById("linked-erps-strip");
    linkedStrip.innerHTML = `
      <div class="linked-products-title">Lista de Produtos vinculados (${erps.length}):</div>
      <div class="linked-products-list">
        ${erps.map(id => {
          const name = erpName(id) || "Sem nome no catálogo";
          const isSelected = String(selectedErpId) === String(id);
          return `<button type="button" class="linked-product-chip ${isSelected ? "is-active" : ""}" data-filter-erp="${esc(id)}" title="Clique para filtrar por este produto (${esc(id)} · ${esc(name)})"><strong class="mono">${esc(id)}</strong> <span>${esc(name)}</span></button>`;
        }).join("")}
      </div>
    `;

    linkedStrip.querySelectorAll("[data-filter-erp]").forEach(btn => {
      btn.addEventListener("click", () => {
        const clickedId = btn.getAttribute("data-filter-erp");
        selectedErpId = String(selectedErpId) === String(clickedId) ? "all" : clickedId;
        selectedDocCovFilter = "all";
        selectedCommCovFilter = "all";
        renderAll();
      });
    });

    // Tipos de Beneficiário do Produto (beneficiaryTypes)
    renderBeneficiaryTypesSection(prod);

    // Coberturas Configuradas no Produto (Por Cobertura vs Comparar por ERP)
    renderCoveragesSection(prod, audit, multiGroupIds);

    // Gráfico de Volume de Documentos
    const chartSvg = document.getElementById("docs-chart-svg");
    const rowH = 48;
    const chartH = Math.max(100, groups.length * rowH + 22);
    const maxDocs = Math.max(1, ...groups.map(g => (g.sample.documentation || []).length));
    const labelW = 290;
    const barAreaW = 225;
    const totalW = 620;
    chartSvg.setAttribute("viewBox", `0 0 ${totalW} ${chartH}`);

    chartSvg.innerHTML = groups.map((g, idx) => {
      const docs = g.sample.documentation || [];
      const insuredCnt = docs.filter(d => d.isInsuredDocument).length;
      const benefCnt = docs.filter(d => d.isBeneficiaryDocument && !d.isInsuredDocument).length;
      const internalCnt = docs.length - insuredCnt - benefCnt;

      const y = 12 + idx * rowH;
      const wIns = (insuredCnt / maxDocs) * barAreaW;
      const wInt = (internalCnt / maxDocs) * barAreaW;
      const wBen = (benefCnt / maxDocs) * barAreaW;
      const title = covTitleText(g.sample, multiGroupIds);

      return `
        <g class="svg-node" data-jump-docs="${esc(g.key)}">
          <rect x="0" y="${y - 4}" width="${totalW}" height="${rowH - 6}" rx="8" fill="transparent" />
          <text x="6" y="${y + 13}" font-size="12" font-weight="700" fill="var(--text-primary)">${esc(trunc(title, 36))}</text>
          <text x="6" y="${y + 29}" font-size="11" fill="var(--text-muted)">Cód. ${g.sample.coverageId} · ${esc(g.sample.causeType || "Geral")}</text>
          <rect x="${labelW}" y="${y + 7}" width="${barAreaW}" height="20" rx="6" fill="var(--bg-subtle)" stroke="var(--border)" />
          ${wIns > 0 ? `<rect x="${labelW}" y="${y + 7}" width="${wIns}" height="20" rx="6" fill="var(--primary)" />` : ""}
          ${wInt > 0 ? `<rect x="${labelW + wIns}" y="${y + 7}" width="${wInt}" height="20" rx="4" fill="var(--teal)" />` : ""}
          ${wBen > 0 ? `<rect x="${labelW + wIns + wInt}" y="${y + 7}" width="${wBen}" height="20" rx="4" fill="var(--violet)" />` : ""}
          <text x="${labelW + barAreaW + 12}" y="${y + 21}" font-size="12" font-family="var(--font-mono)" font-weight="700" fill="var(--text-primary)">
            ${docs.length} docs
          </text>
        </g>
      `;
    }).join("");

    chartSvg.querySelectorAll("[data-jump-docs]").forEach(el => {
      el.addEventListener("click", () => jumpToCoverageDocs(el.getAttribute("data-jump-docs")));
    });

    // Auditoria Automática
    const alertTotal = audit.counts.err + audit.counts.warn;
    const auditBadge = document.getElementById("audit-count");
    auditBadge.textContent = `${alertTotal} alerta(s)`;
    auditBadge.className = `badge mono ${audit.counts.err > 0 ? "badge-err" : alertTotal > 0 ? "badge-warn" : "badge-ok"}`;

    document.getElementById("audit-health").innerHTML = `
      <div style="flex:1">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted)">Saúde do Cadastro</div>
        <div class="health-bar-track">
          <div class="health-bar-fill" style="width:${audit.score}%;background:${scoreColor}"></div>
        </div>
        <div style="font-size:11.5px;color:var(--text-muted);margin-top:5px">
          ${audit.counts.total} verificação(ões) executadas automaticamente
        </div>
      </div>
      <div class="health-score mono tabular" style="color:${scoreColor}">${audit.score}</div>
    `;

    const lvlLabel = { ok: "OK", warn: "ATENÇÃO", err: "CRÍTICO", info: "INFO" };
    const lvlClass = { ok: "badge-ok", warn: "badge-warn", err: "badge-err", info: "badge-info" };
    document.getElementById("audit-list").innerHTML = audit.issues.map(item => `
      <div class="audit-item level-${item.level}">
        <div class="audit-item-head">
          <span class="audit-item-title">${esc(item.title)}</span>
          <span class="badge ${lvlClass[item.level]} mono">${lvlLabel[item.level]}</span>
        </div>
        <p class="audit-item-detail">${esc(item.detail)}</p>
      </div>
    `).join("") || `<div class="audit-item level-ok"><div class="audit-item-title">Cadastro íntegro</div><p class="audit-item-detail">Nenhuma inconsistência detectada.</p></div>`;
  }

  function renderBeneficiaryTypesSection(prod) {
    const summary = Audit.summarizeBeneficiaryTypes(prod, selectedErpId);
    const badge = document.getElementById("beneficiary-types-badge");
    const box = document.getElementById("beneficiary-types-box");

    badge.textContent = `${summary.types.length} tipo(s)`;

    if (summary.types.length === 0) {
      box.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted)">Nenhum tipo de beneficiário configurado nas coberturas deste produto.</div>`;
      return;
    }

    const badgeToneByCode = {
      THIRD: "badge-info",
      STIPULATOR: "badge-primary",
      HEIRS: "flag-violet",
      INSURED: "badge-ok",
      REQUESTOR: "badge-warn",
      PROVIDER: "flag-teal"
    };

    const tilesHtml = `
      <div class="benef-grid">
        ${summary.types.map(t => {
          const allCovs = t.coverageCount === summary.totalCoverages && summary.totalCoverages > 0;
          const tone = badgeToneByCode[t.code] || "badge-muted";
          return `
            <div class="benef-tile">
              <div class="benef-tile-head">
                <span class="benef-tile-name">${esc(t.label)}</span>
                <span class="badge ${tone} mono">${esc(t.code)}</span>
              </div>
              <div class="benef-tile-meta">
                ${allCovs
                  ? `Aplicado em todas as <strong>${summary.totalCoverages}</strong> cobertura(s)`
                  : `Aplicado em <strong>${t.coverageCount}</strong> de ${summary.totalCoverages} cobertura(s)`}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;

    const breakdownHtml = !summary.isUniform ? `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Cobertura × Tipo de Causa</th>
              <th>Beneficiários Autorizados</th>
            </tr>
          </thead>
          <tbody>
            ${summary.byCoverage.map(c => `
              <tr>
                <td><strong>${esc(c.displayName)}</strong> · <span style="color:var(--text-muted)">${esc(c.causeType)}</span></td>
                <td>${c.beneficiaryTypes.map(bt => `<span class="badge ${badgeToneByCode[bt.code] || "badge-muted"}">${esc(bt.label)}</span>`).join(" ") || "—"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    ` : "";

    const stipList = prod.stipulator || [];
    const stipStripHtml = stipList.length > 0 ? `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding-top:4px;border-top:1px solid var(--border-subtle)">
        <span style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-right:2px">Estipulante(s) Automático(s):</span>
        ${stipList.map(s => {
          const code = s.beneficiary?.personCode;
          const mapped = hasPersonName(code);
          return `<span class="badge ${mapped ? "badge-ok" : "badge-info"}" title="personCode: ${esc(code ?? "—")}">${esc(personLabel(code))} · ${s.beneficiary?.percentage ?? 0}%</span>`;
        }).join("")}
      </div>
    ` : "";

    box.innerHTML = tilesHtml + breakdownHtml + stipStripHtml;
  }

  function renderCoveragesSection(prod, audit, multiGroupIds) {
    const parity = audit.parity;
    const erps = prod.erpProductIds || [];
    const pBadge = document.getElementById("parity-badge");

    if (parity.classification === "single") {
      pBadge.textContent = "1 produto vinculado";
      pBadge.className = "badge badge-muted";
    } else if (parity.classification === "identical") {
      pBadge.textContent = `${erps.length} produtos · Regras iguais`;
      pBadge.className = "badge badge-ok";
    } else {
      pBadge.textContent = `${erps.length} produtos · ${parity.profiles.length} perfis`;
      pBadge.className = "badge badge-info";
    }

    document.getElementById("cov-view-by-coverage").classList.toggle("active", covViewMode === "by-coverage");
    document.getElementById("cov-view-by-erp").classList.toggle("active", covViewMode === "by-erp");

    const diffsBox = document.getElementById("parity-diffs-box");
    diffsBox.innerHTML = "";

    const container = document.getElementById("parity-table");

    // MODO PADRÃO: POR COBERTURA -> TIPOS DE CAUSA
    if (covViewMode === "by-coverage") {
      const covCards = Audit.summarizeCoveragesForDisplay(prod, selectedErpId);
      container.className = "cov-group-grid";
      container.innerHTML = covCards.map(g => {
        return `
          <div class="cov-group-card">
            <div class="cov-group-head">
              <div>
                <div class="cov-group-title">${esc(g.displayName)}</div>
                <div class="cov-group-sub">Cód. ${esc(g.coverageId)} · ${g.causes.length} tipo(s) de causa</div>
              </div>
              <span class="badge badge-primary mono" title="${esc(g.erps.map(id => erpLabel(id, 40)).join(", "))}">${g.erps.length} produto(s)</span>
            </div>

            <div class="cov-erps-row">
              ${g.erps.map(id => `<span class="badge badge-muted" title="${esc(erpName(id) || `Produto ${id}`)}"><strong class="mono">${id}</strong> ${esc(erpName(id) || "Sem nome")}</span>`).join("")}
            </div>

            <div class="cov-cause-list">
              ${g.causes.map(cause => {
                const regDeadline = Parser.formatDeadline(cause.sample.totalRegulatoryTime, true);
                const extras = [
                  cause.hasInspection ? `<span class="badge badge-info">${esc(cause.inspectionText)}</span>` : "",
                  cause.hasFuncap ? `<span class="badge flag-violet">FUNCAP (${esc(Parser.formatDeadline(cause.sample.funcapPaymentDeadLine, true))})</span>` : "",
                  cause.hasMonthlyEndorsement ? `<span class="badge flag-teal">Endosso Mensal</span>` : ""
                ].filter(Boolean).join("");
                const waitBadge = cause.waitingText !== "Sem carência"
                  ? `<span class="badge badge-warn">Carência: ${esc(cause.waitingText)}</span>`
                  : `<span class="badge badge-muted">Sem carência</span>`;

                return `
                  <div class="cov-cause-row">
                    <div class="cov-cause-top">
                      <span class="cov-cause-name">${esc(cause.causeType)}</span>
                      <div class="cov-cause-metrics">
                        <span class="badge badge-ok mono">${cause.docsCount} docs</span>
                        <span class="badge badge-primary mono">Prazo ${esc(regDeadline)}</span>
                      </div>
                    </div>
                    <div class="cov-cause-meta">
                      ${waitBadge}
                      ${extras}
                    </div>
                    ${cause.erpDiffs.length ? `
                      <div class="cov-diff-note">
                        <strong>Varia entre produtos:</strong> ${esc(cause.erpDiffs.join(" · "))}
                      </div>
                    ` : ""}
                    <div class="cov-cause-actions">
                      <button type="button" class="link-btn" data-cov-docs="${esc(cause.key)}">Ver documentos (${cause.docsCount}) →</button>
                      <button type="button" class="link-btn" data-cov-flow="${esc(cause.key)}">Ver esteira →</button>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `;
      }).join("") || `<div style="font-size:12.5px;color:var(--text-muted)">Nenhuma cobertura encontrada para o filtro atual.</div>`;

      container.querySelectorAll("[data-cov-docs]").forEach(btn => {
        btn.addEventListener("click", () => jumpToCoverageDocs(btn.getAttribute("data-cov-docs")));
      });
      container.querySelectorAll("[data-cov-flow]").forEach(btn => {
        btn.addEventListener("click", () => jumpToCoverageFlow(btn.getAttribute("data-cov-flow")));
      });
      return;
    }

    // MODO SECUNDÁRIO: COMPARAR POR ERP
    if (erps.length > 4) {
      const profiles = parity.profiles || [];
      container.className = "cov-group-grid";
      container.innerHTML = profiles.map(pl => `
        <div class="cov-group-card">
          <div class="cov-group-head">
            <div>
              <div class="cov-group-title">${esc(pl.erpGroupLabel)}</div>
              <div class="cov-group-sub">${pl.coverages.length} cobertura(s) × causa configuradas</div>
            </div>
            <span class="badge badge-primary mono">${pl.erps.length} ${pl.erps.length === 1 ? "produto" : "produtos"}</span>
          </div>
          <div class="cov-erps-row">
            ${pl.erps.map(id => `<span class="badge badge-muted" title="${esc(erpName(id) || `Produto ${id}`)}"><strong class="mono">${id}</strong> ${esc(trunc(erpName(id) || "", 20))}</span>`).join("")}
          </div>
          <div class="cov-cause-list">
            ${pl.coverages.map(c => {
              const wait = Parser.formatWaitingPeriod(c.policyConditions?.waitingPeriod, false);
              const extras = [
                c.isTechnicalOpinion ? Parser.formatTechnicalOpinion(c.technicalOpinionType) : null,
                c.eligibleForFuncap ? "FUNCAP" : null,
                c.isMonthlyEndorsement ? "Endosso Mensal" : null
              ].filter(Boolean).join(" · ");
              return `
                <div class="cov-cause-row">
                  <div class="cov-cause-top">
                    <div>
                      <div class="cov-cause-name">${esc(covTitleText(c, multiGroupIds))}</div>
                      <div style="font-size:11px;color:var(--text-muted)">${esc(c.causeType || "Geral")} · ${esc(wait)}${extras ? ` · ${esc(extras)}` : ""}</div>
                    </div>
                    <div class="cov-cause-metrics">
                      <span class="badge badge-ok mono">${(c.documentation || []).length} docs</span>
                      <span class="badge badge-primary mono">${esc(Parser.formatDeadline(c.totalRegulatoryTime, true))}</span>
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `).join("");
      return;
    }

    // Tabela lado a lado quando há até 4 ERPs
    container.className = "table-wrap";
    const allKeys = Array.from(new Set((prod.coverages || []).map(Parser.getCoverageKey)));
    const parityRows = allKeys.map(key => {
      const first = (prod.coverages || []).find(c => Parser.getCoverageKey(c) === key);
      const cells = erps.map(erp => {
        const match = (prod.coverages || []).find(c => String(c.product) === String(erp) && Parser.getCoverageKey(c) === key);
        if (!match) return { html: `<span class="badge badge-muted">—</span>`, sig: "MISSING" };
        const dCount = (match.documentation || []).length;
        const regText = Parser.formatDeadline(match.totalRegulatoryTime, true);
        const wait = Parser.formatWaitingPeriod(match.policyConditions?.waitingPeriod, false);
        const extra = [
          wait !== "Sem carência" ? `Carência: ${wait}` : null,
          match.isMonthlyEndorsement ? "Endosso Mensal" : null
        ].filter(Boolean).join(" · ");
        return {
          html: `
            <div style="display:flex;flex-direction:column;gap:3px">
              <span class="badge badge-ok mono">${dCount} docs · ${esc(regText)}</span>
              ${extra ? `<span style="font-size:11px;color:var(--text-muted)">${esc(extra)}</span>` : ""}
            </div>
          `,
          sig: Audit.buildCoverageSignature(match)
        };
      });
      const equal = cells.every(c => c.sig === cells[0]?.sig);
      return { name: covTitleText(first, multiGroupIds), cause: first?.causeType || "—", cells, equal };
    });

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Cobertura × Tipo de Causa</th>
            ${erps.map(e => `<th title="${esc(erpName(e) || `Produto ${e}`)}">${esc(erpLabel(e, 24))}</th>`).join("")}
            <th style="text-align:right">Situação</th>
          </tr>
        </thead>
        <tbody>
          ${parityRows.map(r => `
            <tr>
              <td>
                <div style="font-weight:700">${esc(r.name)}</div>
                <div style="font-size:11px;color:var(--text-muted)">${esc(r.cause)}</div>
              </td>
              ${r.cells.map(c => `<td>${c.html}</td>`).join("")}
              <td style="text-align:right">
                <span class="badge ${r.equal ? "badge-ok" : "badge-warn"}">${r.equal ? "Idêntico" : "Difere"}</span>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
  }

  // =========================================================================
  // 7. TAB 2: ESTEIRA & PRAZOS
  // =========================================================================
  function renderFlowTab() {
    const prod = getCurrentProduct();
    const groups = getUniqueCoverageGroups(prod);
    const multiGroupIds = getMultiGroupCoverageIds(prod);
    const audit = Audit.runAudit(prod);
    const sel = document.getElementById("flow-cov-select");

    if (!groups.some(g => g.key === selectedCovKey) && groups[0]) {
      selectedCovKey = groups[0].key;
    }

    sel.innerHTML = groups.map(g =>
      `<option value="${esc(g.key)}" ${g.key === selectedCovKey ? "selected" : ""}>[${g.sample.coverageId}] ${esc(covTitleText(g.sample, multiGroupIds))} — ${esc(g.sample.causeType || "Geral")}</option>`
    ).join("");

    const group = groups.find(g => g.key === selectedCovKey) || groups[0];
    if (!group) return;
    const cov = group.sample;

    const wait = cov.policyConditions?.waitingPeriod;
    const ded = cov.policyConditions?.deductible;
    const benLabels = (cov.beneficiaryTypes || []).map(Parser.formatBeneficiary).join(", ") || "—";
    const reserveInfo = Audit.getReserveAboveIsInfo(prod, group.erps);

    document.getElementById("flow-cov-pills").innerHTML = `
      <span class="badge badge-primary mono">Prazo Total: ${esc(Parser.formatDeadline(cov.totalRegulatoryTime, true))}</span>
      <span class="badge ${wait?.hasWaitingPeriod ? "badge-warn" : "badge-ok"}">
        Carência: ${esc(Parser.formatWaitingPeriod(wait, false))}
      </span>
      <span class="badge ${ded?.hasDeductible ? "badge-warn" : "badge-muted"}">
        Franquia: ${ded?.hasDeductible ? "Sim" : "Não"}
      </span>
      <span class="badge badge-muted">Beneficiário: ${esc(benLabels)}</span>
      <span class="badge ${reserveInfo.allowed ? "badge-ok" : "badge-err"}">
        Ajuste Reserva > IS: ${reserveInfo.allowed ? "Sim" : "Não"}
      </span>
      ${cov.isTechnicalOpinion ? `<span class="badge badge-info">Vistoria: ${esc(Parser.formatTechnicalOpinion(cov.technicalOpinionType))}</span>` : ""}
      ${cov.eligibleForFuncap ? `<span class="badge flag-violet">FUNCAP (${esc(Parser.formatDeadline(cov.funcapPaymentDeadLine, true))})</span>` : ""}
      ${cov.isMonthlyEndorsement ? `<span class="badge flag-teal">Endosso Mensal</span>` : ""}
    `;

    const preSteps = [...(cov.steps?.preRegulation || [])].sort((a, b) => a.order - b.order);
    const regSteps = [...(cov.steps?.regulation || [])].sort((a, b) => a.order - b.order);

    const activePool = selectedStepRef.phase === "regulation" ? regSteps : preSteps;
    if (!activePool.some(s => s.code === selectedStepRef.code)) {
      const def = preSteps[0] || regSteps[0];
      selectedStepRef = { phase: preSteps[0] ? "preRegulation" : "regulation", code: def ? def.code : "" };
    }

    // Swimlane SVG
    const svg = document.getElementById("flow-svg");
    const maxCols = Math.max(preSteps.length, regSteps.length, 1);
    const nodeW = 158;
    const gapX = 22;
    const startX = 24;
    const totalW = Math.max(820, startX * 2 + maxCols * nodeW + (maxCols - 1) * gapX);
    const totalH = 356;
    svg.setAttribute("viewBox", `0 0 ${totalW} ${totalH}`);

    const wrapStepLabel = text => {
      const s = String(text || "");
      if (s.length <= 18) return [s];
      const words = s.split(/\s+/);
      let line1 = "";
      let line2 = "";
      for (const w of words) {
        if (!line1) {
          line1 = w;
        } else if ((line1 + " " + w).length <= 18 && !line2) {
          line1 += " " + w;
        } else {
          line2 = line2 ? `${line2} ${w}` : w;
        }
      }
      return line2 ? [line1, trunc(line2, 22)] : [trunc(line1, 22)];
    };

    const drawLane = (steps, phase, laneY, title, colorVar) => {
      let out = `
        <rect x="10" y="${laneY}" width="${totalW - 20}" height="148" rx="14" fill="var(--bg-subtle)" stroke="var(--border)" />
        <circle cx="28" cy="${laneY + 23}" r="5" fill="var(${colorVar})" />
        <text x="42" y="${laneY + 27}" font-size="12" font-weight="700" fill="var(--text-primary)">${esc(title)} (${steps.length} etapas)</text>
      `;

      steps.forEach((st, idx) => {
        const x = startX + idx * (nodeW + gapX);
        const y = laneY + 42;
        const h = 88;
        const isSel = selectedStepRef.phase === phase && selectedStepRef.code === st.code;
        const isOutOfOrder = audit.outOfOrderSteps.has(`${group.key}::${phase}::${st.code}`);
        const strokeCol = isSel ? "var(--primary)" : isOutOfOrder ? "var(--warn)" : `var(${colorVar})`;
        const strokeW = isSel ? 2.8 : 1.5;

        if (idx > 0) {
          const prevX = startX + (idx - 1) * (nodeW + gapX) + nodeW;
          const midY = y + h / 2;
          out += `
            <line x1="${prevX}" y1="${midY}" x2="${x - 3}" y2="${midY}" stroke="var(--border-strong)" stroke-width="2" />
            <polygon points="${x},${midY} ${x - 8},${midY - 4.5} ${x - 8},${midY + 4.5}" fill="var(--text-muted)" />
          `;
        }

        const stepLabel = Parser.formatStepName(st.code || st.name, phase);
        const labelLines = wrapStepLabel(stepLabel);
        const reserveColor = reserveInfo.allowed ? "var(--ok)" : "var(--err)";
        const reserveText = reserveInfo.allowed ? "Ajuste > IS: Sim" : "Ajuste > IS: Não";

        out += `
          <g class="svg-node" data-phase="${phase}" data-code="${esc(st.code)}">
            <title>${esc(stepLabel)} (${esc(st.code)}) · SLA ${st.sla}d</title>
            ${isSel ? `<rect x="${x - 3}" y="${y - 3}" width="${nodeW + 6}" height="${h + 6}" rx="12" fill="none" stroke="var(--primary)" stroke-opacity="0.28" stroke-width="4" />` : ""}
            <rect class="node-box" x="${x}" y="${y}" width="${nodeW}" height="${h}" rx="10"
                  fill="var(--bg-surface)" stroke="${strokeCol}" stroke-width="${strokeW}" />
            <text x="${x + 11}" y="${y + 20}" font-size="11.5" font-family="var(--font-mono)" font-weight="700" fill="var(${colorVar})">
              #${st.order} · SLA ${st.sla}d
            </text>
            ${isOutOfOrder ? `
              <circle cx="${x + nodeW - 14}" cy="${y + 16}" r="8" fill="var(--warn-soft)" stroke="var(--warn)" />
              <text x="${x + nodeW - 14}" y="${y + 20}" font-size="10.5" font-weight="800" text-anchor="middle" fill="var(--warn)">!</text>
            ` : ""}
            ${labelLines.length === 1
              ? `<text x="${x + 11}" y="${y + 45}" font-size="12" font-weight="700" fill="var(--text-primary)">${esc(labelLines[0])}</text>`
              : `<text x="${x + 11}" y="${y + 39}" font-size="11.5" font-weight="700" fill="var(--text-primary)">${esc(labelLines[0])}</text>
                 <text x="${x + 11}" y="${y + 54}" font-size="11.5" font-weight="700" fill="var(--text-primary)">${esc(labelLines[1])}</text>`
            }
            <text x="${x + 11}" y="${y + 74}" font-size="11" font-weight="700" fill="${reserveColor}">
              ${reserveText}
            </text>
          </g>
        `;
      });
      return out;
    };

    let svgMarkup = drawLane(preSteps, "preRegulation", 12, "FASE 1 · PRÉ-REGULAÇÃO", "--primary");
    svgMarkup += `
      <line x1="${totalW / 2}" y1="160" x2="${totalW / 2}" y2="192" stroke="var(--primary)" stroke-width="2.2" stroke-dasharray="5 3" />
      <polygon points="${totalW / 2},194 ${totalW / 2 - 5.5},185 ${totalW / 2 + 5.5},185" fill="var(--primary)" />
    `;
    svgMarkup += drawLane(regSteps, "regulation", 196, "FASE 2 · REGULAÇÃO", "--teal");
    svg.innerHTML = svgMarkup;

    svg.querySelectorAll(".svg-node").forEach(el => {
      el.addEventListener("click", () => {
        selectedStepRef = { phase: el.getAttribute("data-phase"), code: el.getAttribute("data-code") };
        renderFlowTab();
      });
    });

    // Step Inspector
    const activeList = selectedStepRef.phase === "regulation" ? regSteps : preSteps;
    const step = activeList.find(s => s.code === selectedStepRef.code) || preSteps[0] || regSteps[0];
    const insp = document.getElementById("step-inspector");
    if (step) {
      const phaseName = selectedStepRef.phase === "regulation" ? "Regulação" : "Pré-Regulação";
      const stepDisplayName = Parser.formatStepName(step.code || step.name, selectedStepRef.phase);
      const isOut = audit.outOfOrderSteps.has(`${group.key}::${selectedStepRef.phase}::${step.code}`);
      const { extraRules } = analyzeStepRules(step);
      insp.innerHTML = `
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding-bottom:12px;border-bottom:1px solid var(--border-subtle)">
          <div>
            <div class="mono" style="font-size:11px;font-weight:600;color:var(--text-muted)">${phaseName} · Ordem #${step.order}</div>
            <h3 style="margin:3px 0 0;font-size:16px;font-weight:800;color:var(--text-primary)">${esc(stepDisplayName)}</h3>
            <div class="mono" style="font-size:11px;color:var(--text-muted);margin-top:2px">Código da etapa: ${esc(step.code)}</div>
          </div>
          <span class="badge badge-primary mono">SLA ${step.sla} ${Number(step.sla) === 1 ? "dia" : "dias"}</span>
        </div>

        ${isOut ? `
          <div class="audit-item level-warn">
            <div class="audit-item-title">Ordem invertida no cadastro</div>
            <p class="audit-item-detail">Esta etapa aparece fora de sequência no cadastro bruto, mas foi posicionada corretamente pela ordem oficial.</p>
          </div>
        ` : ""}

        <div>
          <div class="control-label" style="margin-bottom:7px">Regra de Ajuste na Reserva</div>
          <div class="step-residuo-box" style="flex-direction:column;align-items:stretch;gap:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
              <div>
                <div class="step-residuo-label">Permite Realizar Ajuste na Reserva Acima da IS</div>
                <div class="step-residuo-sub">${reserveInfo.allowed
                  ? `Habilitado para ${reserveInfo.matchedErps.length} de ${reserveInfo.totalScopeErps} produto(s) desta cobertura`
                  : "Não habilitado para os produtos desta cobertura"}</div>
              </div>
              <span class="badge ${reserveInfo.allowed ? "badge-ok" : "badge-err"}" style="font-size:12px;padding:4px 12px">
                ${reserveInfo.allowed ? "Sim" : "Não"}
              </span>
            </div>
            ${reserveInfo.allowed ? `
              <div style="display:flex;flex-wrap:wrap;gap:5px;padding-top:6px;border-top:1px solid var(--border-subtle)">
                ${reserveInfo.matchedErps.map(id => `<span class="badge badge-ok" style="white-space:normal" title="${esc(erpName(id) || `Produto ${id}`)}"><strong class="mono">${esc(id)}</strong> ${esc(erpName(id) || "Sem nome")}</span>`).join("")}
              </div>
            ` : ""}
          </div>
          ${extraRules.length > 0 ? `
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
              ${extraRules.map(r => `<span class="rule-tag" title="Regra adicional do motor">${esc(r)}</span>`).join("")}
            </div>
          ` : ""}
        </div>

        <div>
          <div class="control-label" style="margin-bottom:7px">Detalhes da Cobertura</div>
          <div class="fact-box" style="display:flex;flex-direction:column;gap:5px;font-size:12px">
            <div><span style="color:var(--text-muted)">Cobertura:</span> <strong>${esc(covTitleText(cov, multiGroupIds))}</strong></div>
            <div><span style="color:var(--text-muted)">Tipo de Causa:</span> <strong>${esc(cov.causeType || "—")}</strong></div>
            <div><span style="color:var(--text-muted)">Documentos obrigatórios:</span> <strong>${(cov.documentation || []).filter(d => d.isRequired).length} de ${(cov.documentation || []).length}</strong></div>
            <div><span style="color:var(--text-muted)">Tipo de Vistoria:</span> <strong>${cov.isTechnicalOpinion ? esc(Parser.formatTechnicalOpinion(cov.technicalOpinionType)) : "Não exige vistoria"}</strong></div>
            ${cov.eligibleForFuncap ? `<div><span style="color:var(--text-muted)">FUNCAP:</span> <strong>Elegível (Prazo: ${esc(Parser.formatDeadline(cov.funcapPaymentDeadLine, true))})</strong></div>` : ""}
            ${cov.isMonthlyEndorsement ? `<div><span style="color:var(--text-muted)">Endosso Mensal:</span> <strong>Sim</strong></div>` : ""}
            ${step.hasLetter !== undefined ? `<div><span style="color:var(--text-muted)">Emite carta:</span> <strong>${step.hasLetter ? "Sim" : "Não"}</strong></div>` : ""}
          </div>
        </div>

        ${wait?.hasWaitingPeriod ? `
          <div class="audit-item level-warn">
            <div class="audit-item-title">Regra de Carência Ativa</div>
            <p class="audit-item-detail">${esc(Parser.formatWaitingPeriod(wait, true))}</p>
          </div>
        ` : ""}
      `;
    }

    // Timeline SVG
    const totalDays = cov.totalRegulatoryTime?.value || 120;
    const reits = [...(cov.reiterations || [])].sort((a, b) => a.days - b.days);
    document.getElementById("timeline-summary").innerHTML = `
      <span class="badge badge-muted mono">Pendência de Aviso: ${esc(Parser.formatDeadline(cov.notificationPendingDeadLine, true))}</span>
      <span class="badge badge-muted mono">Pendência de Regulação: ${esc(Parser.formatDeadline(cov.regulationPendingDeadLine, true))}</span>
      <span class="badge badge-muted mono">Pendência de Pagamento: ${esc(Parser.formatDeadline(cov.paymentPendingDeadLine, true))}</span>
      ${cov.reportPendingDeadLine ? `<span class="badge badge-info mono">Pendência de Laudo: ${esc(Parser.formatDeadline(cov.reportPendingDeadLine, true))}</span>` : ""}
      ${cov.eligibleForFuncap && cov.funcapPaymentDeadLine ? `<span class="badge flag-violet mono">Pagamento FUNCAP: ${esc(Parser.formatDeadline(cov.funcapPaymentDeadLine, true))}</span>` : ""}
    `;

    const tSvg = document.getElementById("timeline-svg");
    const tW = 840;
    const tH = 152;
    const padL = 52;
    const padR = 64;
    const axisW = tW - padL - padR;
    const axisY = 76;
    tSvg.setAttribute("viewBox", `0 0 ${tW} ${tH}`);

    const typeColors = { Notification: "--primary", Beneficiary: "--violet", Regulation: "--teal" };

    const positioned = reits.map((r, idx) => {
      const rawX = padL + Math.min(1, r.days / Math.max(totalDays, 1)) * axisW;
      const above = idx % 2 === 0;
      return { ...r, rawX, labelX: rawX, above };
    });

    for (const side of [true, false]) {
      const sideItems = positioned.filter(p => p.above === side);
      for (let i = 1; i < sideItems.length; i++) {
        if (sideItems[i].labelX - sideItems[i - 1].labelX < 130) {
          sideItems[i].labelX = sideItems[i - 1].labelX + 130;
        }
      }
    }

    let tMarkup = `
      <line x1="${padL}" y1="${axisY}" x2="${tW - padR}" y2="${axisY}" stroke="var(--border-strong)" stroke-width="4" stroke-linecap="round" />
      <circle cx="${padL}" cy="${axisY}" r="6" fill="var(--text-primary)" />
      <text x="${padL}" y="${axisY + 24}" font-size="11.5" font-family="var(--font-mono)" font-weight="700" text-anchor="middle" fill="var(--text-muted)">D+0</text>
      <circle cx="${tW - padR}" cy="${axisY}" r="7" fill="var(--err)" />
      <text x="${tW - padR}" y="${axisY + 24}" font-size="12" font-family="var(--font-mono)" font-weight="800" text-anchor="middle" fill="var(--err)">D+${totalDays}</text>
      <text x="${tW - padR}" y="${axisY - 16}" font-size="11.5" font-weight="700" text-anchor="end" fill="var(--err)">Prazo Regulatório</text>
    `;

    positioned.forEach(r => {
      const col = typeColors[r.type] || "--primary";
      const stemY = r.above ? axisY - 26 : axisY + 26;
      const dayY = r.above ? axisY - 31 : axisY + 41;
      const lblY = r.above ? axisY - 46 : axisY + 56;
      tMarkup += `
        <path d="M ${r.rawX} ${axisY} L ${r.rawX} ${r.above ? axisY - 14 : axisY + 14} L ${r.labelX} ${stemY}" fill="none" stroke="var(${col})" stroke-width="1.6" />
        <circle cx="${r.rawX}" cy="${axisY}" r="5.5" fill="var(${col})" stroke="var(--bg-surface)" stroke-width="2" />
        <text x="${r.labelX}" y="${dayY}" font-size="11.5" font-family="var(--font-mono)" font-weight="800" text-anchor="middle" fill="var(${col})">D+${r.days}</text>
        <text x="${r.labelX}" y="${lblY}" font-size="11" font-weight="600" text-anchor="middle" fill="var(--text-primary)">${esc(trunc(r.description || r.event, 24))}</text>
      `;
    });

    tSvg.innerHTML = tMarkup;
  }

  // =========================================================================
  // 8. TAB 3: DOCUMENTOS POR COBERTURA (COBERTURA -> LISTA DE DOCUMENTOS)
  // =========================================================================
  function renderDocBadges(doc) {
    const roles = [];
    if (doc.isInsuredDocument) roles.push(`<span class="badge badge-ok">Segurado</span>`);
    if (doc.isBeneficiaryDocument) roles.push(`<span class="badge badge-info">Beneficiário</span>`);
    if (doc.isInternalDocument) roles.push(`<span class="badge badge-warn">Interno</span>`);
    if (roles.length === 0) roles.push(`<span class="badge badge-muted">Geral</span>`);

    const req = doc.isActive === false
      ? `<span class="badge badge-err">Inativo</span>`
      : doc.isRequired
        ? `<span class="badge badge-ok">Obrigatório</span>`
        : `<span class="badge badge-muted">Opcional</span>`;

    const extras = [
      doc.requiresDataValidation ? `<span class="badge badge-primary">Exige Validação</span>` : "",
      doc.isReportDocument ? `<span class="badge badge-muted">Laudo</span>` : ""
    ].filter(Boolean).join(" ");

    return {
      roleHtml: roles.join(" "),
      reqHtml: `${req}${extras ? " " + extras : ""}`
    };
  }

  function filterDocEntry(doc, q, roleFilter, reqFilter) {
    if (roleFilter === "insured" && !doc.isInsuredDocument) return false;
    if (roleFilter === "internal" && !doc.isInternalDocument) return false;
    if (roleFilter === "beneficiary" && !doc.isBeneficiaryDocument) return false;
    if (reqFilter === "required" && !doc.isRequired) return false;
    if (reqFilter === "validation" && !doc.requiresDataValidation) return false;
    if (q) {
      const hay = `${doc.erpDocumentId} ${doc.type}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function renderDocsTab() {
    const prod = getCurrentProduct();
    const docsSummary = Audit.summarizeCoverageDocsForDisplay(prod, selectedErpId);
    const groups = docsSummary.byCoverage;
    const multiGroupIds = getMultiGroupCoverageIds(prod);

    // Popula filtro por cobertura
    const covSel = document.getElementById("doc-cov-filter");
    if (selectedDocCovFilter !== "all" && !groups.some(g => g.key === selectedDocCovFilter)) {
      selectedDocCovFilter = "all";
    }
    covSel.innerHTML = `<option value="all" ${selectedDocCovFilter === "all" ? "selected" : ""}>Todas as coberturas (${groups.length})</option>` +
      groups.map(g => `<option value="${esc(g.key)}" ${selectedDocCovFilter === g.key ? "selected" : ""}>${esc(covTitleText(g.sample, multiGroupIds))} — ${esc(g.sample.causeType || "Geral")}</option>`).join("");

    document.getElementById("docs-mode-by-cov").classList.toggle("active", docsViewMode === "by-coverage");
    document.getElementById("docs-mode-matrix").classList.toggle("active", docsViewMode === "matrix");

    const q = (document.getElementById("doc-search").value || "").trim().toLowerCase();
    const roleFilter = document.getElementById("doc-filter").value;
    const reqFilter = document.getElementById("doc-req-filter").value;

    const visibleGroups = selectedDocCovFilter === "all"
      ? groups
      : groups.filter(g => g.key === selectedDocCovFilter);

    // Estatísticas consolidadas dos documentos nas coberturas selecionadas
    const uniqueDocMap = new Map();
    const visibleProductsSet = new Set();
    visibleGroups.forEach(g => {
      (g.erps || []).forEach(id => visibleProductsSet.add(id));
      (g.variants || []).forEach(v => {
        (v.docs || []).forEach(d => {
          if (!uniqueDocMap.has(d.erpDocumentId)) uniqueDocMap.set(d.erpDocumentId, d);
        });
      });
    });
    const allUniqueDocs = Array.from(uniqueDocMap.values());
    const insCount = allUniqueDocs.filter(d => d.isInsuredDocument).length;
    const benCount = allUniqueDocs.filter(d => d.isBeneficiaryDocument).length;
    const intCount = allUniqueDocs.filter(d => d.isInternalDocument).length;
    const prodScopeBadge = `<span class="badge badge-primary mono">${visibleProductsSet.size} ${visibleProductsSet.size === 1 ? "produto" : "produtos"}</span>`;

    const byCovContainer = document.getElementById("doc-by-coverage-list");
    const matrixWrap = document.getElementById("doc-matrix-wrap");
    const docNameMap = buildPortfolioDocNameMap();
    const removedSummary = Audit.summarizeRemovedBeneficiaryDocs(prod, selectedErpId, docNameMap);

    renderRemovedBeneficiaryDocs(removedSummary);

    const renderDocsTable = docs => `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:92px">Código</th>
              <th>Documento</th>
              <th style="width:170px">Responsável</th>
              <th style="width:200px">Exigência</th>
            </tr>
          </thead>
          <tbody>
            ${docs.map(d => {
              const { roleHtml, reqHtml } = renderDocBadges(d);
              return `
                <tr>
                  <td class="mono" style="font-weight:700;white-space:nowrap">${d.erpDocumentId}</td>
                  <td style="line-height:1.45">${esc(d.type)}</td>
                  <td style="white-space:nowrap">${roleHtml}</td>
                  <td style="white-space:nowrap">${reqHtml}</td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="4" style="text-align:center;padding:18px;color:var(--text-muted)">Nenhum documento configurado nesta cobertura.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    if (docsViewMode === "by-coverage") {
      byCovContainer.classList.remove("hidden");
      matrixWrap.classList.add("hidden");

      const removedByKey = new Map(removedSummary.byCoverage.map(r => [r.key, r]));

      const cardsHtml = visibleGroups.map(g => {
        const cov = g.sample;
        const removedEntry = removedByKey.get(g.key);
        const prodListTitle = g.erps.map(id => erpLabel(id, 42)).join(", ");
        const prodCountText = `${g.erps.length} ${g.erps.length === 1 ? "produto" : "produtos"}`;

        if (g.hasErpVariation && Array.isArray(g.variants) && g.variants.length > 1) {
          const renderedVariants = g.variants.map((v, vIdx) => {
            const prodMatched = matchesProductQuery(v.erps, q);
            const docs = (v.docs || [])
              .filter(d => filterDocEntry(d, prodMatched ? "" : q, roleFilter, reqFilter))
              .sort((a, b) => Number(b.isRequired) - Number(a.isRequired) || Number(a.erpDocumentId) - Number(b.erpDocumentId));

            if ((q || roleFilter !== "all" || reqFilter !== "all") && docs.length === 0) {
              return "";
            }
            const variantLabel = v.erps.length === 1
              ? `Variação #${vIdx + 1} · Produto:`
              : `Variação #${vIdx + 1} · Produtos (${v.erps.length}):`;
            return `
              <div class="comm-variant-block">
                ${renderLinkedProductsBar(v.erps, [], variantLabel)}
                ${renderDocsTable(docs)}
              </div>
            `;
          }).filter(Boolean).join("");

          if (!renderedVariants) return "";

          const covUniqueDocs = new Set(g.variants.flatMap(v => (v.docs || []).map(d => d.erpDocumentId))).size;
          return `
            <div class="doc-cov-card">
              <div class="doc-cov-header">
                <div class="doc-cov-title-row">
                  <span class="doc-cov-title">${esc(covTitleText(cov, multiGroupIds))}</span>
                  <span class="badge badge-primary">${esc(cov.causeType || "Geral")}</span>
                  <span class="badge badge-warn">${g.variants.length} variações entre produtos</span>
                </div>
                <div class="doc-cov-meta">
                  <span class="badge badge-ok mono">${covUniqueDocs} documento(s)</span>
                  ${removedEntry ? `<span class="badge badge-warn mono">${removedEntry.docIds.length} dispensado(s) p/ benef.</span>` : ""}
                  <span class="badge badge-primary mono" title="${esc(prodListTitle)}">${esc(prodCountText)}</span>
                </div>
              </div>
              ${renderedVariants}
              ${removedEntry ? `
                <div class="removed-docs-callout">
                  <div style="font-size:11.5px;font-weight:700;color:var(--warn)">Documentos dispensados para o beneficiário nesta cobertura (${removedEntry.docIds.length}):</div>
                  <div class="removed-docs-chips">
                    ${removedEntry.docs.map(rd => `
                      <span class="removed-doc-chip">
                        <strong class="mono">#${rd.id}</strong>
                        ${rd.name ? `<span>${esc(trunc(rd.name, 40))}</span>` : ""}
                      </span>
                    `).join("")}
                  </div>
                </div>
              ` : ""}
            </div>
          `;
        }

        const prodMatched = matchesProductQuery(g.erps, q);
        const docs = (g.docs || [])
          .filter(d => filterDocEntry(d, prodMatched ? "" : q, roleFilter, reqFilter))
          .sort((a, b) => Number(b.isRequired) - Number(a.isRequired) || Number(a.erpDocumentId) - Number(b.erpDocumentId));

        if ((q || roleFilter !== "all" || reqFilter !== "all") && docs.length === 0) {
          return "";
        }
        const reqCnt = docs.filter(d => d.isRequired && d.isActive !== false).length;

        return `
          <div class="doc-cov-card">
            <div class="doc-cov-header">
              <div class="doc-cov-title-row">
                <span class="doc-cov-title">${esc(covTitleText(cov, multiGroupIds))}</span>
                <span class="badge badge-primary">${esc(cov.causeType || "Geral")}</span>
              </div>
              <div class="doc-cov-meta">
                <span class="badge badge-ok mono">${docs.length} documento(s)</span>
                <span class="badge badge-muted mono">${reqCnt} obrigatório(s)</span>
                ${removedEntry ? `<span class="badge badge-warn mono">${removedEntry.docIds.length} dispensado(s) p/ benef.</span>` : ""}
                <span class="badge badge-primary mono" title="${esc(prodListTitle)}">${esc(prodCountText)}</span>
              </div>
            </div>
            ${renderLinkedProductsBar(g.erps)}
            ${renderDocsTable(docs)}
            ${removedEntry ? `
              <div class="removed-docs-callout">
                <div style="font-size:11.5px;font-weight:700;color:var(--warn)">Documentos dispensados para o beneficiário nesta cobertura (${removedEntry.docIds.length}):</div>
                <div class="removed-docs-chips">
                  ${removedEntry.docs.map(rd => `
                    <span class="removed-doc-chip">
                      <strong class="mono">#${rd.id}</strong>
                      ${rd.name ? `<span>${esc(trunc(rd.name, 40))}</span>` : ""}
                    </span>
                  `).join("")}
                </div>
              </div>
            ` : ""}
          </div>
        `;
      }).filter(Boolean).join("");

      document.getElementById("doc-matrix-summary").innerHTML = `
        <span class="badge badge-primary mono">${visibleGroups.length} cobertura(s) · ${allUniqueDocs.length} documento(s) único(s)</span>
        ${prodScopeBadge}
        <span class="badge badge-ok">Segurado: ${insCount}</span>
        <span class="badge badge-info">Beneficiário: ${benCount}</span>
        <span class="badge badge-warn">Interno: ${intCount}</span>
        ${removedSummary.hasAny ? `<span class="badge badge-warn mono">${removedSummary.uniqueDocIds.length} doc(s) dispensados p/ beneficiário</span>` : ""}
      `;

      byCovContainer.innerHTML = cardsHtml || `
        <div class="audit-item level-info">
          <div class="audit-item-title">Nenhum documento encontrado</div>
          <p class="audit-item-detail">Ajuste os filtros acima (cobertura, busca, responsável ou exigência) para visualizar os documentos.</p>
        </div>
      `;
      bindProductFilterChips(byCovContainer);
      return;
    }

    // MODO OPCIONAL: MATRIZ COMPARATIVA
    byCovContainer.classList.add("hidden");
    matrixWrap.classList.remove("hidden");

    const prodMatchedGroups = q ? visibleGroups.filter(g => matchesProductQuery(g.erps, q)) : [];
    const matrixGroups = prodMatchedGroups.length > 0 ? prodMatchedGroups : visibleGroups;
    const matrixDocQuery = prodMatchedGroups.length > 0 ? "" : q;

    const docMap = new Map();
    matrixGroups.forEach(g => {
      (g.docs || []).forEach(d => {
        const id = d.erpDocumentId;
        if (!docMap.has(id)) {
          docMap.set(id, { doc: d, byGroup: new Map() });
        }
        docMap.get(id).byGroup.set(g.key, d);
      });
    });

    const allDocs = Array.from(docMap.values());
    const rows = allDocs
      .filter(({ doc }) => filterDocEntry(doc, matrixDocQuery, roleFilter, reqFilter))
      .sort((a, b) => b.byGroup.size - a.byGroup.size || Number(a.doc.erpDocumentId) - Number(b.doc.erpDocumentId));

    document.getElementById("doc-matrix-summary").innerHTML = `
      <span class="badge badge-primary mono">Exibindo ${rows.length} de ${allDocs.length} documentos</span>
      ${prodScopeBadge}
      <span class="badge badge-ok">Segurado: ${insCount}</span>
      <span class="badge badge-info">Beneficiário: ${benCount}</span>
      <span class="badge badge-warn">Interno: ${intCount}</span>
    `;

    const formatMatrixProdsLabel = erps => {
      if (!erps || erps.length === 0) return "";
      if (erps.length <= 4) return `Prod. ${erps.join(", ")}`;
      return `${erps.length} produtos (${erps.slice(0, 3).join(", ")}…)`;
    };

    const table = document.getElementById("doc-matrix-table");
    table.innerHTML = `
      <thead>
        <tr>
          <th>Código</th>
          <th>Documento</th>
          <th>Responsável</th>
          ${matrixGroups.map(g => {
            const prodTip = g.erps.map(id => erpLabel(id, 42)).join(", ");
            return `
            <th style="text-align:center;min-width:158px" title="${esc(prodTip)}">
              <div>${esc(trunc(covTitleText(g.sample, multiGroupIds), 24))}</div>
              <div style="font-weight:500;text-transform:none;opacity:.85">${esc(g.sample.causeType || "Geral")}</div>
              <div class="matrix-cov-prods mono">${esc(formatMatrixProdsLabel(g.erps))}</div>
            </th>
          `;
          }).join("")}
        </tr>
      </thead>
      <tbody>
        ${rows.map(({ doc, byGroup }) => {
          const { roleHtml } = renderDocBadges(doc);
          const extraFlags = [
            doc.requiresDataValidation ? `<span class="badge badge-primary">Validação</span>` : "",
            doc.isReportDocument ? `<span class="badge badge-muted">Laudo</span>` : ""
          ].filter(Boolean).join(" ");

          return `
            <tr>
              <td class="mono" style="font-weight:700;white-space:nowrap">${doc.erpDocumentId}</td>
              <td style="max-width:440px;line-height:1.45">${esc(doc.type)}</td>
              <td style="white-space:nowrap">${roleHtml} ${extraFlags}</td>
              ${matrixGroups.map(g => {
                const entry = byGroup.get(g.key);
                if (!entry) return `<td style="text-align:center;color:var(--text-muted)">—</td>`;
                if (entry.isActive === false) return `<td style="text-align:center"><span class="badge badge-err">Inativo</span></td>`;
                return entry.isRequired
                  ? `<td style="text-align:center"><span class="badge badge-ok">Obrigatório</span></td>`
                  : `<td style="text-align:center"><span class="badge badge-muted">Opcional</span></td>`;
              }).join("")}
            </tr>
          `;
        }).join("") || `<tr><td colspan="${3 + matrixGroups.length}" style="text-align:center;padding:28px;color:var(--text-muted)">Nenhum documento encontrado com os filtros atuais.</td></tr>`}
      </tbody>
    `;
  }

  // =========================================================================
  // 8B. TAB 3B: DOCUMENTOS AUTOMÁTICOS PAGAMENTO BENEFICIÁRIOS
  // =========================================================================
  function renderBenefDocsTab() {
    const prod = getCurrentProduct();
    const docNameMap = buildPortfolioDocNameMap();
    const summary = Audit.summarizeRegulationBeneficiaryDocs(prod, selectedErpId, docNameMap);
    const { byCoverage, byRelationship, stats } = summary;

    // Popula filtros
    const covSel = document.getElementById("benef-doc-cov-filter");
    if (selectedBenefDocCovFilter !== "all" && !byCoverage.some(c => c.key === selectedBenefDocCovFilter)) {
      selectedBenefDocCovFilter = "all";
    }
    covSel.innerHTML = `<option value="all" ${selectedBenefDocCovFilter === "all" ? "selected" : ""}>Todas as coberturas (${byCoverage.length})</option>` +
      byCoverage.map(c => `<option value="${esc(c.key)}" ${selectedBenefDocCovFilter === c.key ? "selected" : ""}>${esc(c.displayName)} — ${esc(c.causeType)}</option>`).join("");

    const relSel = document.getElementById("benef-doc-rel-filter");
    if (selectedBenefDocRelFilter !== "all" && !byRelationship.some(r => r.relationship === selectedBenefDocRelFilter)) {
      selectedBenefDocRelFilter = "all";
    }
    relSel.innerHTML = `<option value="all" ${selectedBenefDocRelFilter === "all" ? "selected" : ""}>Todos os parentescos (${byRelationship.length})</option>` +
      byRelationship.map(r => `<option value="${esc(r.relationship)}" ${selectedBenefDocRelFilter === r.relationship ? "selected" : ""}>${esc(r.relationshipLabel)} (Cód. ${r.relationshipCode ?? "—"})</option>`).join("");

    document.getElementById("benef-docs-mode-by-cov").classList.toggle("active", benefDocsViewMode === "by-coverage");
    document.getElementById("benef-docs-mode-by-rel").classList.toggle("active", benefDocsViewMode === "by-relationship");

    const q = (document.getElementById("benef-doc-search").value || "").trim().toLowerCase();
    const byCovContainer = document.getElementById("benef-docs-by-cov-list");
    const byRelContainer = document.getElementById("benef-docs-by-rel-list");

    if (!summary.hasAny) {
      document.getElementById("benef-doc-summary").innerHTML = `
        <span class="badge badge-muted mono">0 cobertura(s) configurada(s)</span>
      `;
      const emptyHtml = `
        <div class="audit-item level-info">
          <div class="audit-item-title">Nenhum registro configurado neste produto</div>
          <p class="audit-item-detail">Este produto não possui regras de documentos automáticos de pagamento a beneficiários cadastradas no momento.</p>
        </div>
      `;
      byCovContainer.classList.remove("hidden");
      byRelContainer.classList.add("hidden");
      byCovContainer.innerHTML = emptyHtml;
      byRelContainer.innerHTML = "";
      return;
    }

    const erpScopeBadge = stats.totalScopeErpsCount > stats.configuredErpsCount
      ? `<span class="badge badge-warn mono">${stats.configuredErpsCount} de ${stats.totalScopeErpsCount} produtos configurados</span>`
      : `<span class="badge badge-primary mono">${stats.configuredErpsCount} ${stats.configuredErpsCount === 1 ? "produto configurado" : "produtos configurados"}</span>`;

    document.getElementById("benef-doc-summary").innerHTML = `
      <span class="badge badge-primary mono">${stats.totalCoveragesWithConfig} cobertura(s) · ${stats.uniqueDocIdsCount} documento(s) único(s)</span>
      <span class="badge badge-info">${stats.uniqueRelationshipsCount} parentesco(s) configurado(s)</span>
      ${erpScopeBadge}
      <span class="badge badge-ok">Exigência automática no pagamento</span>
    `;

    const matchesSearch = (rel, doc) => {
      if (!q) return true;
      const hay = `${doc.id} ${doc.name || ""} ${rel.relationshipLabel} ${rel.relationship} ${rel.relationshipCode ?? ""}`.toLowerCase();
      return hay.includes(q);
    };

    const renderBenefRelTable = relationships => `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:190px">Parentesco</th>
              <th style="width:84px;text-align:center">Qtd.</th>
              <th>Documentos Automáticos Exigidos no Pagamento</th>
            </tr>
          </thead>
          <tbody>
            ${relationships.map(r => `
              <tr>
                <td style="vertical-align:top">
                  <div style="font-weight:800;color:var(--text-primary);font-size:13px">${esc(r.relationshipLabel)}</div>
                  <div class="mono" style="font-size:11px;color:var(--text-muted)">Cód. ${r.relationshipCode ?? "—"} · ${esc(r.relationship)}</div>
                </td>
                <td class="mono" style="text-align:center;font-weight:700;vertical-align:top">${r.docs.length}</td>
                <td>
                  <div class="benef-doc-items">
                    ${r.docs.map(d => `
                      <div class="benef-doc-line">
                        <div class="benef-doc-line-main">
                          <strong class="mono" style="color:var(--primary);white-space:nowrap">#${d.id}</strong>
                          <span>${esc(d.name || `Documento ERP #${d.id}`)}</span>
                        </div>
                        <span class="badge badge-ok">Obrigatório</span>
                      </div>
                    `).join("")}
                  </div>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    if (benefDocsViewMode === "by-coverage") {
      byCovContainer.classList.remove("hidden");
      byRelContainer.classList.add("hidden");

      const visibleCovs = selectedBenefDocCovFilter === "all"
        ? byCoverage
        : byCoverage.filter(c => c.key === selectedBenefDocCovFilter);

      const cardsHtml = visibleCovs.map(cov => {
        const erpListTitle = cov.erps.map(id => erpLabel(id, 42)).join(", ");
        const isPartial = cov.erpsWithoutConfig && cov.erpsWithoutConfig.length > 0;
        const prodCountText = isPartial
          ? `${cov.erps.length} de ${cov.allCoverageErps.length} produtos`
          : `${cov.erps.length} ${cov.erps.length === 1 ? "produto" : "produtos"}`;
        const prodCountClass = isPartial ? "badge-warn" : "badge-primary";

        if (cov.hasErpVariation && Array.isArray(cov.variants) && cov.variants.length > 1) {
          const renderedVariants = cov.variants.map((v, vIdx) => {
            const erpMatched = matchesProductQuery(v.erps, q);
            const filteredRels = v.relationships
              .filter(r => selectedBenefDocRelFilter === "all" || r.relationship === selectedBenefDocRelFilter)
              .map(r => {
                const docs = erpMatched ? r.docs : r.docs.filter(d => matchesSearch(r, d));
                return { ...r, docs };
              })
              .filter(r => r.docs.length > 0);

            if (filteredRels.length === 0) return "";
            const variantLabel = v.erps.length === 1
              ? `Variação #${vIdx + 1} · Produto:`
              : `Variação #${vIdx + 1} · Produtos (${v.erps.length}):`;

            return `
              <div class="comm-variant-block">
                ${renderLinkedProductsBar(v.erps, [], variantLabel)}
                ${renderBenefRelTable(filteredRels)}
              </div>
            `;
          }).filter(Boolean).join("");

          if (!renderedVariants) return "";

          const totalDocsInCov = cov.uniqueDocIds.length;
          return `
            <div class="doc-cov-card">
              <div class="doc-cov-header">
                <div class="doc-cov-title-row">
                  <span class="doc-cov-title">${esc(cov.displayName)}</span>
                  <span class="badge badge-primary">${esc(cov.causeType)}</span>
                  <span class="badge badge-warn">${cov.variants.length} variações entre produtos</span>
                </div>
                <div class="doc-cov-meta">
                  <span class="badge badge-info mono">${cov.relationships.length} parentesco(s)</span>
                  <span class="badge badge-ok mono">${totalDocsInCov} documento(s) único(s)</span>
                  <span class="badge ${prodCountClass} mono" title="${esc(erpListTitle)}">${esc(prodCountText)}</span>
                </div>
              </div>
              ${isPartial ? renderLinkedProductsBar([], cov.erpsWithoutConfig) : ""}
              ${renderedVariants}
            </div>
          `;
        }

        const erpMatched = matchesProductQuery(cov.erps, q);
        const filteredRels = cov.relationships
          .filter(r => selectedBenefDocRelFilter === "all" || r.relationship === selectedBenefDocRelFilter)
          .map(r => {
            const docs = erpMatched ? r.docs : r.docs.filter(d => matchesSearch(r, d));
            return { ...r, docs };
          })
          .filter(r => r.docs.length > 0);

        if (filteredRels.length === 0) return "";
        const totalDocsInCov = new Set(filteredRels.flatMap(r => r.docs.map(d => d.id))).size;

        return `
          <div class="doc-cov-card">
            <div class="doc-cov-header">
              <div class="doc-cov-title-row">
                <span class="doc-cov-title">${esc(cov.displayName)}</span>
                <span class="badge badge-primary">${esc(cov.causeType)}</span>
              </div>
              <div class="doc-cov-meta">
                <span class="badge badge-info mono">${filteredRels.length} parentesco(s)</span>
                <span class="badge badge-ok mono">${totalDocsInCov} documento(s) único(s)</span>
                <span class="badge ${prodCountClass} mono" title="${esc(erpListTitle)}">${esc(prodCountText)}</span>
              </div>
            </div>
            ${renderLinkedProductsBar(cov.erps, cov.erpsWithoutConfig)}
            ${renderBenefRelTable(filteredRels)}
          </div>
        `;
      }).filter(Boolean).join("");

      byCovContainer.innerHTML = cardsHtml || `
        <div class="audit-item level-info">
          <div class="audit-item-title">Nenhum documento encontrado</div>
          <p class="audit-item-detail">Ajuste os filtros acima (cobertura, parentesco ou busca) para visualizar os documentos automáticos.</p>
        </div>
      `;
      bindProductFilterChips(byCovContainer);
      return;
    }

    // MODO SECUNDÁRIO: POR PARENTESCO (CONSOLIDADO)
    byCovContainer.classList.add("hidden");
    byRelContainer.classList.remove("hidden");

    const visibleRels = byRelationship.filter(r => {
      if (selectedBenefDocRelFilter !== "all" && r.relationship !== selectedBenefDocRelFilter) return false;
      if (selectedBenefDocCovFilter !== "all" && !r.coverages.some(c => c.key === selectedBenefDocCovFilter)) return false;
      return true;
    });

    const relCardsHtml = visibleRels.map(r => {
      const relErps = Array.isArray(r.erps) ? r.erps : [];
      const erpMatched = matchesProductQuery(relErps, q);
      const docs = erpMatched ? r.docs : r.docs.filter(d => matchesSearch(r, d));
      if (docs.length === 0) return "";
      const erpListTitle = relErps.map(id => erpLabel(id, 42)).join(", ");
      const relProdCountText = `${relErps.length} ${relErps.length === 1 ? "produto" : "produtos"}`;
      return `
        <div class="doc-cov-card">
          <div class="doc-cov-header">
            <div class="doc-cov-title-row">
              <span class="doc-cov-title">${esc(r.relationshipLabel)}</span>
              <span class="badge badge-info mono">Cód. ${r.relationshipCode ?? "—"} · ${esc(r.relationship)}</span>
            </div>
            <div class="doc-cov-meta">
              <span class="badge badge-ok mono">${docs.length} documento(s)</span>
              <span class="badge badge-primary mono">${r.coverages.length} cobertura(s)</span>
              <span class="badge badge-primary mono" title="${esc(erpListTitle)}">${esc(relProdCountText)}</span>
            </div>
          </div>
          ${renderLinkedProductsBar(relErps)}
          <div class="comm-cov-chips">
            ${r.coverages.map(c => `<span class="badge badge-muted">${esc(c.displayName)} · ${esc(c.causeType)}</span>`).join("")}
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:92px">Código</th>
                  <th>Documento</th>
                  <th style="width:150px">Responsável</th>
                  <th style="width:140px">Exigência</th>
                </tr>
              </thead>
              <tbody>
                ${docs.map(d => `
                  <tr>
                    <td class="mono" style="font-weight:700">${d.id}</td>
                    <td style="line-height:1.45">${esc(d.name || `Documento ERP #${d.id}`)}</td>
                    <td><span class="badge badge-info">Beneficiário</span></td>
                    <td><span class="badge badge-ok">Obrigatório</span></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).filter(Boolean).join("");

    byRelContainer.innerHTML = relCardsHtml || `
      <div class="audit-item level-info">
        <div class="audit-item-title">Nenhum parentesco encontrado</div>
        <p class="audit-item-detail">Ajuste os filtros acima para visualizar os documentos automáticos por parentesco.</p>
      </div>
    `;
    bindProductFilterChips(byRelContainer);
  }

  // =========================================================================
  // 9. TAB 4: REGRAS GERAIS, MOTIVOS RECUSA & STATUS
  // =========================================================================
  function analyzeStepRules(step) {
    const raw = Array.isArray(step?.rules) ? step.rules : [];
    const extraRules = raw.filter(r => !/^(PERMITE_RESIDUO_IS|CHECAR_CARENCIA|REGRA_ETC)$/i.test(String(r).trim()));
    return { extraRules };
  }

  function renderRulesTab() {
    const prod = getCurrentProduct();
    const groups = getUniqueCoverageGroups(prod);
    const multiGroupIds = getMultiGroupCoverageIds(prod);
    const sampleCov = groups[0]?.sample;

    const condHtml = groups.map(g => {
      const c = g.sample;
      const pc = c.policyConditions || {};
      const wp = pc.waitingPeriod || {};
      const ded = pc.deductible || {};
      const bens = (c.beneficiaryTypes || []).map(Parser.formatBeneficiary).join(", ") || "—";
      const extras = [
        c.isTechnicalOpinion ? `<span class="badge badge-info">Vistoria: ${esc(Parser.formatTechnicalOpinion(c.technicalOpinionType))}</span>` : "",
        c.eligibleForFuncap ? `<span class="badge flag-violet">FUNCAP (${esc(Parser.formatDeadline(c.funcapPaymentDeadLine, true))})</span>` : "",
        c.isMonthlyEndorsement ? `<span class="badge flag-teal">Endosso Mensal</span>` : "",
        c.reportPendingDeadLine ? `<span class="badge badge-muted mono">Prazo de Laudo: ${esc(Parser.formatDeadline(c.reportPendingDeadLine, true))}</span>` : ""
      ].filter(Boolean).join(" ");

      return `
        <div class="fact-box" style="display:flex;flex-direction:column;gap:5px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong style="font-size:13px">${esc(covTitleText(c, multiGroupIds))}</strong>
            <span class="badge badge-primary">${esc(c.causeType || "Geral")}</span>
          </div>
          <div style="font-size:12px;color:var(--text-secondary)">
            <strong>Carência:</strong> ${wp.hasWaitingPeriod ? `<span class="badge badge-warn">${esc(Parser.formatWaitingPeriod(wp, false))}</span> ${esc(wp.description || Parser.formatBusinessDay(wp.businessDay))}` : "Sem carência"}
          </div>
          <div style="font-size:12px;color:var(--text-secondary)">
            <strong>Franquia:</strong> ${ded.hasDeductible ? "Sim" : "Não possui"} ·
            <strong>Prescrição:</strong> ${esc(Parser.formatLimitationPeriod(pc.limitationPeriod))} ·
            <strong>Beneficiário:</strong> ${esc(bens)}
          </div>
          ${extras ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:3px">${extras}</div>` : ""}
        </div>
      `;
    }).join("");

    const stipHtml = (prod.stipulator || []).map(s => {
      const code = s.beneficiary?.personCode;
      const mapped = hasPersonName(code);
      return `
      <div class="audit-item level-info">
        <div class="audit-item-head">
          <span class="audit-item-title" title="personCode: ${esc(code ?? "—")}">Estipulante Automático · ${esc(personLabel(code))}</span>
          <div style="display:flex;gap:5px;align-items:center">
            ${!mapped && code !== undefined ? `<span class="badge badge-muted mono">Cód. ${esc(code)}</span>` : ""}
            <span class="badge badge-info mono">${s.beneficiary?.percentage ?? 0}%</span>
          </div>
        </div>
        <p class="audit-item-detail">${esc(s.beneficiary?.justification || "Sem justificativa")}</p>
        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;max-height:90px;overflow-y:auto">
          ${(s.erpProductIds || []).map(id => `<span class="badge badge-primary">${esc(erpLabel(id, 28))}</span>`).join("")}
        </div>
      </div>
    `;
    }).join("");

    document.getElementById("policy-conditions-box").innerHTML = condHtml + stipHtml || `<p style="font-size:12px;color:var(--text-muted)">Nenhuma condição cadastrada.</p>`;

    // Refused Reasons
    const refused = sampleCov?.refusedReasons || [];
    document.getElementById("refused-count-badge").textContent = `${refused.length} motivo(s)`;
    document.getElementById("refused-reasons-box").innerHTML = refused.map(r => `
      <div class="audit-item level-err">
        <div class="audit-item-head">
          <span class="mono" style="font-size:12.5px;font-weight:800;color:var(--err)">Recusa #${r.refusedReasonCode}</span>
          <span class="badge badge-muted mono">Follow-up #${r.followUpTypeCode}</span>
        </div>
        <p class="audit-item-detail" style="color:var(--text-primary)">${highlightVars(r.defaultFollow)}</p>
      </div>
    `).join("") || `<p style="font-size:12px;color:var(--text-muted)">Nenhum motivo de recusa cadastrado.</p>`;

    // Allowed IDs (sem nomes crus de propriedades JSON)
    const qId = (document.getElementById("allowed-id-search").value || "").trim();
    const chipBlock = (title, ids) => {
      const list = ids || [];
      const hasMatch = qId && list.some(id => String(id) === qId);
      return `
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <span style="font-size:12.5px;font-weight:700">${title} <span class="mono" style="color:var(--text-muted)">(${list.length})</span></span>
            ${qId ? `<span class="badge ${hasMatch ? "badge-ok" : "badge-muted"}">${hasMatch ? `Código ${esc(qId)} permitido` : "Não encontrado"}</span>` : ""}
          </div>
          <div class="id-chip-grid">
            ${list.map(id => {
              const isMatch = qId && String(id) === qId;
              return `<span class="id-chip ${isMatch ? "match" : ""}">${id}</span>`;
            }).join("") || `<span style="font-size:12px;color:var(--text-muted)">Lista vazia</span>`}
          </div>
        </div>
      `;
    };

    document.getElementById("allowed-ids-box").innerHTML =
      chipBlock("Status Permitidos", prod.allowedStatusesIds) +
      chipBlock("Tipos de Follow-up Permitidos", prod.allowedFollowTypesIds) +
      chipBlock("Movimentações Permitidas", prod.allowedMovementsIds) +
      chipBlock("Classificações de Causa Permitidas", prod.allowedCauseClassificationTypesIds);
  }

  // =========================================================================
  // 9B. TAB 5: ROUTINGKEYS DE COMUNICAÇÃO/EMAIL (TODAS AS COBERTURAS & ERPs)
  // =========================================================================
  function formatEmailTitle(title) {
    if (!title) return `<span style="color:var(--text-muted);font-size:11.5px">Padrão do serviço (sem assunto fixo)</span>`;
    const highlighted = esc(title).replace(/(mudar_aqui|x{5,})/gi, '<span class="comm-email-placeholder">$1</span>');
    return `<div class="comm-email-title">${highlighted}</div>`;
  }

  function renderContactsCell(contacts) {
    if (!contacts || contacts.length === 0) {
      return `<span class="badge badge-muted">Sem destinatários fixos</span>`;
    }
    return `
      <div class="comm-contacts-list">
        ${contacts.map(ct => `
          <span class="comm-contact-chip">
            ${ct.name ? `<strong>${esc(ct.name)}</strong>` : ""}
            ${ct.identification ? `<span class="comm-contact-email">${esc(ct.identification)}</span>` : ""}
          </span>
        `).join("")}
      </div>
    `;
  }

  function filterCommItem(item, q, typeFilter) {
    if (typeFilter === "with-title" && !item.title) return false;
    if (typeFilter === "with-contacts" && (!item.contacts || item.contacts.length === 0)) return false;
    if (typeFilter === "duplicates" && !item.isDuplicate) return false;
    if (q) {
      const contactsHay = (item.contacts || []).map(ct => `${ct.name || ""} ${ct.identification || ""}`).join(" ");
      const hay = `${item.routingKey} ${item.title || ""} ${item.tenant || ""} ${contactsHay}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function renderCommItemsTable(items) {
    if (!items.length) {
      return `<div style="padding:14px 16px;font-size:12px;color:var(--text-muted)">Nenhum evento de comunicação encontrado para o filtro aplicado.</div>`;
    }
    return `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:36%">Routing Key</th>
              <th style="width:30%">Assunto do E-mail &amp; Tenant</th>
              <th style="width:26%">Destinatários</th>
              <th style="width:8%">Ação</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(cm => `
              <tr>
                <td>
                  <div class="comm-rk-cell">
                    <code class="mono comm-rk-code">${esc(cm.routingKey)}</code>
                    ${cm.isDuplicate ? `<span class="badge badge-warn mono" title="Esta routing key aparece ${cm.occurrenceCount} vezes idêntica no cadastro JSON">Duplicada (×${cm.occurrenceCount})</span>` : ""}
                  </div>
                </td>
                <td>
                  ${formatEmailTitle(cm.title)}
                  ${cm.tenant ? `<div style="margin-top:4px"><span class="badge badge-info mono">Tenant: ${esc(cm.tenant)}</span></div>` : ""}
                </td>
                <td>${renderContactsCell(cm.contacts)}</td>
                <td style="white-space:nowrap">
                  <button type="button" class="copy-mini" data-copy-rk="${esc(cm.routingKey)}">Copiar</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderCommsTab() {
    const prod = getCurrentProduct();
    const summary = Audit.summarizeCommunicationsForDisplay(prod, selectedErpId);
    const { byCoverage, byProfile, stats } = summary;

    // Popula filtro por cobertura
    const covSel = document.getElementById("comms-cov-filter");
    if (selectedCommCovFilter !== "all" && !byCoverage.some(c => c.key === selectedCommCovFilter)) {
      selectedCommCovFilter = "all";
    }
    covSel.innerHTML = `<option value="all" ${selectedCommCovFilter === "all" ? "selected" : ""}>Todas as coberturas (${byCoverage.length})</option>` +
      byCoverage.map(c => `<option value="${esc(c.key)}" ${selectedCommCovFilter === c.key ? "selected" : ""}>${esc(c.displayName)} — ${esc(c.causeType)}</option>`).join("");

    document.getElementById("comms-mode-by-cov").classList.toggle("active", commsViewMode === "by-coverage");
    document.getElementById("comms-mode-by-profile").classList.toggle("active", commsViewMode === "by-profile");

    const q = (document.getElementById("comms-search").value || "").trim().toLowerCase();
    const typeFilter = document.getElementById("comms-type-filter").value;

    // Resumo superior
    document.getElementById("comms-summary").innerHTML = `
      <span class="badge badge-primary mono">${stats.totalCoverages} cobertura(s) · ${stats.uniqueRoutingKeys} routing key(s) única(s)</span>
      <span class="badge ${stats.totalProfiles > 1 ? "badge-info" : "badge-muted"} mono">${stats.totalProfiles} configuração(ões) distinta(s)</span>
      <span class="badge ${stats.uniqueTitlesCount > 0 ? "badge-ok" : "badge-muted"}">${stats.uniqueTitlesCount} assunto(s) de e-mail</span>
      <span class="badge ${stats.uniqueContactsCount > 0 ? "badge-ok" : "badge-muted"}">${stats.uniqueContactsCount} destinatário(s) único(s)</span>
      ${stats.tenants.map(t => `<span class="badge flag-violet mono">Tenant: ${esc(t)}</span>`).join("")}
      ${stats.duplicateEntriesCount > 0 ? `<span class="badge badge-warn mono">${stats.duplicateEntriesCount} duplicidade(s) no cadastro</span>` : ""}
    `;

    const byCovContainer = document.getElementById("comms-by-coverage-list");
    const byProfileContainer = document.getElementById("comms-by-profile-list");

    const bindCopyButtons = container => {
      container.querySelectorAll("[data-copy-rk]").forEach(btn => {
        btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy-rk"), "Routing key"));
      });
    };

    if (commsViewMode === "by-coverage") {
      byCovContainer.classList.remove("hidden");
      byProfileContainer.classList.add("hidden");

      const visibleCovs = selectedCommCovFilter === "all"
        ? byCoverage
        : byCoverage.filter(c => c.key === selectedCommCovFilter);

      const cardsHtml = visibleCovs.map(cov => {
        const renderedVariants = cov.variants.map(v => {
          const filtered = v.items.filter(item => filterCommItem(item, q, typeFilter));
          if ((q || typeFilter !== "all") && filtered.length === 0) return "";
          const erpTooltip = v.erps.map(id => erpLabel(id, 42)).join(", ");
          return `
            <div class="comm-variant-block">
              ${cov.hasErpVariation ? `
                <div class="comm-variant-head">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <strong title="${esc(erpTooltip)}">${esc(v.erpGroupLabel)}</strong>
                    <span class="badge badge-muted mono">${filtered.length} evento(s)</span>
                    ${v.withTitleCount > 0 ? `<span class="badge badge-info mono">${v.withTitleCount} com assunto</span>` : ""}
                    ${v.withContactsCount > 0 ? `<span class="badge badge-ok mono">${v.withContactsCount} com destinatários</span>` : `<span class="badge badge-muted">Sem destinatários</span>`}
                    ${v.duplicateEntriesCount > 0 ? `<span class="badge badge-warn mono">+${v.duplicateEntriesCount} duplicada(s)</span>` : ""}
                  </div>
                </div>
              ` : ""}
              ${renderCommItemsTable(filtered)}
            </div>
          `;
        }).filter(Boolean).join("");

        if (!renderedVariants) return "";

        const totalDups = cov.variants.reduce((acc, v) => acc + v.duplicateEntriesCount, 0);
        const erpListTitle = cov.erps.map(id => erpLabel(id, 42)).join(", ");
        return `
          <div class="doc-cov-card">
            <div class="doc-cov-header">
              <div class="doc-cov-title-row">
                <span class="doc-cov-title">${esc(cov.displayName)}</span>
                <span class="badge badge-primary">${esc(cov.causeType)}</span>
                ${cov.hasErpVariation ? `<span class="badge badge-warn">${cov.variants.length} variações entre produtos</span>` : ""}
              </div>
              <div class="doc-cov-meta">
                <span class="badge badge-muted mono" title="${esc(erpListTitle)}">${cov.erps.length} ${cov.erps.length === 1 ? "produto" : "produtos"}</span>
                ${!cov.hasErpVariation && cov.variants[0] ? `<span class="badge badge-ok mono">${cov.variants[0].items.length} evento(s)</span>` : ""}
                ${totalDups > 0 ? `<span class="badge badge-warn mono">${totalDups} duplicidade(s)</span>` : ""}
              </div>
            </div>
            ${renderedVariants}
          </div>
        `;
      }).filter(Boolean).join("");

      byCovContainer.innerHTML = cardsHtml || `
        <div class="audit-item level-info">
          <div class="audit-item-title">Nenhuma routing key encontrada</div>
          <p class="audit-item-detail">Ajuste os filtros acima (cobertura, busca ou tipo de evento) para visualizar as configurações de comunicação.</p>
        </div>
      `;
      bindCopyButtons(byCovContainer);
      return;
    }

    // MODO SECUNDÁRIO: POR CONFIGURAÇÃO (AGRUPAMENTO CONSOLIDADO)
    byCovContainer.classList.add("hidden");
    byProfileContainer.classList.remove("hidden");

    const profileCardsHtml = byProfile.map(pl => {
      if (selectedCommCovFilter !== "all" && !pl.coverages.some(c => c.key === selectedCommCovFilter)) {
        return "";
      }
      const filtered = pl.items.filter(item => filterCommItem(item, q, typeFilter));
      if ((q || typeFilter !== "all") && filtered.length === 0) return "";

      const erpTooltip = pl.erps.map(id => erpLabel(id, 42)).join(", ");
      return `
        <div class="doc-cov-card">
          <div class="doc-cov-header">
            <div class="doc-cov-title-row">
              <span class="doc-cov-title">Configuração #${pl.index} · ${esc(pl.erpGroupLabel)}</span>
              ${pl.withContactsCount > 0 ? `<span class="badge badge-ok">${pl.withContactsCount} evento(s) com destinatários</span>` : `<span class="badge badge-muted">Sem destinatários fixos</span>`}
            </div>
            <div class="doc-cov-meta">
              <span class="badge badge-primary mono">${pl.coverages.length} cobertura(s)</span>
              <span class="badge badge-muted mono" title="${esc(erpTooltip)}">${pl.erps.length} ${pl.erps.length === 1 ? "produto" : "produtos"}</span>
              ${pl.duplicateEntriesCount > 0 ? `<span class="badge badge-warn mono">${pl.duplicateEntriesCount} duplicidade(s)</span>` : ""}
            </div>
          </div>
          <div class="comm-cov-chips">
            ${pl.coverages.map(c => `<span class="badge badge-muted">${esc(c.displayName)} · ${esc(c.causeType)}</span>`).join("")}
          </div>
          ${renderCommItemsTable(filtered)}
        </div>
      `;
    }).filter(Boolean).join("");

    byProfileContainer.innerHTML = profileCardsHtml || `
      <div class="audit-item level-info">
        <div class="audit-item-title">Nenhuma configuração encontrada</div>
        <p class="audit-item-detail">Ajuste os filtros acima para visualizar as configurações consolidadas de comunicação.</p>
      </div>
    `;
    bindCopyButtons(byProfileContainer);
  }

  // =========================================================================
  // 10. TAB 5: CATÁLOGO ERP & IMPORTAÇÃO
  // =========================================================================
  function renderErpCatalogPanel() {
    const prod = getCurrentProduct();
    const activeErps = new Set((prod.erpProductIds || []).map(String));
    const q = (document.getElementById("erp-search").value || "").trim().toLowerCase();
    const totalCount = Object.keys(erpNameMap).length;

    document.getElementById("erp-catalog-sub").textContent = `${totalCount} produto(s) no catálogo`;
    document.getElementById("btn-erp-only-active").classList.toggle("btn-primary", erpOnlyCurrentProduct);

    const keys = Object.keys(erpNameMap)
      .concat([...activeErps].filter(id => !(id in erpNameMap)))
      .sort((a, b) => {
        const aIn = activeErps.has(a) ? 0 : 1;
        const bIn = activeErps.has(b) ? 0 : 1;
        if (aIn !== bIn) return aIn - bIn;
        return Number(a) - Number(b);
      });

    const filtered = keys.filter(k => {
      if (erpOnlyCurrentProduct && !activeErps.has(k)) return false;
      if (q) return `${k} ${erpNameMap[k] || ""}`.toLowerCase().includes(q);
      return true;
    });

    const visible = filtered.slice(0, 80);
    const box = document.getElementById("erp-names-form");
    box.innerHTML = visible.map(id => {
      const inUse = activeErps.has(id);
      return `
        <div class="erp-row ${inUse ? "in-use" : ""}">
          <span class="mono" style="font-size:12px;font-weight:700;color:${inUse ? "var(--primary)" : "var(--text-muted)"}">#${esc(id)}</span>
          <input data-erp-inline="${esc(id)}" type="text" class="text-input" style="height:28px;font-size:12px"
                 value="${esc(erpNameMap[id] || "")}" placeholder="Nome do produto..." />
        </div>
      `;
    }).join("") + (filtered.length > visible.length
      ? `<div style="text-align:center;font-size:11.5px;color:var(--text-muted);padding:6px">Mostrando ${visible.length} de ${filtered.length}. Use a busca para filtrar.</div>`
      : "") || `<div style="text-align:center;font-size:12px;color:var(--text-muted);padding:16px">Nenhum produto encontrado.</div>`;

    box.querySelectorAll("[data-erp-inline]").forEach(inp => {
      inp.addEventListener("change", () => {
        const id = inp.getAttribute("data-erp-inline");
        const val = inp.value.trim();
        if (val) erpNameMap[id] = val;
        else delete erpNameMap[id];
        renderHeaderAndPortfolio();
        renderPortfolioTab();
        renderDashboard();
        renderDocsTab();
        renderBenefDocsTab();
        renderRulesTab();
        showToast(`Produto #${id} atualizado!`);
      });
    });
  }

  function renderRemovedBeneficiaryDocs(removedSummary) {
    const badge = document.getElementById("removed-beneficiary-docs-badge");
    const box = document.getElementById("removed-beneficiary-docs-box");

    if (!removedSummary.hasAny) {
      badge.textContent = "0 documento(s)";
      badge.className = "badge badge-muted mono";
      box.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted)">Nenhum documento dispensado para o beneficiário configurado neste produto.</div>`;
      return;
    }

    badge.textContent = `${removedSummary.uniqueDocIds.length} código(s) em ${removedSummary.totalCoveragesAffected} cobertura(s)`;
    badge.className = "badge badge-warn mono";

    const chipsSummary = `
      <div class="fact-box" style="display:flex;flex-direction:column;gap:8px">
        <div style="font-size:12px;font-weight:700;color:var(--text-primary)">Códigos ERP dispensados consolidados (${removedSummary.uniqueDocIds.length}):</div>
        <div class="removed-docs-chips">
          ${removedSummary.uniqueDocs.map(d => `
            <span class="removed-doc-chip">
              <strong class="mono">#${d.id}</strong>
              ${d.name ? `<span>${esc(trunc(d.name, 48))}</span>` : `<span style="color:var(--text-muted)">Doc ERP #${d.id}</span>`}
            </span>
          `).join("")}
        </div>
      </div>
    `;

    const tableHtml = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Cobertura × Tipo de Causa</th>
              <th style="width:240px">Produtos</th>
              <th style="width:76px;text-align:center">Qtd.</th>
              <th>Documentos Dispensados (Códigos ERP)</th>
            </tr>
          </thead>
          <tbody>
            ${removedSummary.byCoverage.map(row => `
              <tr>
                <td>
                  <strong>${esc(row.displayName)}</strong>
                  <div style="font-size:11.5px;color:var(--text-muted)">${esc(row.causeType)}</div>
                </td>
                <td>
                  <div class="removed-prods-chips">
                    ${row.erps.map(id => {
                      const name = erpName(id) || "Sem nome no catálogo";
                      return `<span class="badge badge-muted" title="${esc(id)} · ${esc(name)}"><strong class="mono">${esc(id)}</strong> <span>${esc(trunc(name, 26))}</span></span>`;
                    }).join("")}
                  </div>
                </td>
                <td class="mono" style="text-align:center;font-weight:700">${row.docIds.length}</td>
                <td>
                  <div class="removed-docs-chips">
                    ${row.docs.map(d => `<span class="removed-doc-chip" title="${esc(d.name || `Documento ERP #${d.id}`)}"><strong class="mono">#${d.id}</strong>${d.name ? ` <span>${esc(trunc(d.name, 30))}</span>` : ""}</span>`).join("")}
                  </div>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    box.innerHTML = chipsSummary + tableHtml;
  }

  function renderPersonCatalogPanel() {
    const codeSet = new Set(Object.keys(personNameMap));
    const currentCodes = new Set();
    const curProd = getCurrentProduct();
    (curProd?.stipulator || []).forEach(s => {
      if (s.beneficiary?.personCode !== undefined && s.beneficiary?.personCode !== null) {
        currentCodes.add(String(s.beneficiary.personCode));
      }
    });
    products.forEach(p => {
      (p.stipulator || []).forEach(s => {
        if (s.beneficiary?.personCode !== undefined && s.beneficiary?.personCode !== null) {
          codeSet.add(String(s.beneficiary.personCode));
        }
      });
    });

    const codes = Array.from(codeSet).sort((a, b) => {
      const aCur = currentCodes.has(a) ? 0 : 1;
      const bCur = currentCodes.has(b) ? 0 : 1;
      if (aCur !== bCur) return aCur - bCur;
      return Number(a) - Number(b);
    });

    const mappedCount = codes.filter(c => Boolean(personNameMap[c])).length;
    const badge = document.getElementById("person-catalog-badge");
    badge.textContent = `${mappedCount}/${codes.length} mapeado(s)`;
    badge.className = `badge mono ${mappedCount === codes.length && codes.length > 0 ? "badge-ok" : "badge-muted"}`;

    const box = document.getElementById("person-catalog-list");
    box.innerHTML = codes.map(code => {
      const inCur = currentCodes.has(code);
      return `
        <div class="erp-row ${inCur ? "in-use" : ""}">
          <span class="mono" style="font-size:12px;font-weight:700;color:${inCur ? "var(--primary)" : "var(--text-muted)"}">#${esc(code)}</span>
          <input data-person-inline="${esc(code)}" type="text" class="text-input" style="height:28px;font-size:12px"
                 value="${esc(personNameMap[code] || "")}" placeholder="Digite o nome da pessoa/estipulante..." />
        </div>
      `;
    }).join("") || `<div style="text-align:center;font-size:12px;color:var(--text-muted);padding:14px">Nenhum código de pessoa encontrado no portfólio.</div>`;

    box.querySelectorAll("[data-person-inline]").forEach(inp => {
      inp.addEventListener("change", () => {
        const code = inp.getAttribute("data-person-inline");
        const val = inp.value.trim();
        if (val) personNameMap[code] = val;
        else delete personNameMap[code];
        savePersonNameMap();
        renderDashboard();
        renderRulesTab();
        renderPersonCatalogPanel();
        showToast(val ? `Nome salvo para código #${code}!` : `Mapeamento removido para #${code}.`);
      });
    });
  }

  function showImportMsg(text, isErr) {
    const box = document.getElementById("import-msg");
    box.textContent = text;
    box.className = `audit-item ${isErr ? "level-err" : "level-ok"}`;
    box.classList.remove("hidden");
  }

  function integrateProducts(parsedList) {
    if (importMode === "replace") {
      products = parsedList;
      selectedSusepIdx = 0;
    } else {
      let added = 0;
      let updated = 0;
      for (const np of parsedList) {
        const idx = products.findIndex(p =>
          (np._id && p._id === np._id) ||
          (np.susepProductNumber && p.susepProductNumber === np.susepProductNumber && np.susepProductName === p.susepProductName)
        );
        if (idx >= 0) {
          products[idx] = np;
          updated++;
          selectedSusepIdx = idx;
        } else {
          products.push(np);
          added++;
          selectedSusepIdx = products.length - 1;
        }
      }
      showToast(`Portfólio atualizado: +${added} novo(s), ${updated} atualizado(s).`);
    }
    selectedErpId = "all";
    selectedCovKey = "";
    selectedDocCovFilter = "all";
    selectedBenefDocCovFilter = "all";
    selectedBenefDocRelFilter = "all";
    selectedCommCovFilter = "all";
    selectedStepRef = { phase: "preRegulation", code: "" };
    renderAll();
  }

  async function handleProductFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const collected = [];
    const errors = [];

    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = Parser.parseProductsJson(text, file.name);
        collected.push(...parsed);
      } catch (err) {
        errors.push(`${file.name}: ${err.message}`);
      }
    }

    if (collected.length > 0) {
      integrateProducts(collected);
      const errSuffix = errors.length ? ` (${errors.length} arquivo(s) com erro)` : "";
      showImportMsg(`Sucesso! ${collected.length} produto(s) SUSEP carregado(s) de ${files.length} arquivo(s)${errSuffix}.`, false);
      switchTab(products.length > 1 ? "portfolio" : "dashboard");
    } else {
      showImportMsg(`Falha ao importar: ${errors.join(" | ")}`, true);
    }
  }

  // =========================================================================
  // 11. MASTER RENDER & EVENTS
  // =========================================================================
  function renderAll() {
    renderHeaderAndPortfolio();
    renderPortfolioTab();
    renderDashboard();
    renderFlowTab();
    renderDocsTab();
    renderBenefDocsTab();
    renderRulesTab();
    renderCommsTab();
    renderErpCatalogPanel();
    renderPersonCatalogPanel();
  }

  function bindEvents() {
    document.querySelectorAll("[data-tab]").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    document.getElementById("btn-quick-import").addEventListener("click", () => switchTab("import"));

    document.getElementById("btn-theme-toggle").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "light";
      applyTheme(current === "dark" ? "light" : "dark");
    });

    document.getElementById("susep-select").addEventListener("change", e => {
      selectProductAndOpen(Number(e.target.value), "dashboard");
    });

    document.getElementById("erp-select").addEventListener("change", e => {
      selectedErpId = e.target.value;
      selectedDocCovFilter = "all";
      selectedBenefDocCovFilter = "all";
      selectedBenefDocRelFilter = "all";
      selectedCommCovFilter = "all";
      renderAll();
    });

    document.getElementById("flow-cov-select").addEventListener("change", e => {
      selectedCovKey = e.target.value;
      selectedStepRef = { phase: "preRegulation", code: "" };
      renderFlowTab();
    });

    document.getElementById("portfolio-global-search").addEventListener("input", renderPortfolioGlobalSearch);
    document.getElementById("btn-clear-global-search").addEventListener("click", () => {
      document.getElementById("portfolio-global-search").value = "";
      renderPortfolioGlobalSearch();
    });

    document.getElementById("cov-view-by-coverage").addEventListener("click", () => {
      covViewMode = "by-coverage";
      renderDashboard();
    });
    document.getElementById("cov-view-by-erp").addEventListener("click", () => {
      covViewMode = "by-erp";
      renderDashboard();
    });

    document.getElementById("docs-mode-by-cov").addEventListener("click", () => {
      docsViewMode = "by-coverage";
      renderDocsTab();
    });
    document.getElementById("docs-mode-matrix").addEventListener("click", () => {
      docsViewMode = "matrix";
      renderDocsTab();
    });

    document.getElementById("doc-cov-filter").addEventListener("change", e => {
      selectedDocCovFilter = e.target.value;
      renderDocsTab();
    });
    document.getElementById("doc-search").addEventListener("input", renderDocsTab);
    document.getElementById("doc-filter").addEventListener("change", renderDocsTab);
    document.getElementById("doc-req-filter").addEventListener("change", renderDocsTab);

    document.getElementById("benef-docs-mode-by-cov").addEventListener("click", () => {
      benefDocsViewMode = "by-coverage";
      renderBenefDocsTab();
    });
    document.getElementById("benef-docs-mode-by-rel").addEventListener("click", () => {
      benefDocsViewMode = "by-relationship";
      renderBenefDocsTab();
    });
    document.getElementById("benef-doc-cov-filter").addEventListener("change", e => {
      selectedBenefDocCovFilter = e.target.value;
      renderBenefDocsTab();
    });
    document.getElementById("benef-doc-rel-filter").addEventListener("change", e => {
      selectedBenefDocRelFilter = e.target.value;
      renderBenefDocsTab();
    });
    document.getElementById("benef-doc-search").addEventListener("input", renderBenefDocsTab);

    document.getElementById("allowed-id-search").addEventListener("input", renderRulesTab);

    document.getElementById("comms-mode-by-cov").addEventListener("click", () => {
      commsViewMode = "by-coverage";
      renderCommsTab();
    });
    document.getElementById("comms-mode-by-profile").addEventListener("click", () => {
      commsViewMode = "by-profile";
      renderCommsTab();
    });
    document.getElementById("comms-cov-filter").addEventListener("change", e => {
      selectedCommCovFilter = e.target.value;
      renderCommsTab();
    });
    document.getElementById("comms-search").addEventListener("input", renderCommsTab);
    document.getElementById("comms-type-filter").addEventListener("change", renderCommsTab);

    // Import mode toggle
    const btnAppend = document.getElementById("mode-append");
    const btnReplace = document.getElementById("mode-replace");
    btnAppend.addEventListener("click", () => {
      importMode = "append";
      btnAppend.classList.add("active");
      btnReplace.classList.remove("active");
    });
    btnReplace.addEventListener("click", () => {
      importMode = "replace";
      btnReplace.classList.add("active");
      btnAppend.classList.remove("active");
    });

    // Dropzone & multi-file upload
    const dropzone = document.getElementById("dropzone");
    dropzone.addEventListener("dragover", e => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", e => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      handleProductFiles(e.dataTransfer.files);
    });
    document.getElementById("file-upload").addEventListener("change", e => {
      handleProductFiles(e.target.files);
      e.target.value = "";
    });

    document.getElementById("btn-parse-json").addEventListener("click", () => {
      const raw = document.getElementById("import-textarea").value.trim();
      if (!raw) return showImportMsg("Cole um JSON antes de processar.", true);
      try {
        const parsed = Parser.parseProductsJson(raw);
        integrateProducts(parsed);
        showImportMsg(`Sucesso! ${parsed.length} produto(s) SUSEP processado(s).`, false);
        switchTab(products.length > 1 ? "portfolio" : "dashboard");
      } catch (err) {
        showImportMsg("Erro ao ler JSON: " + err.message, true);
      }
    });

    document.getElementById("btn-load-sample").addEventListener("click", () => {
      products = (ns.INITIAL_PRODUCTS || []).map(Parser.normalizeProduct);
      selectedSusepIdx = 0;
      selectedErpId = "all";
      selectedCovKey = "";
      selectedDocCovFilter = "all";
      selectedBenefDocCovFilter = "all";
      selectedBenefDocRelFilter = "all";
      selectedCommCovFilter = "all";
      showImportMsg("Portfólio sincronizado restaurado.", false);
      renderAll();
    });

    document.getElementById("btn-export-json").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(products, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `motor-produtos-susep-${products.length}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Portfólio exportado em JSON!");
    });

    document.getElementById("erp-search").addEventListener("input", () => {
      if (document.getElementById("erp-search").value.trim()) {
        erpOnlyCurrentProduct = false;
      }
      renderErpCatalogPanel();
    });

    document.getElementById("btn-erp-only-active").addEventListener("click", () => {
      erpOnlyCurrentProduct = !erpOnlyCurrentProduct;
      renderErpCatalogPanel();
    });

    document.getElementById("btn-add-erp").addEventListener("click", () => {
      const code = document.getElementById("new-erp-code").value.trim();
      const name = document.getElementById("new-erp-name").value.trim();
      if (!code || !name) return showToast("Informe o código e o nome do produto.");
      erpNameMap[code] = name;
      document.getElementById("new-erp-code").value = "";
      document.getElementById("new-erp-name").value = "";
      renderAll();
      showToast(`Produto #${code} salvo no catálogo!`);
    });

    document.getElementById("btn-add-person").addEventListener("click", () => {
      const code = document.getElementById("new-person-code").value.trim();
      const name = document.getElementById("new-person-name").value.trim();
      if (!code || !name) return showToast("Informe o código e o nome da pessoa/estipulante.");
      personNameMap[code] = name;
      savePersonNameMap();
      document.getElementById("new-person-code").value = "";
      document.getElementById("new-person-name").value = "";
      renderDashboard();
      renderRulesTab();
      renderPersonCatalogPanel();
      showToast(`Nome "${name}" salvo para código #${code}!`);
    });

    document.getElementById("erp-file-upload").addEventListener("change", async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const { map, count } = Parser.parseErpCatalogJson(text);
        erpNameMap = { ...erpNameMap, ...map };
        renderAll();
        showToast(`${count} produto(s) importado(s) para o catálogo!`);
      } catch (err) {
        showToast("Erro ao importar catálogo de produtos: " + err.message);
      }
      e.target.value = "";
    });
  }

  // Bootstrap
  initTheme();
  bindEvents();
  renderAll();
  switchTab(products.length > 1 ? "portfolio" : "dashboard");
})(window.MotorApp = window.MotorApp || {});
