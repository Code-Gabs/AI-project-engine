# project-motor

**Visualizador de Regras do Motor de Produtos (Seguros)**

Projeto voltado para visualizar, consultar e acompanhar regras e cadastros configurados em um motor de produtos no contexto de seguros — abrangendo múltiplos produtos, suas coberturas e os parâmetros/regras associados.

## Fases de Evolução

1. **Fase 1 — Visualizador HTML Dinâmico (MVP):** página HTML/CSS/JS simples e dinâmica para explorar produtos, coberturas e regras com busca e filtros.
2. **Fase 2 — Dashboard de Acompanhamento:** indicadores, visão consolidada por produto/cobertura, comparação de regras e acompanhamento de alterações.
3. **Fase 3 — Aplicação Web Completa:** arquitetura web mais robusta (integração com fonte de dados/API, histórico/versionamento, governança e recursos avançados).

## Estrutura do Projeto

```text
project-motor/
├── documentacao/          # Documentação técnica, requisitos, arquitetura e referências
│   ├── arquitetura/       # Diagramas, desenho de solução e componentes
│   ├── requisitos/        # Escopo, funcionalidades e regras de negócio
│   └── referencias/       # Materiais de apoio, APIs, links e especificações externas
├── orientacoes/           # Guias, padrões e instruções de como trabalhar no projeto
│   ├── ambiente.md        # Configuração do ambiente de desenvolvimento
│   ├── fluxo-de-trabalho.md # Organização de tarefas, entregas e versionamento
│   └── padroes.md         # Convenções de código, pastas e documentação
├── registros/             # Base para gravar informações, histórico e decisões
│   ├── decisoes/          # Registros de decisões técnicas (ADRs)
│   ├── historico/         # Diário de bordo e evolução do projeto
│   ├── notas/             # Anotações técnicas, descobertas e pesquisas
│   └── reunioes/          # Atas de reuniões e alinhamentos
├── src/                   # Código-fonte do projeto
└── testes/                # Testes automatizados
```

## Onde guardar cada tipo de informação?

- **Quer explicar como o sistema funciona ou o que precisa ser construído?** Use `documentacao/`.
- **Quer definir regras, guias ou passos de como trabalhar no projeto?** Use `orientacoes/`.
- **Quer registrar uma decisão, anotação, pesquisa, reunião ou progresso diário?** Use `registros/`.
- **Vai escrever código ou testes?** Use `src/` e `testes/`.

## Próximos Passos

1. Detalhar o formato dos dados/regras do motor de produtos em `documentacao/requisitos/` e `documentacao/referencias/`.
2. Criar o protótipo da **Fase 1** (HTML dinâmico simples) em `src/`.
3. Validar a visualização com exemplos reais ou simulados de produtos e coberturas.
