#!/usr/bin/env node
"use strict";

/**
 * Auditoria automatizada anti-vazamento de dados sensíveis e proprietários.
 *
 * Verifica arquivos versionáveis (ou apenas staged com `--staged`) buscando:
 *  - Caminhos proibidos (dumps reais em documentacao/referencias/, catálogos reais, local-data.js, .env)
 *  - PII / e-mails corporativos e nomes de colaboradores reais
 *  - Nomes reais de seguradora, parceiros comerciais e tenants internos
 *  - Processos SUSEP reais e routing keys corporativas reais
 *  - Credenciais, chaves privadas, tokens, connection strings e CPFs/CNPJs
 *
 * Uso:
 *   node scripts/verificar-seguranca.js           # audita todos os arquivos rastreados/não-ignorados
 *   node scripts/verificar-seguranca.js --staged  # audita apenas arquivos em staging (hook pre-commit)
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const STAGED_ONLY = process.argv.includes("--staged");

// Arquivos proibidos de entrar no Git sob qualquer circunstância
const FORBIDDEN_PATH_PATTERNS = [
  { pattern: /^documentacao\/referencias\/(?!\.gitkeep$|README\.md$).+/i, reason: "Arquivo real em documentacao/referencias/ não pode ser versionado" },
  { pattern: /^documentacao\/requisitos\/.+\.(txt|json|csv|xlsx)$/i, reason: "Catálogo/arquivo de dados em documentacao/requisitos/ deve permanecer apenas local" },
  { pattern: /^src\/js\/local-data\.js$/i, reason: "Bundle local gerado com dados reais (src/js/local-data.js) não pode ser versionado" },
  { pattern: /(^|\/)\.env(\..+)?$/i, reason: "Arquivo de variáveis de ambiente (.env) não pode ser versionado" },
  { pattern: /\.(pem|key|p12|pfx|jks)$/i, reason: "Chave/certificado privado não pode ser versionado" }
];

// Arquivos excluídos da checagem de padrões textuais (este próprio script contém as regexes de detecção)
const SELF_ALLOWLIST = new Set([
  "scripts/verificar-seguranca.js"
]);

// Regras de conteúdo sensível
const CONTENT_RULES = [
  {
    id: "corp-email",
    severity: "CRÍTICO",
    description: "E-mail corporativo real (tooseguros)",
    regex: /[a-zA-Z0-9._%+-]+@tooseguros\.com\.br/gi
  },
  {
    id: "employee-pii",
    severity: "CRÍTICO",
    description: "Nome real de colaborador identificado em auditoria",
    regex: /\b(Johnnata\s+Alves|Gabriel\s+Fernandes|Jo[aã]o\s+Santana|Maria\s+Fegueiredo|Luis\s+Souza)\b/gi
  },
  {
    id: "real-tenant-insurer",
    severity: "CRÍTICO",
    description: "Identificador real de seguradora/tenant interno",
    regex: /\b(tooseguros|too[\s-]?seguros|too-seguros-caixa)\b/gi
  },
  {
    id: "real-partners",
    severity: "ALTO",
    description: "Nome real de parceiro/produto comercial corporativo",
    regex: /\b(banco\s+pan|panprotege|pan\s+consignado|vida\s+pan|pan\s+auto|sulam[eé]rica|bevi\s+protege|prod\s+6101|prod\s+6501|sinistro\s+sise)\b/gi
  },
  {
    id: "real-routing-key",
    severity: "ALTO",
    description: "RoutingKey interna real de mensageria",
    regex: /claim\.regulation\.claim-engine\./gi
  },
  {
    id: "real-susep-number",
    severity: "ALTO",
    description: "Processo SUSEP real (fora da faixa fictícia 15414.00000x/2025-xx)",
    regex: /\b15414\.(?!00000\d\/2025-0\d)\d{6}\/\d{4}-\d{2}\b/g
  },
  {
    id: "real-person-codes",
    severity: "MÉDIO",
    description: "Código personCode interno real",
    regex: /\b(308186|901066|901116|1499513|4000321|4645235|5160505)\b/g
  },
  {
    id: "secrets-and-keys",
    severity: "CRÍTICO",
    description: "Credencial, token, connection string ou chave privada",
    regex: /(-----BEGIN [A-Z ]*PRIVATE KEY-----|mongodb(?:\+srv)?:\/\/|postgres(?:ql)?:\/\/|mysql:\/\/|redis:\/\/|ghp_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|AKIA[0-9A-Z]{16}|eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.)/g
  },
  {
    id: "cpf-cnpj",
    severity: "CRÍTICO",
    description: "Possível CPF ou CNPJ formatado",
    regex: /\b(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/g
  },
  {
    id: "local-machine-path",
    severity: "MÉDIO",
    description: "Caminho local de máquina pessoal",
    regex: /C:\\Users\\[^\s"'`]+/gi
  }
];

function runGit(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function listCandidateFiles() {
  const hasGit = fs.existsSync(path.join(ROOT, ".git"));
  if (hasGit) {
    if (STAGED_ONLY) {
      const out = runGit(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]);
      return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    }
    const out = runGit(["ls-files", "--cached", "--others", "--exclude-standard"]);
    return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  }

  // Fallback sem .git inicializado: percorre o diretório ignorando pastas/arquivos locais conhecidos
  const found = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(ROOT, abs).replace(/\\/g, "/");
      if (entry.isDirectory()) {
        walk(abs);
      } else {
        // Simula o .gitignore básico no modo pré-git-init
        if (/^documentacao\/referencias\/(?!\.gitkeep$|README\.md$).+/i.test(rel)) continue;
        if (/^documentacao\/requisitos\/.+\.(txt|json|csv|xlsx)$/i.test(rel)) continue;
        if (/^src\/js\/local-data\.js$/i.test(rel)) continue;
        found.push(rel);
      }
    }
  }
  walk(ROOT);
  return found.sort();
}

function isBinary(buffer) {
  const len = Math.min(buffer.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

function main() {
  const files = listCandidateFiles();
  const findings = [];

  for (const relPath of files) {
    const norm = relPath.replace(/\\/g, "/");

    for (const fp of FORBIDDEN_PATH_PATTERNS) {
      if (fp.pattern.test(norm)) {
        findings.push({
          file: norm,
          line: 0,
          severity: "CRÍTICO",
          rule: "forbidden-path",
          message: fp.reason,
          sample: norm
        });
      }
    }

    if (SELF_ALLOWLIST.has(norm)) continue;

    const abs = path.join(ROOT, norm);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;

    const buf = fs.readFileSync(abs);
    if (isBinary(buf)) continue;

    const text = buf.toString("utf8");
    const lines = text.split(/\r?\n/);

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      for (const rule of CONTENT_RULES) {
        rule.regex.lastIndex = 0;
        const m = rule.regex.exec(line);
        if (m) {
          findings.push({
            file: norm,
            line: idx + 1,
            severity: rule.severity,
            rule: rule.id,
            message: rule.description,
            sample: m[0]
          });
        }
      }
    }
  }

  console.log(`=== Verificação de Segurança · project-motor (${STAGED_ONLY ? "staged" : "workspace"}) ===`);
  console.log(`Arquivos auditados: ${files.length}`);

  if (findings.length === 0) {
    console.log("[OK] Nenhum dado sensível, PII, credencial ou arquivo proibido encontrado.");
    process.exit(0);
  }

  console.error(`\n[BLOQUEADO] ${findings.length} ocorrência(s) sensível(is) encontrada(s):\n`);
  for (const f of findings.slice(0, 50)) {
    const loc = f.line > 0 ? `${f.file}:${f.line}` : f.file;
    console.error(`  [${f.severity}] ${loc} — ${f.message} (match: ${JSON.stringify(f.sample)})`);
  }
  if (findings.length > 50) {
    console.error(`  ... e mais ${findings.length - 50} ocorrência(s).`);
  }
  console.error("\nCorrija ou mova os dados sensíveis para arquivos locais ignorados antes de commitar.");
  process.exit(1);
}

main();
