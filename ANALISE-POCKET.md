# Pocket • Revisão de produto e interface

12 de dezembro de 2026 · Branch `analise/design-funcionalidades`

## Atualização da implementação

A análise original abaixo registra o ponto de partida. As alterações locais incluem gravação atômica, proteção contra reenvio do mesmo formulário, revisão de duplicatas, recuperação de senha, atalhos mensais, filtros de projetos, histórico agregado, carregamento por rota e privacidade dos widgets.

### Ordem de publicação

1. Aplicar `20261212120000_atomic_save.sql` e `20261212121000_history.sql` no Supabase antes de trocar o frontend. Sem as novas funções, a gravação de compras e o histórico do limite falham.
2. Atualizar a função `pluggy-sync` para registrar a última sincronização bem-sucedida. Verificar a URL do site e a rota permitida `/login?redefinir=1` na configuração de autenticação. Para o Android, o link de recuperação usa a página web configurada no Supabase.
3. Publicar o frontend e sincronizar os assets com o Capacitor ao gerar o novo APK. O plugin nativo de privacidade requer a nova compilação Android.
4. Em homologação, testar a recuperação por e-mail, sincronização real, virada de mês, impressão e atualização dos widgets no aparelho.

### Evidências e limites

- `npm test` executa testes unitários e de integração em PostgreSQL temporário via PGlite. O ambiente simula um usuário e omite a configuração de Vault, cron e rede do Supabase. Não usa dados reais.
- A chave de reenvio vale para o mesmo conteúdo no formulário aberto. Após recarregar ou fechar o formulário, conferir o extrato antes de repetir um lançamento com resposta perdida.
- O widget de contas considera o mês anterior, o atual e o próximo. Pendências mais antigas continuam fora dessa janela.
- As listas expansíveis cobrem a evolução mensal e os parcelamentos do analisador. As demais tabelas dos relatórios ainda usam a apresentação responsiva existente. A revisão completa de acessibilidade, impressão e desempenho em rede móvel permanece pendente.

## Decisão recomendada

Manter a identidade visual e a navegação principal. A primeira entrega deve tornar confiáveis três ações frequentes — consultar o mês, aprovar compras e salvar um lançamento. Na sequência, aproximar o gasto no cartão das obrigações do mês, preservando a diferença entre esses valores.

Revisão estática das rotas, componentes, consultas e fluxos de persistência, com apoio das 15 referências de telas em `design/novo/imagens`. Elas representam um desenho anterior. Por exemplo, hoje a navegação móvel abre Bolso e traz A pagar na barra inferior. O desktop abre Visão geral. O build de produção passou. Não houve sessão autenticada, execução de migrações nem teste em aparelho. Os riscos abaixo foram identificados no código e ainda precisam de reprodução em ambiente de teste.

## Primeira entrega

### 1. Distinguir falha, carregamento e ausência de movimentos

