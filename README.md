<div align="center">

# TodoKanban — Gestión Visual de Proyectos Kanban

**Aplicación web full-stack inspirada en Trello (clon funcional y experiencia SaaS propia), construida end-to-end mediante orquestación multi-agente con un Agente propio desarrollado a medida.**

[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0F172A)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Redux Toolkit](https://img.shields.io/badge/Redux_Toolkit-2.7-764ABC?style=for-the-badge&logo=redux&logoColor=white)](https://redux-toolkit.js.org/)
[![Sass](https://img.shields.io/badge/Sass-SCSS-CC6699?style=for-the-badge&logo=sass&logoColor=white)](https://sass-lang.com/)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5.1-0F172A?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![MySQL](https://img.shields.io/badge/MySQL-3306-4479A1?style=for-the-badge&logo=mysql&logoColor=white)](https://www.mysql.com/)
[![Zod](https://img.shields.io/badge/Zod-4.6-3E67B1?style=for-the-badge&logo=zod&logoColor=white)](https://zod.dev/)
[![Vitest](https://img.shields.io/badge/Vitest-3.1-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Agent](https://img.shields.io/badge/Agent-Multi--Agente-4F46E5?style=for-the-badge)](#desarrollo-con-agent)

**Repositorio de la aplicación:** https://github.com/TeoST09/todo  
**Landing page SEO conectada:** https://github.com/TeoST09/todo-landing

</div>

---

## Introducción

**TodoKanban** es una plataforma de gestión de proyectos basada en metodología Kanban, concebida como un **clon funcional de Trello**. Organiza el trabajo mediante espacios de trabajo (*workspaces*), tableros, listas y tarjetas con colaboración en tiempo real, vistas múltiples, bandeja de entrada personal, planificador diario y automatizaciones configurables mediante reglas manuales.

El proyecto fue planificado, implementado y auditado mediante **Agent** (un orquestador con subagentes especializados desarrollado a medida) en 14 alcances incrementales (`scope-01` a `scope-14`), con controles de calidad automáticos (`Quality Gate`), auditoría **QA** y revisión **Infra / Seguridad** antes de cada commit.

---

## Vista previa de la aplicación

| Recorrido inicial de onboarding y tablero de ejemplo | Pantalla de inicio y espacios de trabajo |
| :---: | :---: |
| ![Onboarding TodoKanban](front/preview/1.png) | ![Inicio TodoKanban](front/preview/2.png) |
| **Tablero Kanban con Bandeja de entrada simultánea** | **Gestión de miembros, invitaciones y roles** |
| ![Tablero y Bandeja](front/preview/3.png) | ![Miembros del espacio de trabajo](front/preview/4.png) |

---

## Principios del proyecto

- **Cero inteligencia artificial interna:** sin asistentes ni agentes autónomos dentro de la aplicación.
- **Automatizaciones 100% manuales:** reglas, disparadores, condiciones, acciones y botones configurados por el usuario.
- **Operación autocontenida:** sin integraciones externas (Gmail, calendarios externos, Slack, Teams, Siri o APIs de terceros). Fondos, stickers, plantillas, vistas y mapa operan dentro de la app.
- **Seguridad en servidor:** validación estricta con Zod, permisos anti-IDOR en backend y cero menciones del stack técnico al usuario final.
- **Interfaz accesible:** tema claro, oscuro y automático del sistema, bilingüe (**ES** / **EN**) y atajos de teclado completos.

---

## Funcionalidades principales

- **Navegación y Workspaces:** barra superior con buscador global, menú Crear, notificaciones y novedades; barra lateral con workspaces y favoritos; invitaciones por correo o enlace, roles, Board Collections (Premium+) y cierre/reapertura de tableros.
- **Tableros y Listas:** visibilidad (`Privado`, `Workspace`, `Público` solo lectura), fondos (colores, gradientes, galería e imagen propia), etiquetas, elementos archivados restaurables, listas fijables/colapsables, límite WIP, paleta de 10 colores (Premium) y ordenación por múltiples criterios.
- **Tarjetas y Tipos:** descripción enriquecida, fechas con recordatorios, adjuntos, checklists avanzadas (con responsable y fecha), comentarios con `@menciones` y reacciones, portadas, stickers, Custom Fields (Standard+), ubicación, votos, **Link cards**, **Mirror cards** (planes de pago) y **Tarjetas plantilla**.
- **Atajos y Edición rápida:** menú contextual con lápiz, edición rápida (`E`), atajos (`N`, `T`, `L`, `D`, `V`, `C`, `S`, `-`, `B`, `Enter`, `/`, `?`) y deshacer/rehacer (`Z` / `Shift + Z`).
- **Vistas múltiples (Premium) y Workspace:** además de **Kanban**, incluye **Timeline**, **Calendar** (drag & drop), **Table**, **Dashboard** y **Map**, junto con vistas consolidadas de workspace.
- **Inbox y Planner:** bandeja personal independiente y planificador diario/semanal con bloques de *focus time* acoplables en paneles redimensionables junto al tablero.
- **Colaboración en tiempo real:** sincronización instantánea con Socket.IO, indicador de presencia y aviso de edición concurrente sin pérdida de cambios.
- **Planes simulados, Administración y Offline:** **Free**, **Standard**, **Premium** y **Enterprise** con cuotas por workspace; panel `/admin` con gestión global y auditoría; exportación/importación **JSON/CSV**, impresión limpia y caché local de solo lectura sin conexión.

---

## Estructura del monorepo

```text
todo-kanban/
├── back/                           # API REST, Socket.IO, reglas y MySQL
│   ├── resources/json/             # Catálogos internos (fondos, stickers, plantillas, novedades)
│   ├── src/                        # config, db/migrations, middleware, realtime, routes, services, types, utils
│   ├── tests/                      # 20 suites Vitest (116 pruebas)
│   ├── .env.example
│   └── package.json
└── front/                          # React 19 + Vite + TypeScript + Redux Toolkit + Sass
    ├── preview/                    # Capturas usadas en este README
    ├── src/                        # components, realtime, resources, store, types, utils, views
    ├── tests/                      # 12 suites Vitest + Testing Library (74 pruebas)
    ├── .env.example
    └── package.json
```

---

## Desarrollo con Agent

El repositorio se construyó mediante **Agent** (un Agente propio desarrollado a medida) coordinando roles especializados:

- **`designer`**: identidad visual, paleta claro/oscuro, tipografía y logotipo.
- **`dev`**: implementación full-stack de `scope-01` a `scope-14` con instancias limpias.
- **`qa` e `infra`**: auditoría de calidad, pruebas unitarias, rendimiento SQL y seguridad antes de cada commit.
- **`dev-seo`**: landing pública conectada en [TeoST09/todo-landing](https://github.com/TeoST09/todo-landing).

---

## Instalación en local

### Requisitos
- **Node.js 20+** (probado en Node 22) y **npm**
- **MySQL 8+** en `127.0.0.1:3306`

### 1. Clonar y crear base de datos

```powershell
git clone https://github.com/TeoST09/todo.git
cd todo
```

```sql
CREATE DATABASE IF NOT EXISTS todokanban CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. Variables de entorno

Copia `back/.env.example` a `back/.env` y `front/.env.example` a `front/.env`:

```env
# back/.env
APP_ENV=dev
PORT=4000
CORS_ORIGIN=http://localhost:5173
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=tu_password_mysql
DB_NAME=todokanban
JWT_SECRET=cambia_este_secreto_dev_de_al_menos_16_caracteres
UPLOAD_DIR=uploads
SEED_ADMIN_EMAIL=admin@todokanban.local
SEED_ADMIN_PASSWORD=tu_clave_admin_local
```

```env
# front/.env
VITE_APP_ENV=dev
VITE_API_URL=http://localhost:4000/api
VITE_SOCKET_URL=http://localhost:4000
VITE_GOOGLE_CLIENT_ID=
```

### 3. Ejecutar Backend y Frontend

```powershell
# Terminal 1 — Backend (http://localhost:4000)
cd back
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

```powershell
# Terminal 2 — Frontend (http://localhost:5173)
cd front
npm install
npm run dev
```
