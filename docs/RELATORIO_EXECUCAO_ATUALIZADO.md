# Relatório de Trabalho

**RELATÓRIO DE EXECUÇÃO**  
**Projeto:** Meta-Classificador de Tecidos  
**Proponente:** FUCRI – Fundação Educacional de Criciúma / UNESC  
**Período de execução:** 28/12/2023 até 27/12/2025  
**Valor do recurso:** R$ 399.990,99  

---

## 1. Introdução e Contextualização

A indústria têxtil do Sul de Santa Catarina enfrenta desafios significativos relacionados à padronização de cores, variabilidade de tonalidades entre lotes de produção, dependência de avaliação visual humana e perdas decorrentes de classificações imprecisas. A análise manual de cor, tradicionalmente realizada por operadores especializados, está sujeita à subjetividade, fadiga, condições ambientais e diferentes percepções individuais, impactando diretamente os processos de controle de qualidade.

Nesse contexto, soluções baseadas em inteligência artificial e sistemas de leitura óptica surgem como alternativas capazes de elevar a precisão e padronização da análise colorimétrica. O presente relatório apresenta o desenvolvimento e os resultados parciais obtidos até o momento.

Em continuidade à consolidação da solução desenvolvida inicialmente para dispositivos de realidade mista (HoloLens 2), o projeto evoluiu para uma **arquitetura Web integrada**, preservando integralmente a lógica colorimétrica e de visão computacional concebida na fase dos óculos e expandindo-a para operar diretamente com câmeras industriais, sistemas de CFTV/DVR e navegadores web em ambiente de produção.

---

## 2. Objeto

Desenvolver uma solução de Inteligência Artificial integrada a um sistema de leitura óptica para identificação e classificação de tecidos por tonalidade de cor, com aplicação em processos automatizados de controle de qualidade na indústria têxtil.

Como evolução arquitetural do mesmo objeto, a solução passou a contemplar também a disponibilização da lógica de inspeção em **plataforma Web** (acessível por operadores de bancada e gestores de qualidade), incluindo detecção de defeitos físicos e anomalias em tecidos lisos e estampados, calibração assistida de iluminação ambiente, persistência em banco de dados e integração com câmeras e gravadores CFTV/DVR.

---

## 3. Público-Alvo e Beneficiários

* Indústrias têxteis e de confecção
* Profissionais técnicos responsáveis pelo controle de qualidade
* Engenheiros de produção
* Operadores de linha de inspeção e gestores industriais de qualidade

---

## 4. Metodologia de Execução

O projeto foi executado em fases estruturadas, conforme a seguir:

### 4.1 Pesquisa Colorimétrica e Modelagem Conceitual
A equipe realizou estudos sobre:
* Espaço de cor CIELAB;
* Diferenças de cor ΔE;
* Métrica CIEDE2000.

Essas referências fundamentaram os algoritmos da solução. Na evolução para a plataforma Web, a modelagem conceitual foi ampliada para incorporar técnicas de filtragem estatística de amostras (remoção de *outliers*), compensação de iluminação ambiente (referência D65) e modelos de detecção de anomalias por aprendizado de imagem (**Anomalib / PatchCore**) para tecidos estampados ou detalhados.

### 4.2 Desenvolvimento do Ambiente e Arquitetura
Foi estruturado o ambiente de desenvolvimento, definindo:
* módulos de captura óptica,
* rotinas de processamento,
* interface interativa,
* fluxos estruturais do sistema.

Na etapa de transição para o ambiente Web, toda a lógica originalmente construída para os óculos foi migrada e reestruturada em uma arquitetura cliente-servidor containerizada com **Docker Compose**, composta por:
* **Frontend Web (Next.js / React / TypeScript):** interfaces dedicadas por perfil de acesso (Estação do Operador e Painel do Gestor), com fluxos guiados de configuração, calibração, análise em tempo real e emissão de relatórios;
* **Backend de Visão Computacional e Streaming (Python / FastAPI):** servidor responsável pelo processamento de imagem com **OpenCV** e **PyTorch / Anomalib**, cálculo colorimétrico **CIEDE2000**, streaming MJPEG em tempo real com sobreposição de detecções (*IA Overlay*) e camada de adaptação para dispositivos **CFTV/DVR** (*Adapter Pattern* com suporte a Hikvision, Intelbras, Dahua, ONVIF, RTSP genérico, DroidCam e simulador Mock);
* **Banco de Dados Relacional (PostgreSQL):** persistência de usuários/operadores, configurações de estação, históricos de análises, lotes inspecionados, dispositivos DVR e câmeras vinculadas.

