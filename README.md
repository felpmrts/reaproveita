<div align="center">

<img src="./docs/images/reaproveita-banner.jpg" alt="Reaproveita — Conectando alimentos excedentes a quem precisa" width="100%" />

# Reaproveita

**Plataforma Web Responsiva (PWA) para resgate presencial de alimentos excedentes, conectando comércios locais a pessoas e instituições sociais.**

[![Next.js](https://img.shields.io/badge/Next.js-14.2-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-18.3-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_15%2B_%2F_PostGIS-Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Zod](https://img.shields.io/badge/Zod-3.24-3E67B1?style=for-the-badge&logo=zod&logoColor=white)](https://zod.dev/)
[![Vitest](https://img.shields.io/badge/Vitest-3.0-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Licença MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-059669?style=for-the-badge)](./LICENSE)

<br />

[Por que existe](#-o-que-é-o-reaproveita-e-por-que-foi-construído) •
[Como funciona](#-como-funciona-na-prática) •
[Funcionalidades](#-funcionalidades-principais) •
[Arquitetura](#-arquitetura-e-decisões-de-engenharia) •
[Stack](#-stack-tecnológica) •
[API & Telas](#-mapa-de-telas-e-exemplos-de-api) •
[Como rodar](#-como-executar-localmente) •
[Testes](#-testes-automatizados-e-qualidade)

</div>

---

## 🌱 O que é o Reaproveita e por que foi construído?

Todos os dias, **padarias, restaurantes, mercados e hortifrutis** encerram o expediente com alimentos frescos e próprios para o consumo que não serão vendidos no dia seguinte — ao mesmo tempo em que **famílias e instituições sociais** enfrentam insegurança alimentar na mesma vizinhança.

O **Reaproveita** nasce para eliminar esse abismo operacional de forma simples, segura e auditável:

- **Para o estabelecimento doador (`DONOR`):** oferece um canal rápido para cadastrar lotes excedentes antes do vencimento, gerenciar reservas recebidas e confirmar entregas presenciais.
- **Para o receptor (`RECEIVER`):** disponibiliza um catálogo inteligente ordenado por **urgência e proximidade geográfica**, permitindo reservar porções gratuitas em poucos cliques para retirada presencial no local.
- **Para a governança (`ADMIN`):** garante confiabilidade sanitária e cadastral por meio de validação obrigatória de estabelecimentos, trilha de auditoria e gestão hierárquica de administradores.

### Limites Claros de Escopo

| O que o Reaproveita **É** | O que o Reaproveita **NÃO É** |
| :--- | :--- |
| Plataforma Web Responsiva (PWA) focada em **retirada presencial** no comércio | Aplicativo de delivery ou logística de entregas |
| Canal ágil para publicar **lotes excedentes** com janela de validade e coleta | Sistema ERP ou controle completo de estoque comercial |
| Aplicação **BFF (Backend-for-Frontend)** em Next.js + PostgreSQL/PostGIS | Aplicação com acesso direto de escrita do navegador ao banco |
| Agendamento e expiração temporal geridos no próprio PostgreSQL (`pg_cron` + fallback HTTP) | Infraestrutura dependente de filas externas como Redis na fase inicial |

---

## 🔄 Como funciona na prática

<div align="center">
  <img src="./docs/images/reaproveita-fluxo.jpg" alt="Fluxo em 4 etapas do Reaproveita: cadastro de lote, validação administrativa, reserva por proximidade e retirada presencial" width="100%" />
</div>

1. **Cadastro e Oferta:** Um comerciante (`DONOR`) cria sua conta, cadastra seu estabelecimento com CNPJ e geolocalização e, após aprovação, publica lotes de alimentos excedentes informando quantidade, validade e janela de retirada.
2. **Validação e Governança:** Um administrador (`ADMIN`) revisa e aprova estabelecimentos pendentes no console administrativo (ou rejeita com justificativa para que o doador corrija e reenvie), liberando a publicação de lotes apenas para cadastros validados (`RN02`).
3. **Descoberta e Reserva Atômica:** Um receptor (`RECEIVER`) busca ofertas no catálogo por texto, categoria, validade, disponibilidade e distância, e reserva a quantidade desejada sem risco de conflito simultâneo de estoque. Ao zerar o saldo, o lote é encerrado automaticamente.
4. **Retirada Presencial e Impacto Real:** O receptor apresenta seu código de reserva no estabelecimento e o doador confirma a retirada presencial (`COMPLETED`). Somente retiradas efetivamente confirmadas somam nos indicadores de impacto (`RN16`).

### Perfis de Acesso (RBAC Estrito — `RN14`)

| Perfil | Papel (`role`) | O que pode fazer na plataforma | Restrições de segurança |
| :--- | :---: | :--- | :--- |
| **Doador / Comerciante** | `DONOR` | Cadastrar/editar estabelecimento, corrigir e reenviar cadastros rejeitados, publicar/editar/inativar/encerrar lotes, filtrar reservas recebidas e confirmar retiradas presenciais. | Só gerencia estabelecimentos, lotes e retiradas vinculados à própria conta (`RN03`). |
| **Receptor / Beneficiário** | `RECEIVER` | Explorar catálogo público `/explorar`, filtrar por urgência e distância, visualizar detalhes, reservar frações de lotes, cancelar reservas ativas e acompanhar histórico. | Só visualiza e cancela as próprias reservas; não acessa painéis doadores ou administrativos. |
| **Administrador** | `ADMIN` | Aprovar, rejeitar ou suspender estabelecimentos com motivo auditado, promover/rebaixar administradores secundários, consultar usuários, ofertas, indicadores globais e trilha de auditoria. | Sessão exige assinatura HMAC-SHA256; não permite autocadastro em `/register`; **o Administrador Principal (`is_primary_admin`) nunca pode ser rebaixado**. |

---

## ✨ Funcionalidades Principais

- **🔐 Autenticação, Sessão Segura e RBAC (`RF01`, `RF03`, `RF04`, `RN14`)**
  - Senhas protegidas com `scrypt` + salt aleatório de 16 bytes e comparação em tempo constante (`timingSafeEqual`).
  - Sessões mantidas em cookies `HttpOnly`, `SameSite=Lax` (e `Secure` em produção), com assinatura HMAC-SHA256 para sessões administrativas (`ADMIN`) e redirecionamento automático para `/painel/admin` no login.
  - Middleware de borda + guardas de servidor (`requireAuth`, `requireRole`, `requireEstablishmentOwnership`, `requireReservationOwnership`).

- **🏪 Fluxo Completo de Estabelecimentos e Moderação (`RF02`, `RN02`, `RN03`)**
  - Cadastro com validação algorítmica de CNPJ, máscaras de entrada e **geocodificação reversa** automática via OpenStreetMap Nominatim (`/api/geocoding/reverse`) + suporte à localização atual do navegador.
  - Console administrativo (`/painel/admin`) com filtros por status (`Todos`, `Pendentes`, `Aprovados`, `Rejeitados`, `Suspensos`), modal de **Detalhes**, e ações auditadas (**Aprovar**, **Rejeitar**, **Suspender**).
  - Feedback claro para o doador em caso de rejeição, permitindo editar os dados e reenviar para nova análise (`REJECTED` → `PENDING`).
  - Gestão de administradores na aba **Usuários** (promover `DONOR`/`RECEIVER` → `ADMIN` ou rebaixar administradores secundários) com proteção absoluta ao **Administrador Principal**.

- **🥖 Publicação, Gestão e Encerramento Automático de Lotes (`RF05`, `RN04`–`RN06`)**
  - Publicação permitida somente para estabelecimentos `APPROVED` (`RN02`), exigindo aceite sanitário obrigatório (`RN05`) e datas futuras (`RN04`).
  - Edição com controle de concorrência otimista (`revision`), inativação/encerramento manual e histórico completo em `food_batch_history`.
  - **Encerramento automático ao esgotar estoque:** quando a última unidade disponível é reservada (`availableQuantity === 0`), o lote muda automaticamente para `CLOSED` tanto na RPC SQL quanto no repositório em memória.

- **⏱️ Motor de Urgência, Busca e Proximidade Geoespacial (`RF06`–`RF08`, `RF14`, `RNF02`)**
  - Classificação automática de urgência com base no menor prazo entre validade e fim da janela de retirada:
    - `CRITICAL` (**Urgência máxima**: ≤ 2h)
    - `HIGH` (**Alta urgência**: ≤ 6h)
    - `MEDIUM` (**Urgência moderada**: ≤ 24h)
    - `LOW` (**Prazo confortável**: > 24h)
  - Filtros combinados por texto, categoria, preset/intervalo de validade, janela de retirada (`Retirar agora` / `Retirar hoje`), quantidade mínima e ordenação por distância (cálculo Haversine + índices PostGIS `GIST`).

- **📦 Reservas Atômicas, Cancelamento e Retirada Idempotente (`RF09`–`RF12`, `RN07`–`RN12`)**
  - **Reserva atômica (`reserve_food_batch`):** usa `pg_advisory_xact_lock` para idempotência por `(receiver_id, request_id)` e `SELECT ... FOR UPDATE` no lote para impedir venda/reserva além do saldo em requisições concorrentes (`RN08`).
  - **Cancelamento com estorno condicional (`cancel_food_batch_reservation`):** restitui automaticamente a quantidade ao lote caso ainda esteja `ACTIVE` e dentro dos prazos (`RN09`), bloqueando mutação em reservas já concluídas (`COMPLETED` — `RN10`).
  - **Confirmação de retirada presencial (`confirm_food_batch_pickup`):** valida posse do estabelecimento pelo doador, aceita reenvio seguro via `requestId` (`idempotent_replay`) e impede baixa duplicada (`409` — `RN11`, `RN12`).

- **⏳ Expiração Automática & Painéis de Impacto (`RF13`, `RF15`, `RN13`, `RN15`, `RN16`)**
  - Rotina SQL `expire_overdue_food_batches` executada por job `pg_cron` (1 em 1 minuto) + endpoint HTTP fallback `POST /api/food-batches/expire` protegido por `CRON_SECRET`.
  - Dashboards exclusivos para Doador (`/api/donor/dashboard`), Receptor (`/painel/receptor`) e Administrador (`/painel/admin`), contabilizando alimentos resgatados estritamente pelas retiradas concluídas (`COMPLETED`).

---

## 🏗️ Arquitetura e Decisões de Engenharia

O projeto segue o padrão **BFF (Backend-for-Frontend)** dentro do **Next.js 14 App Router**:

1. **Zero escrita direta do navegador no banco:** componentes client-side nunca chamam `INSERT`/`UPDATE`/`DELETE` diretamente no Supabase; toda mutação passa por Route Handlers ou Server Actions protegidos por RBAC e validados com **Zod**.
2. **Isolamento de segredos:** `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` e `CRON_SECRET` existem apenas no servidor (sem prefixo `NEXT_PUBLIC_`).
3. **Concorrência e consistência no PostgreSQL:** operações críticas (reserva de estoque, cancelamento com estorno, confirmação de retirada, moderação administrativa e troca de perfil admin) rodam em **funções PL/pgSQL transacionais** com lock de linha (`FOR UPDATE`).
4. **Modo Dual de Persistência (Zero-config Local ↔ Produção Supabase):** quando as credenciais do Supabase não estão preenchidas no `.env.local`, os repositórios operam automaticamente com stores **In-Memory**, permitindo desenvolver, testar e demonstrar toda a aplicação localmente sem provisionar infraestrutura externa.

### 1. Visão Geral da Arquitetura (BFF + Supabase)

```mermaid
flowchart TB
    Browser["Navegador / PWA (React 18 + Tailwind CSS)"]

    subgraph NextServer["Next.js 14 App Router (BFF & Server Components)"]
        Middleware["src/middleware.ts\nProteção de rotas e RBAC"]
        Routes["Route Handlers & Server Actions\nValidação Zod + Guardas RN03/RN14"]
        Services["Camada de Domínio (src/services/*)\nUrgência, Haversine, Auth & Regras"]
        Repos["Camada de Repositórios (src/repositories/*)\nModo Supabase ou Modo In-Memory"]
    end

    subgraph Supabase["Supabase (Infraestrutura Gerenciada)"]
        Auth["Supabase Auth"]
        PG["PostgreSQL 15+ & PostGIS\nÍndices GIST/B-Tree, Triggers & RPCs PL/pgSQL"]
        Cron["pg_cron (A cada 1 min)\nExpiração automática de lotes"]
    end

    Nominatim["OpenStreetMap Nominatim\nGeocodificação reversa (/api/geocoding/reverse)"]

    Browser -->|"HTTPS + Cookie HttpOnly"| Middleware
    Middleware --> Routes
    Routes --> Services
    Services --> Repos
    Repos -->|"service_role (Server-only)"| PG
    Repos -.-> Auth
    Cron -->|"expire_overdue_food_batches()"| PG
    Routes -.->|"Consulta endereço por lat/lng"| Nominatim
```

### 2. Fluxo Transacional de Reserva, Encerramento Automático e Retirada

```mermaid
sequenceDiagram
    actor R as Receptor (RECEIVER)
    participant API as POST /api/receiver/reservations
    participant DB as PostgreSQL RPC (reserve_food_batch)
    actor D as Doador (DONOR)
    participant Pickup as POST /api/donor/reservations/[id]/confirm-pickup

    R->>API: Reserva Qtd (batchId, quantity, requestId)
    API->>DB: Executa RPC com lock de idempotência + FOR UPDATE
    alt Saldo suficiente e lote ACTIVE no prazo
        DB->>DB: Abate estoque e altera status para CLOSED se saldo chegar a 0
        DB-->>API: Retorna reserva ACTIVE (HTTP 201)
        API-->>R: Código da reserva gerado para retirada presencial
    else Estoque insuficiente, expirado ou CLOSED
        DB-->>API: Exceção de regra de negócio
        API-->>R: HTTP 409 (BATCH_UNAVAILABLE / BATCH_EXPIRED)
    end

    Note over R,D: Retirada presencial no estabelecimento
    D->>Pickup: Confirma entrega (reservationId, requestId)
    Pickup->>DB: confirm_food_batch_pickup() valida dono (RN03) e status ACTIVE
    DB-->>Pickup: Marca COMPLETED + grava food_batch_reservation_history
    Pickup-->>D: HTTP 200 (impacto contabilizado pela RN16)
```

### 3. Máquina de Estados (Estabelecimento & Lote)

```mermaid
stateDiagram-v2
    state "Estabelecimento (RN02)" as Est {
        [*] --> PENDING: Cadastro pelo Doador
        PENDING --> APPROVED: Admin aprova
        PENDING --> REJECTED: Admin rejeita com justificativa
        REJECTED --> PENDING: Doador corrige e reenvia
        APPROVED --> SUSPENDED: Admin suspende com motivo
        SUSPENDED --> APPROVED: Admin reativa
    }

    state "Lote de Alimentos (RF05 / RF13)" as Batch {
        [*] --> ACTIVE: Publicação (exige Estabelecimento APPROVED)
        ACTIVE --> INACTIVE: Doador inativa manualmente
        ACTIVE --> CLOSED: Doador encerra OU estoque chega a 0
        INACTIVE --> CLOSED: Doador encerra definitivamente
        ACTIVE --> EXPIRED: Validade / coleta vencida (pg_cron ou sweep)
        INACTIVE --> EXPIRED: Validade / coleta vencida (pg_cron ou sweep)
    }
```

### 4. Modelo de Dados Relacional e Auditoria (`PostgreSQL 15+`)

```mermaid
erDiagram
    users ||--o{ establishments : "possui (owner_id)"
    users ||--o{ food_batches : "publica (published_by)"
    users ||--o{ food_batch_reservations : "reserva (receiver_id)"
    users ||--o{ admin_moderation_audit : "modera (actor_id)"
    users ||--o{ admin_role_audit : "altera papel (actor_id / target_user_id)"

    establishments ||--o{ food_batches : "oferta (establishment_id)"
    establishments ||--o{ admin_moderation_audit : "auditado em"

    food_batches ||--o{ food_batch_history : "versionado em"
    food_batches ||--o{ food_batch_reservations : "recebe"

    food_batch_reservations ||--o{ food_batch_reservation_history : "registrada em"

    users {
        uuid id PK
        varchar name
        varchar email UK
        user_role role "DONOR | RECEIVER | ADMIN"
        boolean is_active
        boolean is_primary_admin
    }

    establishments {
        uuid id PK
        uuid owner_id FK
        varchar cnpj UK
        geometry location "Point 4326 (GIST)"
        establishment_status status "PENDING | APPROVED | REJECTED | SUSPENDED"
        text review_notes
        timestamptz reviewed_at
    }

    food_batches {
        uuid id PK
        uuid establishment_id FK
        uuid published_by FK
        integer available_quantity
        timestamptz expires_at
        timestamptz pickup_ends_at
        text status "ACTIVE | INACTIVE | CLOSED | EXPIRED"
        integer revision
    }

    food_batch_reservations {
        uuid id PK
        uuid batch_id FK
        uuid receiver_id FK
        uuid request_id "Idempotência"
        integer quantity
        text status "ACTIVE | CANCELLED | COMPLETED"
    }
```

---

## 🛠️ Stack Tecnológica

| Camada / Domínio | Tecnologia | Versão / Detalhe | Papel no Projeto |
| :--- | :--- | :--- | :--- |
| **Framework & BFF** | Next.js (App Router) + React | `^14.2.24` / `^18.3.1` | Renderização híbrida (SSR + Client Components), rotas BFF e Middleware. |
| **Linguagem** | TypeScript | `^5.9.3` | Tipagem estática ponta a ponta entre UI, serviços, repositórios e APIs. |
| **Estilização & Ícones** | Tailwind CSS + Lucide React | `^3.4.17` / `^0.475.0` | Design responsivo mobile-first e iconografia consistente. |
| **Validação de Contratos** | Zod | `^3.24.2` | Validação estrita de payloads HTTP, query params, datas e regras de domínio. |
| **Banco de Dados** | PostgreSQL 15+ (Supabase) | `@supabase/supabase-js ^2.49.1` | Persistência relacional ACID, constraints, triggers e RPCs transacionais. |
| **Sessão SSR** | `@supabase/ssr` + HMAC-SHA256 | `^0.5.2` | Gestão segura de cookies `HttpOnly`, `SameSite=Lax` e prova criptográfica admin. |
| **Geolocalização** | PostGIS + Haversine + Nominatim | `GEOMETRY(Point, 4326)` | Índice espacial `GIST`, cálculo de distância e preenchimento reverso por CEP/rua. |
| **Expiração Agendada** | `pg_cron` (PostgreSQL) | Execução a cada 1 min | Varredura automática de lotes vencidos + rota fallback `POST /api/food-batches/expire`. |
| **Qualidade & Testes** | Vitest + Testing Library + jsdom | `^3.0.6` / `^16.2.0` | Testes unitários, de componentes React, integração de rotas e contratos SQL. |
| **Runtime & Container** | Node.js LTS + Docker | Node `20` (`.nvmrc`) | Padronização de ambiente local e via `docker compose`. |

---

## 📜 Regras de Negócio Mapeadas (`RN01`–`RN16`)

| Código | Regra de Negócio | Como foi garantida no código |
| :---: | :--- | :--- |
| **RN01** | E-mail único por usuário (case-insensitive) | Índice `LOWER(btrim(email))` no Postgres + validação em `user.repository.ts` (`DuplicateEmailError`). |
| **RN02** | Apenas estabelecimentos `APPROVED` podem publicar ofertas | Guarda `requireApprovedEstablishmentForPublication` + console de aprovação no `/painel/admin`. |
| **RN03** | Doador só gerencia estabelecimentos e lotes próprios | `requireEstablishmentOwnership` nos endpoints + checagem de `owner_id` nas RPCs. |
| **RN04** | Bloquear lote publicado com validade no passado | Validação `.superRefine` no `publishFoodBatchSchema` (Zod) + `CHECK` e verificação no servidor. |
| **RN05** | Termo de responsabilidade sanitária obrigatório | Campo `fitForConsumption: z.literal(true)` exigido na publicação e na listagem ativa. |
| **RN06** | Estoque nunca pode ficar negativo | `CHECK (available_quantity >= 0)` no banco + transação atômica na reserva. |
| **RN07** | Só reservar com saldo suficiente e prazo vigente | Checagem de `status = 'ACTIVE'`, `expires_at`, `pickup_ends_at` e `available_quantity >= qty` em `reserve_food_batch`. |
| **RN08** | Impedir race conditions em reservas simultâneas | `SELECT ... FOR UPDATE` no lote + `pg_advisory_xact_lock` no Postgres; execução síncrona sem `await` intermediário em memória. |
| **RN09** | Cancelamento válido devolve saldo ao lote vigente | `cancel_food_batch_reservation` restitui `available_quantity` apenas se o lote seguir válido e no prazo. |
| **RN10** | Reserva `COMPLETED` é imutável | Trigger `enforce_reservation_status_transition` + bloqueio HTTP `409 RESERVATION_COMPLETED`. |
| **RN11** | Só reservas `ACTIVE` e dentro do prazo permitem retirada | Validação de validade, janela de coleta e aptidão em `confirm_food_batch_pickup`. |
| **RN12** | Retirada presencial idempotente (sem baixa dupla) | Atualização condicional `WHERE status = 'ACTIVE'` + chave `pickup_confirmation_request_id`. |
| **RN13** | Lotes expirados bloqueiam reservas e somem do catálogo | `pg_cron` (`expire_overdue_food_batches`), `expireOverdueFoodBatchesInMemory` e filtro de runtime. |
| **RN14** | RBAC estrito entre `DONOR`, `RECEIVER` e `ADMIN` | `src/middleware.ts` + `requireRole(...)` em todas as APIs e páginas protegidas. |
| **RN15** | Trilha de auditoria completa | `food_batch_history`, `food_batch_reservation_history`, `admin_moderation_audit` e `admin_role_audit`. |
| **RN16** | Impacto conta somente retiradas confirmadas | Queries de dashboard somam estritamente reservas com `status = 'COMPLETED'`. |

---

## 📁 Estrutura do Projeto

```text
reaproveita/
├── agent/
│   └── rules/contex.md             # Especificação arquitetural e regras de negócio (RN01–RN16)
├── docs/
│   ├── images/                     # Ilustrações do README (banner e fluxo em 4 etapas)
│   ├── documentacao-reaproveita.pdf
│   └── Docs - Decisão Arquitetural e Especificação da Stack Técnica — Projeto Reaproveita.pdf
├── scripts/
│   └── seed-admin.mjs              # CLI segura para criar/promover o Administrador Principal no Supabase
├── supabase/
│   └── migrations/                 # 15 migrations SQL incrementais (schema, PostGIS, RPCs, pg_cron e auditoria)
├── src/
│   ├── actions/                    # Server Actions (ex.: logout)
│   ├── app/                        # Rotas App Router (Páginas SSR + Endpoints BFF)
│   │   ├── (públicas)/             # /, /explorar, /lotes/[id], /login, /register
│   │   ├── painel/                 # /painel/doador/*, /painel/receptor, /painel/admin
│   │   └── api/                    # /api/admin/*, /api/donor/*, /api/receiver/*, /api/geocoding/*, /api/food-batches/*
│   ├── components/                 # Componentes React organizados por domínio (admin, auth, donor, establishments, food-batches, reservations)
│   ├── lib/                        # Autenticação, RBAC, assinatura HMAC admin, scrypt password, máscaras e cliente Supabase
│   ├── repositories/               # Implementações Supabase e In-Memory (users, establishments, food-batches, admin)
│   ├── schemas/                    # Contratos Zod para entrada de APIs e formulários
│   ├── services/                   # Regras de negócio (urgência, catálogo, distância, validação de publicação, reservas)
│   ├── types/                      # Tipagens TypeScript compartilhadas
│   ├── middleware.ts               # Proteção de rotas privadas e redirecionamento por perfil
│   └── __tests__/                  # Suítes unitárias, de componentes e integração (Vitest + Testing Library)
├── .env.example                    # Modelo comentado de variáveis de ambiente
├── docker-compose.yml              # Subida rápida do ambiente Next.js em container Node 20
└── package.json                    # Dependências e scripts (dev, build, test, admin:seed)
```

---

## 🖥️ Mapa de Telas e Exemplos de API

### Principais Rotas de Interface

| Rota | Acesso | Finalidade |
| :--- | :--- | :--- |
| `/` | Público / Logado | Landing page institucional (deslogado) ou Hub de ferramentas por papel (`DONOR`, `RECEIVER`, `ADMIN`). |
| `/explorar` | Público / Receptor | Catálogo de ofertas ativas ordenadas por urgência/proximidade, com filtros avançados. |
| `/lotes/[id]` | Público / Receptor | Detalhes completos do lote, endereço do estabelecimento, selo de urgência e reserva imediata. |
| `/login` e `/register` | Público | Autenticação (`ADMIN` vai direto para `/painel/admin`) e cadastro (`DONOR` ou `RECEIVER`). |
| `/perfil` | Autenticado | Visualização e edição do nome/telefone do usuário logado. |
| `/painel/doador` | `DONOR` | Painel de impacto do doador, gestão de estabelecimentos e atalhos para ofertas e reservas. |
| `/painel/doador/estabelecimentos/novo` & `[id]` | `DONOR` | Cadastro de estabelecimento com geolocalização e correção/reenvio após rejeição. |
| `/painel/doador/lotes` & `/lotes/novo` | `DONOR` | Publicação de lotes (bloqueada até aprovação do estabelecimento), edição, inativação e encerramento. |
| `/painel/doador/reservas` | `DONOR` | Lista de reservas recebidas com busca, filtros e botão de confirmação de retirada presencial. |
| `/painel/receptor` | `RECEIVER` | Reservas ativas (com código de coleta e cancelamento) + histórico de resgates. |
| `/painel/admin` | `ADMIN` | Aprovação/rejeição/suspensão de estabelecimentos, gestão de administradores, auditoria e métricas globais. |

### Exemplos de Chamadas à API BFF

<details>
<summary><strong>1. Publicar lote de alimentos (<code>POST /food-batches</code> — perfil <code>DONOR</code> com estabelecimento aprovado)</strong></summary>

```json
{
  "establishmentId": "7f3c9d12-8b45-4c21-9e10-123456789abc",
  "name": "Cesta de Pães Artesanais",
  "category": "Pães e produtos de padaria",
  "description": "Pães franceses e integrais produzidos hoje em perfeito estado.",
  "availableQuantity": 12,
  "expiresAt": "2026-12-01T22:00:00-03:00",
  "pickupStartsAt": "2026-12-01T17:00:00-03:00",
  "pickupEndsAt": "2026-12-01T21:00:00-03:00",
  "storageConditions": "Manter em embalagem fechada, local seco e arejado.",
  "fitForConsumption": true
}
```

</details>

<details>
<summary><strong>2. Reservar unidades de um lote (<code>POST /api/receiver/reservations</code> — perfil <code>RECEIVER</code>)</strong></summary>

```json
{
  "batchId": "a1b2c3d4-1111-4222-8333-444455556666",
  "quantity": 2,
  "requestId": "550e8400-e29b-41d4-a716-446655440000"
}
```

> Ao zerar a última unidade disponível do lote (`availableQuantity === 0`), o backend encerra o lote automaticamente (`status: "CLOSED"`).

</details>

<details>
<summary><strong>3. Aprovar ou rejeitar estabelecimento (<code>POST /api/admin/operations</code> — perfil <code>ADMIN</code>)</strong></summary>

```json
{
  "establishmentId": "7f3c9d12-8b45-4c21-9e10-123456789abc",
  "action": "APPROVE_ESTABLISHMENT",
  "previousStatus": "PENDING",
  "reason": "CNPJ e endereço conferidos pela equipe."
}
```

> Valores aceitos para `action`: `APPROVE_ESTABLISHMENT`, `REJECT_ESTABLISHMENT` e `SUSPEND_ESTABLISHMENT`.

</details>

<details>
<summary><strong>4. Promover usuário a administrador ou rebaixar ADM secundário (<code>PATCH /api/admin/users/[id]/role</code>)</strong></summary>

```json
{
  "role": "ADMIN",
  "reason": "Delegação para validação de novos estabelecimentos."
}
```

> Tentativas de rebaixar o administrador principal (`is_primary_admin = true`) ou realizar auto-rebaixamento retornam `HTTP 403 Forbidden`.

</details>

---

## 🚀 Como Executar Localmente

### Pré-requisitos

- **Node.js `20` LTS** (especificado em [`.nvmrc`](./.nvmrc)) e **npm `9+`**; **ou**
- **Docker + Docker Compose** (opcional, zero dependências locais).

---

### Opção A — Modo Rápido em Memória (Sem configurar Supabase)

Ideal para explorar a interface, cadastrar usuários e testar todo o fluxo sem banco externo:

```bash
# 1. Selecionar Node 20 LTS (caso utilize NVM)
nvm use

# 2. Instalar dependências respeitando o package-lock.json
npm install

# 3. Criar arquivo de ambiente local
cp .env.example .env.local
```

Se quiser habilitar um administrador principal local em memória e/ou aprovação automática de estabelecimentos para testes rápidos, adicione ao `.env.local`:

```env
DEV_ADMIN_EMAIL=admin@reaproveita.com
DEV_ADMIN_PASSWORD=SuaSenhaForte123
# Opcional: define true se quiser pular a etapa manual de aprovação no modo local
DEV_APPROVE_LOCAL_ESTABLISHMENTS=false
```

Inicie o servidor:

```bash
npm run dev
```

Acesse **`http://localhost:3000`** no navegador.

---

### Opção B — Modo Completo com Supabase (PostgreSQL 15+ e PostGIS)

1. Crie um projeto no [Supabase](https://supabase.com/), copie `.env.example` para `.env.local` e preencha:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-anon-key
   SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key-server-only
   SESSION_SECRET=uma-chave-secreta-longa-para-sessoes-admin
   ```
2. Aplique no **SQL Editor** do Supabase (ou via Supabase CLI) as migrations da pasta [`supabase/migrations/`](./supabase/migrations/) na ordem cronológica:
   1. `20261106000001_create_users_profiles_schema.sql` — usuários, papéis `DONOR`/`RECEIVER`/`ADMIN` e unicidade de e-mail
   2. `20261109000001_create_establishments_schema.sql` — estabelecimentos, PostGIS `GEOMETRY(Point, 4326)` e índice `GIST`
   3. `20261110000001_create_food_batches.sql` — lotes de alimentos e regras de integridade
   4. `20261110000002_manage_food_batches.sql` — estados, `revision` e `food_batch_history`
   5. `20261119000001_index_active_food_batches.sql` — índice parcial para ofertas ativas
   6. `20261119000002_food_batch_expiration_routine.sql` — função `expire_overdue_food_batches`
   7. `20261119000003_configure_pg_cron_expiration.sql` — agendamento `pg_cron` (1 em 1 minuto)
   8. `20261122000001_create_food_batch_reservations.sql` — reservas e RPC atômica `reserve_food_batch`
   9. `20261122000002_reservation_cancellation_and_history.sql` — estorno atômico e histórico de reservas
   10. `20261122000003_index_donor_food_batch_reservations.sql` — índices para fila do doador
   11. `20261122000004_reservation_pickup_confirmation.sql` — confirmação idempotente de retirada
   12. `20261129000001_create_admin_dashboard_metrics.sql` — métricas globais administrativas
   13. `20261129000002_admin_establishment_moderation.sql` — auditoria de moderação e bloqueio de estabelecimentos suspensos
   14. `20261130000001_admin_establishment_review_workflow.sql` — rejeição/reenvio, administrador principal e auditoria de papéis
   15. `20261130000002_auto_close_depleted_food_batch.sql` — encerramento automático (`CLOSED`) ao zerar estoque
3. Crie o **Administrador Principal** pelo script CLI [`scripts/seed-admin.mjs`](./scripts/seed-admin.mjs):
   ```bash
   npm run admin:seed -- --email=admin@reaproveita.com --password=SuaSenhaForte123 --name="Administrador Principal"
   ```
4. Suba o servidor com `npm run dev`, entre em `/login` com a conta criada e aprove os estabelecimentos pendentes em `/painel/admin`.

---

### Opção C — Docker / Docker Compose

```bash
# Subir o servidor em modo desenvolvimento (porta 3000)
docker compose up --build

# Rodar a suíte de testes dentro do container
docker compose run --rm app npm test
```

---

## ⚙️ Variáveis de Ambiente

Todas as variáveis estão documentadas em [`.env.example`](./.env.example):

| Variável | Obrigatória? | Escopo | Descrição |
| :--- | :---: | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Produção | Público | URL do projeto Supabase (se ausente, usa modo In-Memory local). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Produção | Público | Chave pública `anon` do Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Produção | **Servidor** | Chave administrativa usada exclusivamente no BFF/migrations CLI. Nunca expor no cliente. |
| `SESSION_SECRET` | Recomendada | **Servidor** | Segredo HMAC-SHA256 para assinar sessões administrativas entre instâncias. |
| `NEXT_PUBLIC_APP_URL` | Não | Público | URL base da aplicação (padrão: `http://localhost:3000`). |
| `NOMINATIM_BASE_URL` | Não | **Servidor** | Endpoint de geocodificação reversa (padrão: `https://nominatim.openstreetmap.org`). |
| `NOMINATIM_CONTACT_EMAIL` | Não | **Servidor** | E-mail enviado no header `User-Agent` ao Nominatim. |
| `DEV_APPROVE_LOCAL_ESTABLISHMENTS` | Não | Dev local | Se `true` em `development` sem Supabase, aprova novos estabelecimentos automaticamente. |
| `DEV_ADMIN_EMAIL` / `DEV_ADMIN_PASSWORD` | Não | Dev local | Cria um administrador principal em memória ao rodar em `development` sem Supabase. |
| `CRON_SECRET` | Não | **Servidor** | Segredo `Authorization: Bearer` opcional para proteger `POST /api/food-batches/expire`. |

---

## 🧪 Testes Automatizados e Qualidade

A base conta com suíte automatizada abrangente cobrindo **40 arquivos de teste e 225 casos** (regras unitárias, componentes UI com Testing Library, fluxos completos de rotas BFF e contratos das migrations SQL):

```bash
# Executar toda a suíte uma vez
npm test

# Modo interativo (watch)
npm run test:watch

# Relatório de cobertura
npm run test:coverage

# Build de produção e checagem de tipos do Next.js
npm run build
```

---

## 📚 Documentação Complementar e Licença

- **[`agent/rules/contex.md`](./agent/rules/contex.md)** — Documento mestre com requisitos funcionais/não funcionais, diretrizes de engenharia e mapeamento técnico.
- **[`docs/documentacao-reaproveita.pdf`](./docs/documentacao-reaproveita.pdf)** — Documentação acadêmica e funcional do projeto.
- **[`docs/Docs - Decisão Arquitetural e Especificação da Stack Técnica — Projeto Reaproveita.pdf`](./docs/Docs%20-%20Decis%C3%A3o%20Arquitetural%20e%20Especifica%C3%A7%C3%A3o%20da%20Stack%20T%C3%A9cnica%20%E2%80%94%20Projeto%20Reaproveita.pdf)** — Justificativa arquitetural e especificação da stack.
- Distribuído sob a licença **MIT** — veja [`LICENSE`](./LICENSE).
