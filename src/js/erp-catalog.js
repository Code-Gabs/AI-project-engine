// Catálogo sintético de demonstração (versionado no GitHub — 100% fictício).
// Para carregar seus catálogos reais localmente, execute `node scripts/sync-dados.js`
// (que gera `src/js/local-data.js`, ignorado no .gitignore).
window.MotorApp = window.MotorApp || {};
window.MotorApp.DATA_SOURCE = "sample";
window.MotorApp.DEFAULT_ERP_CATALOG = {
  "101": "PRESTAMISTA CONSIGNADO EXEMPLO A",
  "102": "PRESTAMISTA CONSIGNADO EXEMPLO B",
  "201": "AUTO RCFV EXEMPLO",
  "301": "HABITACIONAL MIP EXEMPLO A",
  "302": "HABITACIONAL DFI EXEMPLO A",
  "303": "HABITACIONAL MIP EXEMPLO B",
  "304": "HABITACIONAL DFI EXEMPLO B",
  "401": "VIDA DIGITAL EXEMPLO"
};
window.MotorApp.DEFAULT_BENEFICIARY_DOC_CATALOG = {
  "1001": "CÓPIA DO COMPROVANTE DE RESIDÊNCIA ATUALIZADO EMITIDO NOS ÚLTIMOS 03 MESES EM NOME DO BENEFICIÁRIO",
  "1002": "CERTIDÃO DE CASAMENTO OU DECLARAÇÃO DE UNIÃO ESTÁVEL ATUALIZADA",
  "1003": "CÓPIA SIMPLES DA CERTIDÃO DE ÓBITO DOS PAIS",
  "1004": "CÓPIA SIMPLES DO RG OU CNH DO BENEFICIÁRIO",
  "1005": "CÓPIA SIMPLES DO CPF OU CNH DO BENEFICIÁRIO"
};
window.MotorApp.DEFAULT_RELATIONSHIP_CATALOG = {
  "SPOUSE": {
    "code": 2,
    "label": "Cônjuge"
  },
  "CHILD": {
    "code": 3,
    "label": "Filho(a)"
  },
  "SISTER_BROTHER": {
    "code": 4,
    "label": "Irmão(ã)"
  },
  "MOTHER": {
    "code": 5,
    "label": "Mãe"
  },
  "FATHER": {
    "code": 8,
    "label": "Pai"
  }
};