> **[INSERIR IMAGEM 01 — Diagrama ou visão geral da arquitetura Web (Frontend Next.js + Backend FastAPI + PostgreSQL + Câmeras/DVR)]**  
> *Legenda sugerida: Arquitetura integrada da plataforma Web do Meta-Classificador de Tecidos.*

### 4.3 Construção e Evolução do Protótipo Operacional
As atividades envolveram:
* criação de rotinas internas,
* depuração de código,
* desenvolvimento incremental da interface,
* testes de compilação e integração.

Com a migração da lógica dos óculos para o sistema Web, a evolução operacional passou a incluir:
* **Fluxo Guiado do Operador:** cadastro/seleção de lote, definição da área de amostragem (largura/altura em percentual e grade de 4, 9 ou 18 pontos), escolha do método de inspeção (Liso/OpenCV ou Detalhado/Anomalib), definição da tolerância $\Delta E$ (Rigoroso 1.0, Padrão 2.0 ou Flexível 3.0), captura da cor padrão (ou 15 imagens de referência para tecidos estampados) e calibração da luz ambiente com pré-visualização da câmera ao vivo;
* **Bancada de Inspeção Web:** suporte à análise de **Rolo / Tecido** (contínua automática a cada 2,5 s ou manual, com contagem em tempo real de falhas físicas) e **Peças Confeccionadas** (inspeção pontual com comparativo visual de cor padrão vs. cor lida, $\Delta E$, precisão e histórico de leituras do turno);
* **Módulo de Gestão e CFTV/DVR:** dashboard gerencial com indicadores por período, gestão de equipe/funcionários, histórico consolidado por lote com impressão/PDF, cadastro e descoberta automática de canais de DVRs/câmeras e player em mosaico (`1x1`, `2x2` e `3x3`) com alternância entre vídeo bruto e *IA Overlay*.

### 4.4 Testes Operacionais e Interação Óptica
Foram realizados testes de:
* interação gestual,
* rastreio óptico,
* sensibilidade à iluminação,
* resposta da interface.

Na versão Web, os testes operacionais foram estendidos para validar:
* estabilidade de conexão e latência do streaming MJPEG e captura robusta de amostras via câmera/DVR;
* comparação entre iluminação atual da bancada e luz base salva (validação de $\Delta E$ e percentual de similaridade);
* contagem de defeitos e precisão colorimétrica em leituras manuais e contínuas;
* testes automatizados de regressão no frontend (`Vitest`, `TypeScript` e `ESLint`) e no backend (`Pytest`).

### 4.5 Documentação Técnica
Incluiu:
* manual de uso,
* registros estruturados de testes,
* Documentação de arquitetura e lógica do sistema (incluindo a documentação da arquitetura de visão computacional OpenCV/Anomalib, endpoints da API FastAPI/Next.js e scripts de inicialização/migração do banco PostgreSQL).

---

## 5. Profissionais que participaram da execução no decorrer do projeto

> **[INSERIR IMAGEM — Foto do profissional Cristiano Damiani Tomasi (conforme documento original)]**

**Cristiano Damiani Tomasi**  
Gestão do projetos e Desenvolvimento de solução tecnológica  
http://lattes.cnpq.br/8331719795293278  

Bacharel em Ciência da Computação e especialista em Gerenciamento de Projetos. CEO da Impacto Soluções, fábrica de software e parceira HPE em soluções de Inteligência Artificial. Atua como professor de graduação e pós-graduação nas áreas de Tecnologia da Informação, Gestão e Inovação. Com 28 anos de experiência, lidera projetos e squads de desenvolvimento de software, com ampla atuação em setores público e privado, abrangendo:  
Desenvolvimento de soluções WEB, Mobile, VR, MR e IA; Projetos de Dados & Analytics voltados a sistemas corporativos e governamentais; Iniciativas de otimização de custos, escalabilidade e confiabilidade em ambientes críticos, sempre com foco em tecnologia estratégica para o negócio.

---

