# MD Data Hub: revisão completa e plano de melhorias (2026-12-22, base `e095751`)

Estado na data da revisão: 12 testes de backend e 15 de frontend passavam, sem alterações no código. As tabelas abaixo descrevem o código **daquela base**; a situação atual está na seção seguinte.

## Situação em 2026-12-23: cinco fases implementadas

| Fase | Commits | O que foi feito |
|---|---|---|
| 1 | `994c8cb` | Itens 1.1 a 1.12 corrigidos. |
| 2 | `ba4dbeb` | Itens 2.1 a 2.7 tratados, com as três decisões recomendadas no fim deste documento. |
| 3 | `edd3b6c` | Itens 3.1 a 3.8 corrigidos. O limite de tentativas de login, criado na fase 2, foi removido por decisão do usuário. |
| 4 | `e90fc84`, `9b53f0d` | Itens 4.2 a 4.8 corrigidos; 4.1 resolvido com cache Parquet em `data/cache/`. |
| 5 | `21ec2fd` | Acabamento, jsPDF 4, teto de versões, compressão, CI e documentação. |

Ao fim da fase 5 passavam 43 testes de backend e 30 de frontend, e o CI passou em Linux e Windows (Python 3.10 e 3.12).

### O que continua em aberto

- O admin ainda pode redefinir a senha de alguém e entrar com a provisória. A ação é registrada em `data/audit.log` e a pessoa percebe, pois a senha antiga deixa de funcionar.
- Não há limite de tentativas de login: usar senhas que não sejam curtas.
- A primeira leitura de um arquivo grande continua consumindo muita memória (cerca de 500 a 700 MB em um teste com 2 milhões de linhas); só as leituras seguintes usam o cache.
- O bundle da interface continua único (compressão sem divisão do código).
- Testes manuais no navegador foram feitos com arquivos sintéticos; falta conferir com dados reais.

Marcas: **[C]** reproduzido executando; **[L]** inferido pela leitura. Tamanho: P (pontual), M (alguns arquivos), G (mudança estrutural).

## Fase 1: resultados científicos corretos (fazer primeiro)

| # | Problema | Onde | Tam. | |
|---|---|---|---|---|
| 1.1 | Tipo da coluna é decidido pelas primeiras 10.000 linhas; valores que não cabem viram vazio sem aviso | `tabular.py:243,260` | P | C |
| 1.2 | Série oculta (olho) continua na média±DP e na curva contínua | `PlotStudioPage.tsx:229` | P | C (código) |
| 1.3 | Range automático ignora a faixa ±DP e pode cortá-la na figura exportada | `buildPlotlySpec.ts:27` | P | C |
| 1.4 | Escala log: Mín/Máx, anotações e linhas de referência vão sem `log10` | `buildPlotlySpec.ts:446,564-606` | P | C |
| 1.5 | "Continuar curva" repete o X na emenda (perde um dt por réplica) | `plotting.py:215-226` | P | C |
| 1.6 | Média±DP sem sobreposição em X extrapola valores inexistentes | `plotting.py:262` | P | C |
| 1.7 | Cartão Tempo multiplica o X de todas as séries (inclusive RMSF por resíduo e `.xvg` já em ps) e apaga o Fator X manual | `PlotStudioPage.tsx:110,323` | M | L |
| 1.8 | Trocar de bloco durante a edição salva linhas de um bloco com colunas de outro | `TablePage.tsx:336` | P | L |
| 1.9 | `nan` minúsculo e CSV com `;` e vírgula decimal viram texto | `tabular.py:72-83,237` | P | C |
| 1.10 | Cabeçalho `a,a,a_2` faz uma coluna sumir | `tabular.py:86-97` | P | C |
| 1.11 | Boxplot/violino misturado com linha torna o eixo X inteiro categórico | `buildPlotlySpec.ts:457,497` | P | C |
| 1.12 | Histograma, boxplot e violino herdam os rótulos da série temporal | `buildPlotlySpec.ts:494` | P | C |

## Fase 2: acesso e perda de arquivos

| # | Problema | Onde | Tam. | |
|---|---|---|---|---|
| 2.1 | SQLite reutiliza id apagado e o token só leva o id: o cookie de um usuário excluído autentica como o próximo criado | `models.py:24`, `security.py:31` | M, com migração | C |
| 2.2 | Mesmo reuso em arquivos: projeto salvo passa a apontar para outro arquivo | `models.py:85` | junto com 2.1 | C |
| 2.3 | Excluir usuário apaga os diretórios compartilhados dele, com arquivos de colegas | `users.py:144` | M | C |
| 2.4 | Upload com nome repetido sobrescreve o dado bruto | `files.py:323` | M | C |
| 2.5 | Segredo JWT e senha padrão são públicos e aceitos em instalação nova | `config.py:12`, `.env.example` | P | C (código) |
| 2.6 | Logout e reset de senha não revogam tokens; login sem limite de tentativas | `auth.py:54-96` | M | C |
| 2.7 | Admin pode redefinir senha, ou se incluir em diretório alheio, e ler os dados | `users.py:125`, `permissions.py:41` | decisão | L |

