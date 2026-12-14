# ASSI-LogLab-Caique

Análise de incidentes nos logs sintéticos do [LogLab](https://assi.joseolinda.com.br/), a partir de um log de 2 milhões de eventos.

## Como ver o dashboard

Abra `dashboard.html` no navegador. Não precisa de Python nem de internet.

## Arquivos

- `dashboard.html`: estrutura da página
- `style.css`: estilos
- `dashboard.js`: monta os gráficos e as tabelas
- `dados.js`: resultados da análise do log
- `analise.py`: lê o log, calcula as métricas, detecta os incidentes e grava o `dados.js`

## Como refazer a análise

Só é necessário para recalcular o `dados.js`.

Foram gerados dois logs no [LogLab](https://assi.joseolinda.com.br/) com a matrícula **20231035000114**: um de **100 mil** eventos, usado no desenvolvimento, e um de **2 milhões** de eventos, usado no resultado final. Eles não estão no repositório por causa do tamanho. Para obtê-los de novo, informe a mesma matrícula no site, escolha o volume e o formato JSON Lines com Gzip.

Depois, com Python 3 e sem dependências, indique o arquivo baixado:

```powershell
python analise.py caminho/do/log.jsonl.gz
```

## Critérios

- **Degradação:** minutos com p95 do serviço acima de 3× a mediana dos p95 por minuto.
- **Ataque:** minutos com 10 ou mais requisições maliciosas no WAF.
- Minutos separados por até 1 minuto normal formam o mesmo incidente.
- **Latência:** `checkout_received` e `checkout_started` (duração 0) ficam de fora.
- **Receita:** `purchase_completed`, um registro por `order_id`, somando `order_value`.
- **Checkouts perdidos em R$:** estimativa (quantidade × ticket médio), pois o log não traz o valor dessas tentativas.
