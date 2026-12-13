# Configuração de Ambiente

Guia para abrir o visualizador localmente, sincronizar dados reais de forma segura (sem expô-los no Git) e validar a aplicação no **project-motor**.

## Pré-requisitos

- **Navegador moderno** (Chrome, Edge, Firefox) — suficiente para abrir e usar a aplicação diretamente via arquivo local (`file://`).
- **Node.js 18+** (opcional) — usado pelos scripts em `scripts/` e pelos testes em `testes/`.

## Como Abrir a Aplicação

Não é necessário instalar dependências nem rodar build:

1. Abra o arquivo `src/index.html` diretamente no navegador (duplo clique no Windows Explorer).
2. **Em um clone limpo (sem dados locais):** a aplicação carrega automaticamente o portfólio sintético de demonstração (`src/js/sample-data.js` e `src/js/erp-catalog.js`).
3. **Na máquina com dados locais sincronizados:** se `src/js/local-data.js` existir, ele é carregado automaticamente por cima dos dados de demonstração.
4. Você também pode arrastar arquivos `.txt` ou `.json` diretamente na aba **Importar & Catálogo** sem precisar rodar nenhum comando.

## Como Sincronizar Dados Locais com Segurança (Sem Versionar no Git)

Os arquivos reais em `documentacao/referencias/` e os `.txt` de `documentacao/requisitos/` estão bloqueados no `.gitignore` e permanecem **100% locais**.

Sempre que adicionar ou atualizar seus arquivos locais, execute na raiz do projeto:

```powershell
node scripts/sync-dados.js
```

O script irá:
1. Ler e validar todos os arquivos `.txt`/`.json` locais em `documentacao/referencias/` (suportando MongoDB Extended JSON) e os catálogos `.txt` em `documentacao/requisitos/`.
2. Gerar exclusivamente `src/js/local-data.js` (também listado no `.gitignore`), preservando intactos os arquivos versionados `src/js/sample-data.js` e `src/js/erp-catalog.js`.
3. Exibir no terminal o resumo do portfólio local.

## Segurança e Validação antes de Commits

Ative o hook `pre-commit` versionado (necessário apenas uma vez após clonar):

```powershell
git config core.hooksPath .githooks
```

Comandos de verificação rápida:

```powershell
# 1. Sintaxe JavaScript
node --check scripts/sync-dados.js; node --check scripts/verificar-seguranca.js; node --check src/js/parser.js; node --check src/js/audit.js; node --check src/js/app.js; node --check testes/validar-motor.js

# 2. Testes automatizados (fixtures sintéticos + invariantes locais opcionais)
node testes/validar-motor.js
node testes/validar-motor.js --local

# 3. Auditoria anti-vazamento de dados sensíveis
node scripts/verificar-seguranca.js
```