## Fase 3: não perder trabalho na interface

| # | Problema | Onde | Tam. |
|---|---|---|---|
| 3.1 | Sair ou recarregar descarta a figura sem aviso | `PlotStudioPage.tsx` | M |
| 3.2 | Sessão expirada só mostra erro; o login aparece ao recarregar | `client.ts:38` | M |
| 3.3 | Edições da tabela são descartadas sem confirmação | `TablePage.tsx:412` | P |
| 3.4 | Não há "Salvar como": renomear e salvar sobrescreve o projeto | `PlotStudioPage.tsx:377` | P |
| 3.5 | "Continuar curva" destrói os grupos já configurados, sem desfazer | `PlotStudioPage.tsx:578` | P |
| 3.6 | "Estilo" salvo troca também título, rótulos e limites | `PlotStudioPage.tsx:419` | M |
| 3.7 | Projeto compartilhado pode ser salvo como cópia na Home (corrida) | `PlotStudioPage.tsx:87` | P |
| 3.8 | Nome do grupo é aplicado a cada tecla e perde a configuração | `SeriesTab.tsx:461` | P |

## Fase 4: arquivos grandes e robustez

| # | Problema | Onde | Tam. |
|---|---|---|---|
| 4.1 | 148 MB / 2 milhões de linhas: cerca de 1 GB de RAM e 3 s por requisição, sem cache [C] | `tabular.py`, `tables.py`, `plotting.py` | G |
| 4.2 | Upload é gravado antes de autenticar e de checar o tamanho | `files.py:260` | M |
| 4.3 | Pasta com mais de 1000 arquivos falha inteira [C] | `files.py:263` | P |
| 4.4 | ZIP montado inteiro em RAM; blobs órfãos quando um lote falha | `files.py:287,384` | M |
| 4.5 | Nomes duplicados na raiz com criações simultâneas [C] | `models.py:81` | P, com migração |
| 4.6 | Erros 500: config de projeto inválida, pasta em `/query`, delimitador inválido, senha longa [C] | `plots.py`, `plotting.py`, `security.py` | P |
| 4.7 | Respostas fora de ordem em Arquivos e no filtro da tabela | `FilesPage.tsx:73`, `TablePage.tsx:534` | P |
| 4.8 | Preview lento com muitas réplicas; largura/altura aplicadas a cada tecla | `PlotCanvas.tsx`, `LayoutTab.tsx:291` | M |

## Fase 5: acabamento e manutenção

- Tema escuro: faltam overrides para `bg-[#ECFEFF]/40`, `/50`, `/70` (contraste 2,3:1).
- Figura no tema Escuro: séries pretas e anotações ficam invisíveis.
- Séries vindas de Arquivos aparecem todas como "rmsd": usar o caminho da pasta.
- Margem automática e corte de picos são desligados sem aviso (histograma em um painel, projeto antigo).
- Modais sem Escape/foco; botões só com ícone sem nome acessível.
- Dependências sem versão fixada; não há CI (testes e build a cada push); bundle único de 6,2 MB sem compressão.
- `jspdf`/`dompurify` com alertas no `npm audit`; o app só usa `pdf.svg`, então o risco parece baixo [L]. Atualizar para jspdf 4 e testar o PDF.
- `AGENTS.md` e `README.md` desatualizados (testes, cartão Tempo, tema escuro).

## Ordem de execução sugerida

1. Fase 1 inteira, um teste de regressão por item.
2. Backup de `data/`, depois Fase 2 com script de migração do banco.
3. Fase 3.
4. Fase 4 (o cache de parsing, 4.1, é o único item grande e merece desenho próprio).
5. Fase 5.

## Decisões pendentes

| Tema | Recomendação |
|---|---|
| Upload com nome repetido | Renomear automaticamente (`rmsd (2).dat`), com opção de substituir |
| Excluir usuário dono de diretório compartilhado | Bloquear até transferir a posse; desativar continua disponível |
| Poder do admin sobre dados alheios | Manter o reset, forçar troca de senha e registrar em log; impedir a autoinclusão |

## Limites desta revisão

O frontend não foi testado em navegador nesta rodada. Extrapolações de memória para arquivos de 500 MB não foram medidas.
