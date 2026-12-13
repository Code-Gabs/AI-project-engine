# Fluxo de Trabalho

Orientações sobre como planejar, executar e registrar mudanças no projeto.

## Ciclo Recomendado

1. **Entender e registrar**: antes de implementar algo grande, documente o objetivo em `documentacao/requisitos/` ou crie uma nota em `registros/notas/`.
2. **Decidir**: escolhas técnicas importantes (stack, arquitetura, bibliotecas) devem virar um registro em `registros/decisoes/`.
3. **Implementar e testar**: desenvolva em `src/` e adicione os testes correspondentes em `testes/`.
4. **Atualizar histórico**: anote entregas, aprendizados ou bloqueios relevantes em `registros/historico/diario.md`.

## Versionamento (quando usar Git)

- Faça commits pequenos e descritivos (ex.: `docs: adiciona estrutura inicial`, `feat: cria modulo X`).
- Evite versionar arquivos temporários, segredos (`.env`) ou dependências instaladas.
