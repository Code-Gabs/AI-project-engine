// Portfólio sintético de demonstração (versionado no GitHub — 100% fictício).
// Para carregar seus produtos reais localmente, mantenha os arquivos em documentacao/referencias/
// e execute `node scripts/sync-dados.js`, que gera `src/js/local-data.js` (ignorado no .gitignore).
window.MotorApp = window.MotorApp || {};
window.MotorApp.GENERATED_AT = "2025-01-15T10:00:00.000Z";
window.MotorApp.INITIAL_PRODUCTS = (function buildSampleProducts() {
  const DEFAULT_PRE_REG_STEPS = [
    { order: 1, sla: 1, name: "STARTED", code: "STARTED", rules: [] },
    { order: 2, sla: 2, name: "VALIDATION", code: "VALIDATION", rules: [] },
    { order: 3, sla: 15, name: "WAIT_DOCUMENTATION", code: "WAIT_DOCUMENTATION", rules: [], hasLetter: true },
    { order: 4, sla: 3, name: "REVIEW", code: "REVIEW", rules: [] },
    { order: 5, sla: 1, name: "CONCLUSION", code: "CONCLUSION", rules: [] }
  ];

  const DEFAULT_REG_STEPS = [
    { order: 1, sla: 2, name: "PRE_REGULATION", code: "PRE_REGULATION", rules: [] },
    { order: 2, sla: 10, name: "REGULATION", code: "REGULATION", rules: [] },
    { order: 3, sla: 3, name: "DECISION", code: "DECISION", rules: [] },
    { order: 4, sla: 5, name: "BENEFICIARIES_INCLUSION", code: "BENEFICIARIES_INCLUSION", rules: [] },
    { order: 5, sla: 5, name: "PAYMENT", code: "PAYMENT", rules: [] },
    { order: 6, sla: 1, name: "CONCLUSION", code: "CONCLUSION", rules: [] }
  ];

  const DEFAULT_REFUSED_REASONS = [
    {
      refusedReasonCode: 10,
      followUpTypeCode: 101,
      claimInformationType: "WAITING_PERIOD",
      defaultFollow: "Sinistro cancelado por CARENCIA. Data de ocorrencia: {dataSinistro} || Data de Comunicação: {dataComunicacao}"
    },
    {
      refusedReasonCode: 20,
      followUpTypeCode: 102,
      claimInformationType: "DEDUCTIBLE",
      defaultFollow: "Sinistro cancelado por estar dentro da FRANQUIA da apolice. Data de ocorrencia: {dataSinistro} || Data de Comunicação: {dataComunicacao}"
    },
    {
      refusedReasonCode: 30,
      followUpTypeCode: 103,
      claimInformationType: "OUT_OF_TERM",
      defaultFollow: "Sinistro cancelado por estar FORA DA VIGENCIA da apolice. Data de ocorrencia: {dataSinistro} || Data de Comunicação: {dataComunicacao}"
    },
    {
      refusedReasonCode: 40,
      followUpTypeCode: 104,
      claimInformationType: "LIMITATION_PERIOD",
      defaultFollow: "Sinistro cancelado por passar do prazo legal PRESCRIÇÃO. Data de ocorrencia: {dataSinistro} || Data de Comunicação: {dataComunicacao}"
    }
  ];

  const DEFAULT_REITERATIONS = [
    { type: "Notification", event: "PENDING_DOCUMENT", days: 10, description: "Reiteração 1 - Pré-aviso" },
    { type: "Beneficiary", event: "PENDING_BENEFICIARY", days: 15, description: "Reiteração 1 - Beneficiário" },
    { type: "Regulation", event: "PENDING_DOCUMENT", days: 15, description: "Reiteração 1 - Regulação" },
    { type: "Regulation", event: "PENDING_DOCUMENT", days: 30, description: "Reiteração 2 - Regulação" }
  ];

  const BASE_COMMS = [
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.criado", title: null, contacts: [] },
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.status-atualizado", title: null, contacts: [] },
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.cancelado", title: null, contacts: [] },
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.pendente", title: null, contacts: [] },
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.reintegracao-pendente", title: null, contacts: [] },
    { routingKey: "exemplo.sinistros.comunicacao.documento.recebido", title: null, contacts: [] }
  ];

  const BENEF_DOCS_FULL = [
    { relationshipCode: 2, relationship: "SPOUSE", requiredDocumentIds: [1001, 1002, 1004, 1005] },
    { relationshipCode: 3, relationship: "CHILD", requiredDocumentIds: [1001, 1004, 1005] },
    { relationshipCode: 4, relationship: "SISTER_BROTHER", requiredDocumentIds: [1001, 1003, 1004, 1005] },
    { relationshipCode: 5, relationship: "MOTHER", requiredDocumentIds: [1001, 1004, 1005] },
    { relationshipCode: 8, relationship: "FATHER", requiredDocumentIds: [1001, 1004, 1005] }
  ];

  function makeDoc(id, type, opts = {}) {
    return {
      erpDocumentId: id,
      type,
      isRequired: opts.isRequired !== undefined ? opts.isRequired : true,
      isActive: opts.isActive !== undefined ? opts.isActive : true,
      isInsuredDocument: opts.isInsuredDocument !== undefined ? opts.isInsuredDocument : true,
      isBeneficiaryDocument: Boolean(opts.isBeneficiaryDocument),
      isInternalDocument: Boolean(opts.isInternalDocument),
      isReportDocument: Boolean(opts.isReportDocument),
      requiresDataValidation: Boolean(opts.requiresDataValidation),
      metadata: [],
      relatedErpDocumentIds: [],
      autoRequiredDocumentIds: []
    };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // -------------------------------------------------------------------------
  // 1. PRESTAMISTA EXEMPLO ALPHA (2 produtos com divergência de carência)
  // -------------------------------------------------------------------------
  const prestamistaDocsMorte = [
    makeDoc(2001, "CERTIDÃO DE ÓBITO DO SEGURADO"),
    makeDoc(2002, "DOCUMENTO DE IDENTIFICAÇÃO DO SEGURADO (RG/CPF/CNH)"),
    makeDoc(2003, "CONTRATO DE EMPRÉSTIMO E EXTRATO DE SALDO DEVEDOR", { isInsuredDocument: false, isBeneficiaryDocument: true })
  ];
  const prestamistaDocsInv = [
    makeDoc(2002, "DOCUMENTO DE IDENTIFICAÇÃO DO SEGURADO (RG/CPF/CNH)"),
    makeDoc(2004, "RELATÓRIO MÉDICO COM CID E INVALIDEZ PERMANENTE"),
    makeDoc(2005, "BOLETIM DE OCORRÊNCIA POLICIAL (QUANDO ACIDENTAL)", { isRequired: false })
  ];

  const makePrestamistaCov = (erpId, covId, covName, causeId, causeType, docs, hasWaiting) => ({
    product: erpId,
    coverageId: covId,
    coverageGroupId: 0,
    coverageName: covName,
    causeTypeId: causeId,
    causeType,
    active: true,
    beneficiaryTypes: ["STIPULATOR"],
    totalRegulatoryTime: { type: "DAY", value: 30 },
    notificationPendingDeadLine: { type: "DAY", value: 30 },
    regulationPendingDeadLine: { type: "DAY", value: 30 },
    paymentPendingDeadLine: { type: "DAY", value: 30 },
    reportPendingDeadLine: null,
    isTechnicalOpinion: false,
    technicalOpinionType: null,
    eligibleForFuncap: false,
    funcapPaymentDeadLine: null,
    isMonthlyEndorsement: false,
    policyConditions: {
      deductible: { hasDeductible: false, value: 0, type: "DAY" },
      waitingPeriod: hasWaiting
        ? { hasWaitingPeriod: true, value: 2, type: "YEAR", businessDay: "CALENDAR_DAY", description: "2 anos para fins de suicídio ou sua tentativa" }
        : { hasWaitingPeriod: false, value: 0, type: "DAY", businessDay: "CALENDAR_DAY", description: "" },
      limitationPeriod: { hasLimitationPeriod: true, value: 1, type: "YEAR", description: "Prazo prescricional legal" }
    },
    documentation: clone(docs),
    regulationBeneficiaryDocuments: [],
    removeInsuredDocumentsErpIds: [],
    removeBeneficiaryDocumentsErpIds: [],
    steps: { preRegulation: clone(DEFAULT_PRE_REG_STEPS), regulation: clone(DEFAULT_REG_STEPS) },
    reiterations: clone(DEFAULT_REITERATIONS),
    refusedReasons: clone(DEFAULT_REFUSED_REASONS),
    communications: clone(BASE_COMMS)
  });

  const prodPrestamista = {
    _id: "000000000000000000000001",
    _sourceFile: "exemplo-prestamista-alpha.json",
    susepProductNumber: "15414.000001/2025-01",
    susepProductName: "PRESTAMISTA EXEMPLO ALPHA",
    active: true,
    branch: "PRESTAMISTA COLETIVO",
    branchId: 39,
    erpProductIds: [101, 102],
    isExceededErpIds: [],
    allowedStatusesIds: [1, 2, 3, 4, 5, 6],
    allowedFollowTypesIds: [101, 102, 103, 104],
    allowedMovementsIds: [10, 20, 30],
    allowedCauseClassificationTypesIds: [1, 2],
    stipulator: [
      {
        erpProductIds: [101, 102],
        beneficiary: {
          personCode: 900001,
          percentage: 100,
          relationshipCode: 1,
          relationshipType: "STIPULATOR",
          justification: "CADASTRO AUTOMATICO DE BENEFICIARIO POR SER DO TIPO ESTIPULANTE"
        }
      }
    ],
    createdAt: "2025-01-15T10:00:00.000Z",
    createdUserName: "Analista Exemplo",
    updatedAt: "2025-01-15T10:00:00.000Z",
    updatedUserName: "Analista Exemplo",
    coverages: [
      makePrestamistaCov(101, 10, "MORTE", 1, "CAUSA NATURAL", prestamistaDocsMorte, false),
      makePrestamistaCov(101, 10, "MORTE", 2, "CAUSA ACIDENTAL", prestamistaDocsMorte, false),
      makePrestamistaCov(101, 20, "INVALIDEZ PERMANENTE TOTAL POR ACIDENTE", 2, "CAUSA ACIDENTAL", prestamistaDocsInv, false),
      makePrestamistaCov(102, 10, "MORTE", 1, "CAUSA NATURAL", prestamistaDocsMorte, true),
      makePrestamistaCov(102, 10, "MORTE", 2, "CAUSA ACIDENTAL", prestamistaDocsMorte, false),
      makePrestamistaCov(102, 20, "INVALIDEZ PERMANENTE TOTAL POR ACIDENTE", 2, "CAUSA ACIDENTAL", prestamistaDocsInv, false)
    ]
  };

  // -------------------------------------------------------------------------
  // 2. AUTO RCFV EXEMPLO BETA (Vistoria RCF, Terceiro, docs dispensados + benef)
  // -------------------------------------------------------------------------
  const autoDocs = [
    makeDoc(2101, "BOLETIM DE OCORRÊNCIA DE TRÂNSITO"),
    makeDoc(2102, "CNH DO CONDUTOR DO VEÍCULO SEGURADO"),
    makeDoc(2103, "CRLV DO VEÍCULO TERCEIRO", { isInsuredDocument: false, isBeneficiaryDocument: true }),
    makeDoc(2104, "LAUDO DE VISTORIA DE DANOS MATERIAIS", { isInsuredDocument: false, isReportDocument: true, isInternalDocument: true })
  ];

  const makeAutoCov = (covId, covName, causeId, causeType) => ({
    product: 201,
    coverageId: covId,
    coverageGroupId: 0,
    coverageName: covName,
    causeTypeId: causeId,
    causeType,
    active: true,
    beneficiaryTypes: ["THIRD"],
    totalRegulatoryTime: { type: "DAY", value: 30 },
    notificationPendingDeadLine: { type: "DAY", value: 30 },
    regulationPendingDeadLine: { type: "DAY", value: 30 },
    paymentPendingDeadLine: { type: "DAY", value: 30 },
    reportPendingDeadLine: { type: "DAY", value: 15 },
    isTechnicalOpinion: true,
    technicalOpinionType: "InspectionRcf",
    eligibleForFuncap: false,
    funcapPaymentDeadLine: null,
    isMonthlyEndorsement: false,
    policyConditions: {
      deductible: { hasDeductible: false, value: 0, type: "DAY" },
      waitingPeriod: { hasWaitingPeriod: false, value: 0, type: "DAY", businessDay: "CALENDAR_DAY", description: "" },
      limitationPeriod: { hasLimitationPeriod: true, value: 3, type: "YEAR", description: "Prescrição RCFV" }
    },
    documentation: clone(autoDocs),
    regulationBeneficiaryDocuments: clone(BENEF_DOCS_FULL),
    removeInsuredDocumentsErpIds: [],
    removeBeneficiaryDocumentsErpIds: [1001, 1002, 1003, 1004, 1005],
    steps: { preRegulation: clone(DEFAULT_PRE_REG_STEPS), regulation: clone(DEFAULT_REG_STEPS) },
    reiterations: clone(DEFAULT_REITERATIONS),
    refusedReasons: clone(DEFAULT_REFUSED_REASONS),
    communications: clone(BASE_COMMS)
  });

  const prodAuto = {
    _id: "000000000000000000000002",
    _sourceFile: "exemplo-auto-rcfv-beta.json",
    susepProductNumber: "15414.000002/2025-02",
    susepProductName: "AUTO RCFV EXEMPLO BETA",
    active: true,
    branch: "RCFV",
    branchId: 62,
    erpProductIds: [201],
    isExceededErpIds: [],
    allowedStatusesIds: [1, 2, 3, 4, 5, 6],
    allowedFollowTypesIds: [101, 102, 103, 104],
    allowedMovementsIds: [10, 20],
    allowedCauseClassificationTypesIds: [1, 2, 3],
    stipulator: [
      {
        erpProductIds: [201],
        beneficiary: {
          personCode: 900001,
          percentage: 100,
          relationshipCode: 1,
          relationshipType: "STIPULATOR",
          justification: "CADASTRO AUTOMATICO DE BENEFICIARIO POR SER DO TIPO ESTIPULANTE"
        }
      }
    ],
    createdAt: "2025-01-15T10:00:00.000Z",
    createdUserName: "Analista Exemplo",
    updatedAt: "2025-01-15T10:00:00.000Z",
    updatedUserName: "Analista Exemplo",
    coverages: [
      makeAutoCov(101, "DANOS MATERIAIS A TERCEIROS", 1, "CAUSA EXTERNA"),
      makeAutoCov(102, "DANOS CORPORAIS A TERCEIROS", 1, "CAUSA EXTERNA"),
      makeAutoCov(103, "DANOS MORAIS A TERCEIROS", 1, "CAUSA EXTERNA")
    ]
  };

  // -------------------------------------------------------------------------
  // 3. HABITACIONAL MIP/DFI EXEMPLO GAMMA (grupos 0/5/10, FUNCAP, endosso, comms)
  // -------------------------------------------------------------------------
  const habDocsMipInv = [
    makeDoc(2201, "RELATÓRIO MÉDICO DETALHADO DE INVALIDEZ PERMANENTE"),
    makeDoc(2202, "CARTA DE CONCESSÃO DE APOSENTADORIA POR INVALIDEZ (INSS)"),
    makeDoc(2203, "CONTRATO DE FINANCIAMENTO IMOBILIÁRIO", { isInsuredDocument: false, isBeneficiaryDocument: true })
  ];
  const habDocsMipMorte = [
    makeDoc(2204, "CERTIDÃO DE ÓBITO DO MUTUÁRIO"),
    makeDoc(2205, "DOCUMENTO DE IDENTIFICAÇÃO DO MUTUÁRIO"),
    makeDoc(2203, "CONTRATO DE FINANCIAMENTO IMOBILIÁRIO", { isInsuredDocument: false, isBeneficiaryDocument: true })
  ];
  const habDocsDfi = [
    makeDoc(2206, "LAUDO DE VISTORIA DE ENGENHARIA (DFI)", { isInsuredDocument: false, isReportDocument: true, isInternalDocument: true }),
    makeDoc(2207, "ORÇAMENTO DE REPARO DO IMÓVEL SINISTRADO"),
    makeDoc(2203, "CONTRATO DE FINANCIAMENTO IMOBILIÁRIO", { isInsuredDocument: false, isBeneficiaryDocument: true })
  ];

  const HAB_CONTACTS = [
    { name: "Ana Exemplo", identification: "ana.exemplo@exemplo.com.br", documentNumber: "" },
    { name: "Carlos Exemplo", identification: "carlos.exemplo@exemplo.com.br", documentNumber: "" },
    { name: "Equipe Sinistros Demo", identification: "sinistros.demo@exemplo.com.br", documentNumber: "" }
  ];

  const HAB_COMMS_WITH_CONTACTS = [
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.criado", title: "EXEMPLO HAB Contrato xxxxxxxxxxx AVISO RECEBIDO", tenant: "seguradora-exemplo", contacts: clone(HAB_CONTACTS) },
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.pendente", title: "EXEMPLO HAB Contrato xxxxxxxxxxx PENDENCIA DE DOCUMENTOS", tenant: "seguradora-exemplo", contacts: clone(HAB_CONTACTS) },
    // Entrada propositalmente duplicada para exercitar a detecção de duplicidades de routingKey na auditoria
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.pendente", title: "EXEMPLO HAB Contrato xxxxxxxxxxx PENDENCIA DE DOCUMENTOS", tenant: "seguradora-exemplo", contacts: clone(HAB_CONTACTS) },
    { routingKey: "exemplo.sinistros.comunicacao.sinistro.concluido", title: "EXEMPLO HAB Contrato xxxxxxxxxxx CONCLUSÃO DA ANÁLISE", tenant: "seguradora-exemplo", contacts: clone(HAB_CONTACTS) }
  ];

  const makeHabCov = (erpId, covId, groupId, covName, causeId, causeType, docs, opts = {}) => ({
    product: erpId,
    coverageId: covId,
    coverageGroupId: groupId,
    coverageName: covName,
    causeTypeId: causeId,
    causeType,
    active: true,
    beneficiaryTypes: ["STIPULATOR"],
    totalRegulatoryTime: { type: "DAY", value: 120 },
    notificationPendingDeadLine: { type: "DAY", value: 30 },
    regulationPendingDeadLine: { type: "DAY", value: 30 },
    paymentPendingDeadLine: { type: "DAY", value: 30 },
    reportPendingDeadLine: opts.isDfi ? { type: "DAY", value: 15 } : null,
    isTechnicalOpinion: Boolean(opts.isDfi),
    technicalOpinionType: opts.isDfi ? "InspectionDfi" : null,
    eligibleForFuncap: Boolean(opts.funcap),
    funcapPaymentDeadLine: opts.funcap ? { type: "DAY", value: 90 } : null,
    isMonthlyEndorsement: true,
    policyConditions: {
      deductible: { hasDeductible: false, value: 0, type: "DAY" },
      waitingPeriod: { hasWaitingPeriod: false, value: 0, type: "DAY", businessDay: "CALENDAR_DAY", description: "" },
      limitationPeriod: { hasLimitationPeriod: true, value: 1, type: "YEAR", description: "Prazo legal habitacional" }
    },
    documentation: clone(docs),
    regulationBeneficiaryDocuments: opts.benefDocs ? clone(opts.benefDocs) : [],
    removeInsuredDocumentsErpIds: [],
    removeBeneficiaryDocumentsErpIds: [],
    steps: { preRegulation: clone(DEFAULT_PRE_REG_STEPS), regulation: clone(DEFAULT_REG_STEPS) },
    reiterations: clone(DEFAULT_REITERATIONS),
    refusedReasons: clone(DEFAULT_REFUSED_REASONS),
    communications: clone(opts.withContacts ? HAB_COMMS_WITH_CONTACTS : BASE_COMMS)
  });

  const prodHabitacional = {
    _id: "000000000000000000000003",
    _sourceFile: "exemplo-habitacional-gamma.json",
    susepProductNumber: "15414.000003/2025-03",
    susepProductName: "HABITACIONAL MIP/DFI EXEMPLO GAMMA",
    active: true,
    branch: "Habitacional MIP e DFI",
    branchId: 48,
    erpProductIds: [301, 302, 303, 304],
    isExceededErpIds: [301, 303],
    allowedStatusesIds: [1, 2, 3, 4, 5, 6, 7],
    allowedFollowTypesIds: [101, 102, 103, 104],
    allowedMovementsIds: [10, 20, 30, 40],
    allowedCauseClassificationTypesIds: [1, 2],
    stipulator: [
      {
        erpProductIds: [301, 303],
        beneficiary: {
          personCode: 900002,
          percentage: 100,
          relationshipCode: 1,
          relationshipType: "STIPULATOR",
          justification: "CADASTRO AUTOMATICO DE BENEFICIARIO POR SER DO TIPO ESTIPULANTE"
        }
      },
      {
        erpProductIds: [302, 304],
        beneficiary: {
          personCode: 900003,
          percentage: 100,
          relationshipCode: 1,
          relationshipType: "STIPULATOR",
          justification: "CADASTRO AUTOMATICO DE BENEFICIARIO POR SER DO TIPO ESTIPULANTE"
        }
      }
    ],
    createdAt: "2025-01-15T10:00:00.000Z",
    createdUserName: "Analista Exemplo",
    updatedAt: "2025-01-15T10:00:00.000Z",
    updatedUserName: "Analista Exemplo",
    coverages: [
      // ERP 301 (MIP) — sem contatos de e-mail, com FUNCAP
      makeHabCov(301, 500, 0, "MIP", 1, "CAUSA NATURAL", habDocsMipInv, { funcap: true, withContacts: false }),
      makeHabCov(301, 500, 0, "MIP", 2, "CAUSA ACIDENTAL", habDocsMipInv, { funcap: true, withContacts: false }),
      makeHabCov(301, 500, 5, "MIP", 1, "CAUSA NATURAL", habDocsMipMorte, { funcap: true, withContacts: false }),
      makeHabCov(301, 500, 5, "MIP", 2, "CAUSA ACIDENTAL", habDocsMipMorte, { funcap: true, withContacts: false }),
      // ERP 302 (DFI) — sem contatos de e-mail, com Vistoria DFI
      makeHabCov(302, 510, 10, "DFI", 3, "CAUSA INTERNA", habDocsDfi, { isDfi: true, withContacts: false }),
      makeHabCov(302, 510, 10, "DFI", 4, "CAUSA EXTERNA", habDocsDfi, { isDfi: true, withContacts: false }),
      // ERP 303 (MIP) — com contatos fictícios + tenant seguradora-exemplo + FUNCAP
      makeHabCov(303, 500, 0, "MIP", 1, "CAUSA NATURAL", habDocsMipInv, { funcap: true, withContacts: true }),
      makeHabCov(303, 500, 0, "MIP", 2, "CAUSA ACIDENTAL", habDocsMipInv, { funcap: true, withContacts: true }),
      makeHabCov(303, 500, 5, "MIP", 1, "CAUSA NATURAL", habDocsMipMorte, { funcap: true, withContacts: true }),
      makeHabCov(303, 500, 5, "MIP", 2, "CAUSA ACIDENTAL", habDocsMipMorte, { funcap: true, withContacts: true }),
      // ERP 304 (DFI) — com contatos fictícios + Vistoria DFI
      makeHabCov(304, 510, 10, "DFI", 3, "CAUSA INTERNA", habDocsDfi, { isDfi: true, withContacts: true }),
      makeHabCov(304, 510, 10, "DFI", 4, "CAUSA EXTERNA", habDocsDfi, { isDfi: true, withContacts: true })
    ]
  };

  return [prodAuto, prodHabitacional, prodPrestamista];
})();