**Sergio Coral**  
Arquiteto de Desenvolvimento de solução tecnológica  

Possui graduação em Formação Pedagógica para Docência na Educação pela Universidade do Estado de Santa Catarina (2002) e em Ciências da Computação pela Universidade do Sul de Santa Catarina (1997), além de pós-graduação em Tecnologias Aplicadas à Educação pela Faculdade Bagozzi (2003). Atualmente, é professor na Universidade do Extremo Sul Catarinense (UNESC), atuando nas disciplinas de Estrutura de Dados, Arquitetura e Organização de Computadores, Sistemas Operacionais, Teoria da Computação e Introdução à Ciência da Computação. Coordena o projeto de extensão "Unesc Labs", cujo objetivo principal é conectar acadêmicos, academia e mercado por meio de laboratórios de inovação e tecnologia, proporcionando desafios e oportunidades ao longo da experiência formativa dos estudantes. Com ampla experiência nas áreas de programação e análise de sistemas computacionais, seu trabalho é voltado para a formação de profissionais capacitados a enfrentar os desafios tecnológicos contemporâneos, integrando teoria e prática de maneira inovadora.

---

**Gustavo Kammer**  
Desenvolvimento de solução tecnológica  

Atua na área de desenvolvimento de software com foco em front-end, utilizando tecnologias como Angular, TypeScript e Tailwind CSS. Dedica-se à criação e manutenção de interfaces web responsivas, priorizando usabilidade, desempenho e conformidade com boas práticas de engenharia de software.  
Participa de forma integrada nas etapas do ciclo de desenvolvimento, desde a análise de requisitos até a prototipação e implementação das soluções. Possui capacidade para elaborar mockups completos, aplicando princípios de design centrado no usuário para assegurar aderência às necessidades funcionais dos projetos. Mantém interesse especial em desenvolvimento front-end e mobile, incorporando fundamentos de UX para a construção de interfaces intuitivas e eficazes.  
Busca constante aprimoramento técnico: concluiu formação em Figma e iniciou estudos em Flutter, ampliando sua atuação em desenvolvimento multiplataforma. Paralelamente, desenvolve competências em backend, com conhecimentos em JavaScript, TypeScript, Go, Node.js (Express), Java, Python, além de experiência com bancos de dados como PostgreSQL, MySQL e MongoDB, o que lhe proporciona visão abrangente do processo de desenvolvimento de soluções de software.

---

**Danieli Zeferino Mota**  
Estagiária  

Acadêmica de Ciência da Computação pela UNESC, com experiência no desenvolvimento de soluções tecnológicas através do estágio realizado na Aditt/UNESC, onde atuou nos projetos de Classificação de Tecidos por Tonalidade em HoloLens 2 e no desenvolvimento de um sistema de Agendamento de Salas e Calendário Inteligente. Trabalhou com Unity, C#, MRTK e OpenXR, realizando implementação de funcionalidades, testes, integração e documentação técnica.  
Possui trajetória empreendedora desde 2019 na empresa ProAdesivos, onde atuou diretamente nas áreas de marketing digital, vendas, administrativo e produção. Em 2023, ampliou sua atuação profissional como autônoma na área de web design, criação de sites e landing pages, marketing digital, campanhas Meta Ads e Google Ads, atendendo uma base fixa de clientes mensais. Interessada nas áreas de Tecnologia, Desenvolvimento de sistemas e inovação.

---

**Luca Montini Dalla Lana**  
Estagiário  

Acadêmico de Ciência da Computação pela UNESC, com experiência no desenvolvimento de soluções tecnológicas através do estágio realizado na Aditt-CRIO. Atuou no projeto Meta Classificador de Tecidos, com foco em visão computacional e realidade mista para classificação automática de materiais. Trabalhou na implementação de algoritmos de análise colorimétrica e programação em Unity com aplicação de IA para otimização de fluxos de verificação e controle de qualidade.  
Possui trajetória profissional anterior na Vonshér Cosméticos, onde atuou como Líder de Produção. Foi responsável pela gestão dos setores de pesagem, manipulação e envase, organizando a rotina de trabalho e garantindo a eficiência operacional e o controle de qualidade da linha.

---

## 6. Atividades Realizadas por Meta

