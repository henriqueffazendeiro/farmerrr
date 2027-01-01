# Agendamento externo

vercel.json não regista crons internos. Publicar o site não inicia a sincronização.
Para desenvolvimento pessoal/testes no plano Hobby, um agendador externo pode
chamar as rotas existentes. O processamento continua a consumir recursos da Vercel,
Supabase e APIs. Vercel Hobby é limitado a utilização pessoal não comercial.

## cron-job.org

Depois do deploy, criar uma conta e configurar quatro tarefas GET no domínio
de produção (substituir DOMINIO pelo endereço real). Não usar URLs de preview.

| Tarefa | URL | Intervalo inicial |
| --- | --- | --- |
| Detetar lives | https://DOMINIO/api/cron/streams | 5 minutos |
| Agendar clippers | https://DOMINIO/api/cron/schedule | 5 minutos |
| Processar clippers | https://DOMINIO/api/cron/sync?limit=25&background=1 | 5 minutos (1 min depois de agendar) |
| Gerar recaps | https://DOMINIO/api/cron/recaps | 1 hora |

Em cada tarefa, adicionar o cabeçalho HTTP Authorization com o valor
`Bearer VALOR_DO_CRON_SECRET`. Usar o mesmo CRON_SECRET configurado nas variáveis
de ambiente de produção da Vercel. Não colocar este segredo no URL ou no GitHub.

Antes de ativar os agendamentos:

1. Aplicar as migrações Supabase pendentes e configurar as variáveis de produção.
2. Fazer Test run em cada tarefa. Deve devolver HTTP 200 e o resultado esperado,
   não uma página HTML de login, redirect, challenge ou autenticação da Vercel.
3. Testar uma conta autorizada em live e uma importação real de vídeos.
4. Ativar as tarefas e acompanhar o histórico de execuções e os limites de uso.

O cron-job.org espera até 30 segundos pela resposta. O processamento de clippers
corre em lotes de 25 de 5 em 5 minutos: o ranking recalcula-se uma vez por lote, o que gasta menos CPU. Usar
`/api/cron/sync?limit=25&background=1`, porque a importação excede esse prazo: responde
HTTP 202 e executa a fila com `after()` no servidor Next/Vercel, dentro do limite
de 300 segundos da função. A resposta confirma apenas a aceitação. Verificar os
resultados em `sync_jobs` e os logs; não confundir 202 com importação concluída.
O diagnóstico síncrono continua disponível sem `background=1`. Não criar duas
tarefas para a mesma fila. Ajustar a capacidade após medir duração e atrasos.

O worker de lives processa até dez canais por chamada. A frequência não é uma
garantia de deteção: atrasos, quotas ou falhas podem adiar a atualização. O serviço
pode desativar tarefas após falhas repetidas; consultar o histórico regularmente.

Fontes: https://cron-job.org/en/faq/ e https://vercel.com/docs/plans/hobby.