**Impacto alto · esforço pequeno.** Em [BolsoMobile](src/pages/mobile/BolsoMobile.tsx#L76), o resumo depende dos dados de dois meses. Sem o mês anterior, o usuário pode ficar vendo o esqueleto de carregamento mesmo com o mês atual disponível. Em [TransactionsMobile](src/pages/mobile/TransactionsMobile.tsx#L88), a lista vazia pode aparecer após uma falha. Em [ImportsMobile](src/pages/mobile/ImportsMobile.tsx#L109), erro e estado vazio podem aparecer juntos.

- Exibir o total atual assim que estiver disponível. Se só a comparação falhar, substituir a variação por “Comparação indisponível”.
- Se a consulta principal falhar, mostrar “Não foi possível carregar dezembro” e **Tentar novamente**. Se houver dados anteriores do mesmo período, mantê-los com aviso de atualização pendente.
- Testar mês vazio, filtro sem resultado, falha de cada consulta isolada e retorno da conexão. Conferir que o mês e os filtros permanecem selecionados.

### 2. Separar compras suspeitas na aprovação em lote

**Impacto alto · esforço pequeno a médio.** Em [ImportsMobile](src/pages/mobile/ImportsMobile.tsx#L168), sem seleção explícita, o lote inclui todos os itens com conta e categoria. O aviso de possível duplicata não altera essa seleção. A indicação é uma suspeita e duas compras legítimas podem ter o mesmo valor.

Proposta de rodapé para um lote de dez compras com conta e categoria

> **Aprovar 8 compras · R$ 432,90**  
> Revisar 2 possíveis duplicatas

Na revisão, comparar data, descrição, cartão e valor com o lançamento existente. Permitir confirmar que são compras distintas. Manter o mesmo critério na aprovação individual do desktop. Separar também “Falta cartão” de “Falta categoria”, pois ambos bloqueiam a aprovação.

**Aceite** — no exemplo, apenas oito IDs seguem para aprovação automática. As duas suspeitas continuam pendentes. Selecionar uma suspeita manualmente abre a comparação. Repetir com uma compra sem cartão e conferir o motivo exibido.

### 3. Evitar gravação parcial

**Impacto alto · esforço médio.** [transactions.ts](src/lib/transactions.ts#L128) grava a transação, depois as tags e, quando aplicável, o projeto do grupo. As duas modalidades de parcelamento também atribuem projeto depois da criação. Se uma etapa posterior falhar, repetir a criação pode duplicar despesas.

Gravar todos os vínculos na mesma transação no banco. Estender as funções de parcelamento para receber o projeto e usar um identificador estável por tentativa de criação para lidar com respostas perdidas. Preservar o formulário até a confirmação.

**Aceite** — simular falha na associação das tags e do projeto, inclusive em parcelas personalizadas. Conferir que nada foi gravado parcialmente. Reenviar a mesma criação após perda de resposta e verificar que existe uma única compra.

## Segunda entrega • Design e navegação

### Tornar a primeira tela mais útil

[Bolso](src/pages/mobile/BolsoMobile.tsx) soma despesas novas de cartão. [Visão geral](src/pages/mobile/DashboardMobile.tsx) calcula saldo previsto com receitas e obrigações. [Limite do mês](src/lib/monthLimit.ts) usa o total a pagar. Colocar os rótulos acima dos valores e incluir um caminho curto entre essas telas ajuda a explicar por que os números diferem.

Exemplo da primeira dobra no celular, com dados fictícios

| Bolso | ‹ Dezembro › |
| --- | ---: |
| Compras novas no cartão até hoje | **R$ 1.240,00** |
| Mesmo período de novembro | ↓ 8% |
| Ainda a pagar em dezembro | **R$ 860,00 ›** |
| Saldo previsto no fim do mês | **R$ 540,00 ›** |

A seguir, manter o mapa interativo e a lista por dia. O primeiro atalho abre A pagar, o segundo abre Visão geral, ambos com o mês selecionado. Usar o saldo pendente de pagamentos no primeiro atalho. Não somar compras e faturas, pois a mesma compra pode aparecer em ambos. No desktop, manter o painel amplo e tornar os totais clicáveis com os mesmos filtros.

### Melhorias por jornada

| Área | Mudança proposta | Como validar |
| --- | --- | --- |
| Login e primeiro acesso | Incluir recuperação de senha e orientar a criação da primeira conta ou cartão quando não houver cadastros. | Completar a recuperação e registrar a primeira compra sem procurar o menu Mais. |
| Transações e transferências | Antes de salvar parcelas, resumir total, primeira e última faturas e projeto. Nas transferências, destacar origem e destino. | Conferir uma compra que atravessa dezembro e um pagamento de fatura. |
| A pagar, faturas e resumo | Dar prioridade ao próximo vencimento. Exibir total, pago, agendado e restante com rótulos iguais nas três telas. | Comparar uma fatura parcialmente paga com agendamento futuro em todas as telas. |
| Contas e cartões | Separar visualmente saldo bancário, dívida de cartão e limite disponível. Abrir a composição de cada valor. | Localizar os lançamentos que explicam um saldo sem refazer filtros. |
| Categorias, tags e regras | Ao revisar uma sugestão, mostrar a regra aplicada e permitir ajustá-la com prévia dos itens afetados. | Corrigir uma sugestão sem alterar compras já aprovadas. |
| Projetos | Permitir abrir cada subtotal do projeto na lista correspondente e manter o contexto na volta. | Comparar o total das parcelas com o relatório para impressão. |
| Relatórios e analisador de fatura | Substituir tabelas largas por linhas expansíveis no celular. Manter as tabelas para desktop e impressão. [App.tsx](src/App.tsx) ainda aplica margem e botão de retorno a essas rotas. | Ler valores longos a 360 px sem rolagem lateral da página e conferir a impressão. |
| Configurações e Pluggy | Distinguir última tentativa de última sincronização bem-sucedida. [pluggy-sync](supabase/functions/pluggy-sync/index.ts#L173) atualiza `last_sync_at` também em erro. | Após falha, conservar o horário do último sucesso e oferecer nova tentativa. |
| Android e widgets | Mostrar horário de atualização e permitir ocultar valores na tela inicial. Revisar a janela de mês atual e seguinte em [widget.ts](src/lib/widget.ts) para decidir como sinalizar atrasados antigos. | Conferir virada de mês, toque com app fechado e limpeza ao sair. |

### Legibilidade e acessibilidade

Manter Inter, números tabulares, temas e a seleção por dia do mapa. Testar rótulos de 10–11 px em Transações e Resumo de faturas com fonte ampliada. Começar com 12–14 px para informações essenciais, alvos de toque de 44 px e texto junto às cores de atraso e pagamento. Conferir com teclado e leitor de tela a abertura, confirmação e saída dos formulários.

## Desempenho e verificação

- O build gerou 932,64 kB de JavaScript no arquivo principal, 268,80 kB com gzip. Medir a abertura do login e do Bolso antes e depois de carregar sob demanda Projetos, Importações e Configurações. Comparar também a primeira abertura dessas telas.
- [usePayableHistory](src/lib/monthLimit.ts#L115) pede seis meses. Cada [useMonthCash](src/lib/monthCash.ts#L38) dispara três consultas, incluindo contas. Com cache frio, são até 18 consultas para o histórico. Medir e avaliar uma consulta agregada mensal, buscando detalhes ao abrir o mês.
- O pacote não define um comando de testes. Começar por testes de fechamento de cartão, fevereiro, arredondamento de parcelas, estornos e pagamento parcial. Depois automatizar os três cenários da primeira entrega.
- Validar os fluxos com dados fictícios em 360 e 390 px, desktop e Android, nos dois temas. Registrar tempo até o primeiro valor útil, erros de gravação e divergências entre resumo e detalhe.