As atividades executadas ao longo do projeto seguiram o planejamento estabelecido no Termo de Fomento e foram distribuídas por Meta, conforme a organização institucional. Esta seção apresenta, de forma sistematizada, as ações desenvolvidas entre junho e outubro de 2025 (bem como a evolução subsequente para a plataforma Web), com inserção de registros fotográficos nos pontos correspondentes.

### 6.1 Meta 2 – Desenvolvimento do Software de Classificação de Cores
A Meta 2 concentrou a maior parte do esforço técnico do projeto, incluindo pesquisa, programação, integração de sistemas, testes e evolução de protótipo. A seguir, são detalhadas as atividades por período, conforme os relatórios de execução.

#### 6.1.1 Atividades de Junho e Julho de 2025
Durante os meses de junho e julho, foram executadas as seguintes atividades:
* Coordenação das ações da equipe técnica envolvida no desenvolvimento;
* Investigação e revisão dos modelos colorimétricos aplicáveis ao projeto;
* Análises iniciais dos métodos de leitura óptica e inteligência artificial;
* Estruturação do ambiente de desenvolvimento e organização dos arquivos-base;
* Início da implementação dos primeiros módulos do software.

Estas atividades representaram a base conceitual e estrutural necessária para o desenvolvimento do protótipo funcional.

#### 6.1.2 Atividades de Agosto de 2025
No mês de agosto, foram observados avanços substanciais na construção da solução, incluindo:
* Evolução da estrutura do software dentro do ambiente Unity;
* Implementação da lógica inicial de fluxo do sistema;
* Integração com o dispositivo de leitura óptica adotado no projeto;
* Realização de testes preliminares de operação e interação.

Nesta fase, consolidou-se a base operacional que permitiu o início dos ciclos de teste posteriores.

#### 6.1.3 Atividades de Setembro de 2025
O mês de setembro concentrou esforços voltados para o aprimoramento técnico, com as seguintes ações:
* Pesquisa aplicada sobre a influência de condições de luminosidade no processo de leitura;
* Definição do fluxo base de análise e classificação;
* Estudo de integração avançada entre software e sensoriamento;
* Ajustes na interface e nos elementos estruturais do protótipo;
* Continuidade da implementação de rotinas internas do algoritmo de classificação.

Este período foi determinante para fortalecer a robustez técnica do sistema e preparar o ambiente para validações subsequentes.

#### 6.1.4 Atividades de Outubro de 2025
Em outubro, as atividades foram orientadas especialmente para testes e aperfeiçoamentos, destacando:
* Execução de testes operacionais com o sistema de leitura óptica;
* Consolidação do método de comparação colorimétrica;
* Otimização dos fluxos internos do protótipo;
* Revisão e aperfeiçoamento da interação gestual;
* Desenvolvimento das rotinas finais da arquitetura implementada.

Com isso, o protótipo atingiu um nível de maturidade que permite planejar a fase de testes internos mais aprofundados e avaliações futuras em ambiente industrial.

#### 6.1.5 Evolução e Transposição da Lógica dos Óculos para a Plataforma Web
Dando sequência ao amadurecimento do protótipo e visando ampliar a acessibilidade, escalabilidade e aplicabilidade industrial sem dependência exclusiva de hardware vestível, toda a lógica de classificação de cores, calibração de iluminação e análise óptica originalmente desenvolvida para os óculos foi transposta e expandida para uma **plataforma Web completa**:
* **Conversão da Lógica de Inspeção para Backend Python/FastAPI:** implementação do motor de visão computacional com **OpenCV** e colorimetria **CIEDE2000** para tecidos lisos e peças confeccionadas, aliado ao pipeline **Anomalib (PatchCore)** para detecção de defeitos em tecidos estampados/detalhados;
* **Construção da Interface Web (Next.js / TypeScript):** desenvolvimento das jornadas completas de **Operador** (configuração de lote, área de análise com 4/9/18 pontos, tolerância $\Delta E$, captura de cor/estampa, calibração de luz ambiente com câmera ao vivo e bancada de análise em tempo real) e de **Gestor** (painel de indicadores, gestão de equipe, histórico de lotes e relatórios imprimíveis);
* **Integração CFTV / DVR Multi-Fabricante:** desenvolvimento de adaptadores de conexão e descoberta automática para DVRs/câmeras **Hikvision, Intelbras, Dahua, ONVIF, RTSP, DroidCam e Simulador Mock**, com monitoramento de saúde, seleção de câmera ativa para o operador e player em mosaico com *IA Overlay*;
* **Persistência e Infraestrutura Containerizada:** modelagem e criação das tabelas no **PostgreSQL** (`profiles`, `operator_system_configs`, `analysis_records`, `dvr_devices`, `cameras`) e orquestração dos serviços via **Docker Compose**.

