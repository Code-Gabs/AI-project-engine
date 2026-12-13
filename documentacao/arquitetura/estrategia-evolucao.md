# Estratégia de Evolução Arquitetural

Este documento define como manter o projeto simples na **Fase 1** sem criar barreiras para evoluir para as **Fases 2 e 3**.

## Princípio Central: Separar Dados, Domínio e Interface

Mesmo começando com um HTML dinâmico simples, devemos evitar misturar os dados das regras diretamente no HTML:

1. **Camada de Dados (Entrada):** manter os registros de produtos, coberturas e regras em um formato estruturado (ex.: JSON normalizado ou importável via arquivo local).
2. **Camada de Modelo / Transformação (JS):** funções puras para filtrar, agrupar, cruzar produtos ↔ coberturas ↔ regras e calcular indicadores.
3. **Camada de Visualização (HTML/CSS/JS):** renderização dos componentes da tela a partir dos dados já tratados.

## Caminho de Evolução

| Fase | Formato Técnico | Fonte de Dados | Foco Principal |
| --- | --- | --- | --- |
| **Fase 1** | HTML + CSS + JavaScript puro em `src/` | Arquivo local (JSON/CSV) ou dados de exemplo | Rapidez para validar layout, filtros e leitura das regras |
| **Fase 2** | Interface modular com gráficos/indicadores | Arquivos estruturados ou API leve | Visão gerencial, métricas, filtros combinados e comparações |
| **Fase 3** | Aplicação Web completa (SPA + Backend/API) | Integração com banco/motor de produtos | Escala, histórico, autenticação, governança e workflows |

## Benefícios dessa Abordagem

- Entrega rápida de valor visual logo na primeira versão.
- Facilidade de rodar localmente apenas abrindo no navegador (ou servidor estático simples).
- Reaproveitamento do modelo de domínio e das regras de filtragem nas próximas fases.
