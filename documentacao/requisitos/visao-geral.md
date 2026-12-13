# Visão Geral do Produto — Visualizador de Regras (Seguros)

## Problema

Em um **motor de produtos de seguros**, existe um grande volume de regras e cadastros distribuídos entre diferentes produtos e suas respectivas coberturas. Consultar, entender relações entre regras e acompanhar o que está configurado para cada produto/cobertura costuma ser difícil sem uma interface dedicada de visualização.

## Objetivo

Construir uma ferramenta progressiva para **visualizar, pesquisar e acompanhar** as regras e cadastros do motor de produtos de seguros, começando de forma simples e evoluindo de maneira estruturada.

## Conceitos do Domínio (Inicial)

> _Nota: estes conceitos serão refinados conforme os exemplos reais do motor forem documentados._

- **Produto de Seguro:** produto comercial/técnico (ex.: Auto, Residencial, Vida, Empresarial).
- **Cobertura:** garantia vinculada a um produto (básica ou adicional), com seus próprios parâmetros e regras.
- **Regra:** condição, cálculo, validação, elegibilidade, franquia, limite, vigência ou restrição aplicada a um produto ou cobertura.
- **Cadastro / Tabela de Apoio:** parâmetros reutilizáveis referenciados pelas regras (ex.: faixas, perfis, tabelas de taxa, fatores, códigos).

## Fases Planejadas

### Fase 1 — HTML Dinâmico Simples (MVP)
- Visualização clara de produtos, coberturas e regras cadastradas.
- Navegação e filtros rápidos (ex.: por produto, cobertura, tipo de regra, status ou busca textual).
- Leitura de dados estruturados (ex.: arquivo JSON/CSV local ou importação direta no navegador) sem dependência de infraestrutura pesada.

### Fase 2 — Dashboard de Acompanhamento
- Resumo visual e métricas (quantidade de regras por produto/cobertura, regras ativas/inativas, alertas ou pendências).
- Comparação entre produtos/coberturas e visão consolidada de impacto/dependências.
- Acompanhamento de mudanças e saúde dos cadastros.

### Fase 3 — Aplicação Web Completa
- Arquitetura front-end + back-end / API integrada às fontes reais do motor de produtos.
- Histórico/versionamento, controle de acesso, auditoria e fluxos mais complexos de análise e gestão.

## Perguntas em Aberto para Detalhamento

- Qual é o formato atual das regras/cadastros no motor (JSON, XML, CSV, planilhas, banco de dados)?
- Quais campos cada produto, cobertura e regra possui?
- Existem regras compartilhadas entre múltiplos produtos ou coberturas?