### 6.2 Relação Geral das Atividades Executadas na Meta 2
De forma consolidada, a Meta 2 compreendeu:
* Pesquisa técnico-científica sobre colorimetria e comparação de tonalidades;
* Desenvolvimento integral do protótipo do sistema de classificação de cor;
* Integração do sistema de leitura óptica ao ambiente de software;
* Construção de interface e fluxos de uso baseados em interação gestual;
* Transposição e expansão completa da lógica dos óculos para plataforma Web (Frontend Next.js, Backend FastAPI/OpenCV/Anomalib e Banco PostgreSQL);
* Implementação de módulo de integração CFTV/DVR e painel gerencial com histórico de lotes;
* Testes operacionais internos em laboratório;
* Registro e documentação técnica de todos os processos.

### 6.3 Situação da Meta
A Meta 2 apresenta execução parcial avançada, com:
* Protótipo funcional estabelecido (tanto em versão original de realidade mista quanto na versão Web operacional);
* Estruturas principais prontas (interface de Operador, painel de Gestor, motor OpenCV/Anomalib, integração CFTV/DVR e banco de dados PostgreSQL);
* Testes laboratoriais realizados;
* Etapas futuras previstas para:
  * validações internas adicionais,
  * refinamento do classificador,
  * testes *in loco* na indústria.

---

## 7. Resultados e Impactos

Os resultados alcançados até esta etapa demonstram avanços significativos na construção da solução tecnológica proposta. O projeto atingiu um nível de desenvolvimento consistente, apresentando:
* protótipo funcional capaz de realizar captura, processamento e comparação de tonalidades de cor;
* implementação de um sistema de leitura óptica integrado ao software desenvolvido;
* estrutura de classificação baseada em parâmetros colorimétricos reconhecidos (CIELAB e ΔE);
* fluxo operacional estabelecido, permitindo interação contínua com o sistema;
* testes laboratoriais realizados, com observações importantes sobre comportamento da leitura óptica e resposta do algoritmo;
* interface funcional baseada em interação natural e gestual;
* **evolução para plataforma Web responsiva e multiusuário**, permitindo que toda a lógica de inspeção dos óculos opere em navegadores comuns, conectada a câmeras IP, USB, DroidCam ou gravadores DVR industriais (CFTV);
* **suporte dual de inspeção por Visão Computacional:** análise colorimétrica de alta precisão para tecidos lisos e peças confeccionadas (OpenCV + CIEDE2000) e detecção de anomalias estruturais em tecidos estampados/detalhados (Anomalib / PatchCore);
* **rastreabilidade completa e gestão da qualidade:** registro automático por lote e por operador, calibração assistida de luz ambiente com validação de similaridade em tempo real e relatórios gerenciais exportáveis.

As atividades concluídas até o presente momento consolidam uma base tecnológica sólida, apta para dar continuidade ao processo de refinamento, validação e preparação para testes em ambiente industrial.

Entretanto, o ciclo de desenvolvimento ainda não está concluído, sendo necessárias etapas adicionais para garantir a maturidade operacional plena da solução. Permanecem pendentes:
* validações internas complementares;
* ajustes no algoritmo de classificação para estabilidade e precisão em diferentes iluminâncias;
* ampliação dos cenários de teste;
* testes *in loco* junto a indústrias têxteis, condição essencial para validar desempenho em ambiente real de produção.

Assim, os resultados ora apresentados refletem um estágio avançado e coerente com os objetivos do projeto, reconhecendo simultaneamente a necessidade de continuidade técnica para assegurar sua efetiva aplicabilidade industrial.

---

## 8. Considerações Finais

Os avanços alcançados durante o desenvolvimento do Meta-Classificador de Tecidos demonstram a pertinência técnica e científica da proposta, além de seu potencial impacto positivo sobre o setor têxtil catarinense. O projeto evidencia a capacidade institucional da UNESC em promover pesquisa aplicada, inovação tecnológica e desenvolvimento de soluções alinhadas às demandas produtivas regionais.

