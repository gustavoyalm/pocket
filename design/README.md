# Design — redesenho mobile do pocket

Material do redesenho feito em novembro/2026 (canvas "pocket — telas do app mobile" no Claude).

## novo/imagens
Uma imagem de cada tela nova, a 2x (390 px de largura lógica). Telas com rolagem interna aparecem só na primeira dobra; a Visão geral e o Resumo de faturas aparecem inteiros.

## novo/codigo
O código das telas novas (`.dc.html`): HTML com estilos inline e um bloco de script com os dados de exemplo e a lógica de interação.
Use como referência de cores, espaçamentos, tamanhos de fonte e textos ao implementar em React/Tailwind.
Esses arquivos dependem do runtime do canvas (`support.js`), então não abrem sozinhos no navegador. Para ver, use as imagens ou o canvas.

`WidgetLimite.dc.html` é o widget 2x2 do Android (percentual livre do limite do mês). No app ele precisa ser feito em código nativo (Kotlin, App Widget) lendo o percentual salvo pelo app.

## antes
Capturas do app como estava antes do redesenho (build de 28/11/2026, dados de exemplo), temas escuro e claro.

## Paleta usada (tema escuro)
| Uso | Cor |
|---|---|
| Fundo | `#0F1013` |
| Superfície / campos | `#17181C` |
| Divisórias | `#1C1E23` / `#23252B` |
| Texto | `#E8EAEE` |
| Texto secundário | `#8B919D` |
| Destaque (links, seleção) | `#9EA2FF` |
| Positivo / entrada | `#5CC28E` |
| Atenção | `#D9A441` |
| Negativo / atraso | `#D16A6A` |

Fonte: Inter, com dígitos tabulares (`font-feature-settings: 'tnum'`).
