# 001 - Iniciar com HTML Dinâmico Simples antes do Dashboard e Aplicação Web

- **Data:** 2026-12-04
- **Status:** Aprovada
- **Responsáveis:** Equipe project-motor

## Contexto

O projeto visa visualizar um grande volume de regras e cadastros de um motor de produtos no contexto de seguros (produtos, coberturas e suas regras). Antes de investir em infraestrutura, frameworks ou backend complexos, é importante validar rapidamente a forma de visualização, navegação e modelagem dos dados.

## Decisão

Iniciar o desenvolvimento com uma **Fase 1** baseada em um **HTML dinâmico simples** (HTML + CSS + JavaScript puro) com separação clara entre dados e interface, evoluindo posteriormente para:
- **Fase 2:** Dashboard de acompanhamento.
- **Fase 3:** Aplicação web mais complexa.

## Alternativas Consideradas

- **Começar direto com aplicação web completa (framework SPA + backend):** maior tempo de setup inicial e risco de modelar a interface antes de validar os fluxos de leitura das regras.
- **Começar com HTML dinâmico simples (escolhida):** entrega rápida, zero fricção para abrir/testar localmente e fácil refatoração se os dados estiverem bem estruturados.

## Consequências

- **Positivas:** validação rápida com usuários/negócio; foco imediato no domínio de seguros (produtos, coberturas e regras); baixo custo de mudança no início.
- **Negativas / Riscos:** será necessário manter boa organização no código JavaScript e no formato dos dados para facilitar a migração futura para dashboard e aplicação web completa.