O protótipo funcional, os testes laboratoriais e o fluxo de classificação estabelecido constituem marcos significativos nesta etapa, servindo como fundamento para fases posteriores do desenvolvimento. A integração entre inteligência artificial, leitura óptica, interação gestual e, posteriormente, a consolidação dessa inteligência em uma plataforma Web conectada a sistemas CFTV/DVR industriais reafirma o caráter inovador da solução, posicionando o projeto como referência no contexto da modernização dos processos de controle de qualidade têxtil.

Recomenda-se a continuidade do trabalho, com prioridade para as seguintes etapas:
* realização de validações internas aprofundadas;
* refinamento do algoritmo de classificação e otimização do fluxo de análise;
* testes em ambiente industrial, fundamentais para confirmar robustez e aplicabilidade;
* ajustes de operação e documentação visando futura transferência de tecnologia.

O projeto contribui de maneira expressiva para a missão institucional da UNESC e fortalece seu papel no ecossistema regional de inovação, abrindo possibilidades para parcerias ampliadas, novas linhas de pesquisa e evolução futura da solução desenvolvida.

---

## 9. Registro Fotográfico das Atividades

*(Espaço reservado para inserção das imagens originais do protótipo em HoloLens 2 / Unity e das capturas de tela da nova plataforma Web.)*

### 9.1 Registros da Fase Inicial (Realidade Mista / HoloLens 2 e Testes em Laboratório)

> **[INSERIR IMAGEM 02 — Registro fotográfico original do protótipo em HoloLens 2 / ambiente Unity]**  
> *Legenda sugerida: Protótipo inicial em ambiente de realidade mista (HoloLens 2) e testes laboratoriais de leitura óptica.*

> **[INSERIR IMAGEM 03 — Registro fotográfico original de testes de interação gestual e iluminação]**  
> *Legenda sugerida: Ensaios de sensibilidade à iluminação e interação gestual em laboratório.*

### 9.2 Registros da Plataforma Web (Estação do Operador)

> **[INSERIR IMAGEM 04 — Tela de Login e Estação do Operador (`/painel`)]**  
> *Legenda sugerida: Nova interface Web de acesso e painel principal da Estação do Operador com fluxo em etapas e métricas da sessão.*

> **[INSERIR IMAGEM 05 — Configuração de Lote, Área de Análise e Tolerância ΔE (`/painel/config`)]**  
> *Legenda sugerida: Definição de código do lote, tipo de tecido (liso/estampado), área de amostragem (4, 9 ou 18 pontos) e tolerância ΔE.*

> **[INSERIR IMAGEM 06 — Captura de Cor Padrão e Calibração de Luz Ambiente (`/painel/config/capturar-cor` e `/painel/calibrar-luz`)]**  
> *Legenda sugerida: Captura de referência colorimétrica e calibração de luz ambiente D65 com preview ao vivo da câmera da bancada.*

> **[INSERIR IMAGEM 07 — Bancada de Inspeção em Tempo Real (`/painel/analise/tecido` ou `/painel/analise/pecas`)]**  
> *Legenda sugerida: Execução da inspeção colorimétrica (OpenCV/CIEDE2000) e detecção de falhas físicas com registro automático de leituras.*

### 9.3 Registros da Plataforma Web (Painel do Gestor e CFTV/DVR)

> **[INSERIR IMAGEM 08 — Dashboard do Gestor e Gestão de Equipe (`/gestor` e `/gestor/funcionarios`)]**  
> *Legenda sugerida: Painel gerencial com indicadores de qualidade, desempenho por operador e cadastro de funcionários.*

> **[INSERIR IMAGEM 09 — Central CFTV & Câmeras / Mosaico DVR (`/gestor/cftv`)]**  
> *Legenda sugerida: Integração com DVRs/câmeras industriais e player em mosaico com alternância entre stream bruto e IA Overlay.*

> **[INSERIR IMAGEM 10 — Histórico Consolidado de Lotes e Relatório Técnico (`/gestor/historico`)]**  
> *Legenda sugerida: Rastreabilidade de lotes inspecionados com detalhamento técnico e exportação de relatório em PDF.*
