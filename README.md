<div align="center">

# TodoKanban — Gestión Visual de Proyectos Kanban

**Aplicación web full-stack inspirada en Trello (clon funcional y experiencia SaaS propia), construida end-to-end mediante orquestación multi-agente con un Agente desarrollado por uno mismo.**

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
[![Multi-Agent Orchestrator](https://img.shields.io/badge/Agent-Multi--Agente-4F46E5?style=for-the-badge)](#desarrollo-con-orquestador-multi-agente)

**Repositorio de la aplicación:** https://github.com/TeoST09/todo  
**Landing page SEO conectada:** https://github.com/TeoST09/todo-landing

</div>

---

## Introducción

**TodoKanban** es una plataforma completa de gestión de proyectos basada en metodología Kanban, concebida como un **clon funcional y evolución propia de Trello**. Organiza el trabajo de equipos y usuarios individuales mediante espacios de trabajo (*workspaces*), tableros, listas y tarjetas interactivas, con colaboración en tiempo real, vistas múltiples, bandeja de entrada personal, planificador diario y automatizaciones configurables mediante reglas manuales.

Todo el proyecto fue planificado, implementado, auditado y validado mediante **un orquestador con subagentes especializados (`Agent`, desarrollado por uno mismo)**, dividiendo el trabajo en 14 alcances incrementales (`scope-01` a `scope-14`) con controles de calidad automáticos (`Quality Gate`), auditoría estricta de **QA** y revisión **Infra / FinOps / Seguridad** antes de cada commit.

---

## Vista previa de la aplicación

| Recorrido inicial de onboarding y tablero de ejemplo | Pantalla de inicio y espacios de trabajo |
| :---: | :---: |
| ![Onboarding TodoKanban](front/preview/1.png) | ![Inicio TodoKanban](front/preview/2.png) |
| **Tablero Kanban con Bandeja de entrada simultánea** | **Gestión de miembros, invitaciones y roles** |
| ![Tablero y Bandeja](front/preview/3.png) | ![Miembros del espacio de trabajo](front/preview/4.png) |

---

## Principios y restricciones de diseño del proyecto

TodoKanban se construyó respetando reglas estrictas de producto y privacidad:

1. **Cero inteligencia artificial interna**: no incluye asistentes inteligentes, generación automática con IA ni agentes autónomos dentro de la aplicación.
2. **Automatizaciones 100% manuales**: todas las automatizaciones operan exclusivamente mediante **reglas, disparadores, condiciones, acciones y botones** configurados manualmente por el usuario.
3. **Cero integraciones funcionales con servicios externos**: no conecta con buzones de Gmail, Google Calendar, Microsoft Calendar, Slack, Teams, Siri ni consume APIs externas (como GIPHY externo). Los stickers, galería de fondos, plantillas, vistas y mapa operan íntegramente dentro de la propia aplicación.
4. **Autenticación segura con opción de Google Sign-In**: acceso principal con correo y contraseña (`bcryptjs` + sesiones en servidor) y soporte opcional de inicio de sesión con Google validado en servidor. Los correos transaccionales utilizan SMTP configurable o una bandeja interna de desarrollo.
5. **Interfaz limpia y accesible**: diseño SaaS moderno en tema claro, oscuro y automático del sistema (sin modo para daltónicos tras ajuste de producto), soporte bilingüe (**Español** e **Inglés**), atajos de teclado completos y cero menciones del stack técnico en mensajes al usuario final.

---

## Funcionalidades implementadas (22 áreas cubiertas)

### 1. Pantalla de inicio y navegación
- **Barra superior fija**: logotipo hacia Inicio, buscador global instantáneo de tableros y tarjetas, menú **Crear** (nuevo tablero, nuevo espacio de trabajo o desde plantilla), panel de novedades, centro de notificaciones con contador de no leídas, ayuda (`?`, tour de bienvenida y centro de ayuda) y menú de usuario.
- **Barra lateral izquierda**: accesos directos a Tableros, Plantillas e Inicio, más sección desplegable de **Espacios de trabajo** ordenando primero los tableros marcados como favoritos.
- **Barra inferior dentro del tablero**: selector rápido de tablero anclable como columna lateral, acceso rápido con tecla `B`, conmutación de **Bandeja de entrada (Inbox)**, **Planificador (Planner)**, **Tablero** y **Vistas del espacio de trabajo** con paneles simultáneos redimensionables horizontalmente.
- **Miembros y configuración del espacio de trabajo**: listado de colaboradores, invitaciones por correo electrónico o enlace compartible con expiración, cambio de roles, remoción de miembros, visibilidad, permisos de creación de tableros y eliminación del espacio de trabajo.

### 2. Espacios de trabajo y tableros
- Agrupación de tableros por espacio de trabajo y **Board Collections** (planes Premium y Enterprise) para organizar por área, departamento o proyecto.
- Creación, cierre y reapertura desde *Ver todos los tableros cerrados*.
- Copia de tablero, lista o tarjeta eligiendo exactamente qué elementos conservar.
- Visibilidad **Privado**, **Espacio de trabajo** o **Público** (solo lectura con enlaces revocables).
- Fondos con colores sólidos, gradientes, galería interna de imágenes y subida de imagen propia.
- Favoritos con estrella, enlaces compartibles (a tablero, tarjeta, comentario o acción) e impresión limpia de tableros y tarjetas.

### 3. Encabezado y menú lateral del tablero (`L`)
- Encabezado con nombre editable en línea, estrella, visibilidad, selector de vista, Automatización, Filtro, Compartir y Menú.
- Menú lateral (tecla `L`): Acerca de este tablero, historial de actividad completo (con pestaña exclusiva de comentarios), **Elementos archivados** con botón *Enviar al tablero*, Configuración granular de permisos/portadas/votación, Cambiar fondo, Etiquetas (crear, renombrar, cambiar color), Stickers y Custom Fields, Automatización, Seguir (*watch*), Copiar tablero, Imprimir/Exportar/Compartir, Convertir en plantilla y Cerrar tablero.

### 4. Listas interactivas
- Encabezado editable, contador de tarjetas, colapsar/expandir persistido en el navegador y **límite WIP** con aviso visual al superarse.
- Pie de lista con *Añade una tarjeta* y creación directa desde plantilla.
- Menú *Enumerar acciones*: añadir tarjeta, copiar lista, mover lista (incluso hacia otro tablero), **fijar lista** al desplazar horizontalmente, seguir cambios de la lista, **paleta de 10 colores Premium** adaptados a tema claro y oscuro (+ *Quitar color*), atajos de automatización, ordenación (fecha de creación, nombre, fecha límite, votos o campos personalizados numéricos/fecha), mover/archivar todas las tarjetas y archivar, restaurar o eliminar permanentemente la lista.

### 5. Tarjetas: contenido completo y reverso (`URL propia`)
- Título y descripción enriquecida con guía de formato e inmunización frente a XSS.
- Fecha de inicio y fecha límite con recordatorios configurables (al vencer, minutos u horas antes, 1 o 2 días antes).
- Etiquetas, miembros asignados, adjuntos locales validados, separadores de tarjeta, opción *Mark as done* con confeti (desactivable al reducir movimiento) y votos.
- **Checklists avanzadas**: añadir, reordenar y borrar ítems con persona asignada y fecha límite propia integrados en *Mis ítems* y en la vista Calendario.
- **Comentarios** con menciones `@usuario` y reacciones con emoji en datos de comentario, además de portadas (color o imagen en tamaño normal o completo), biblioteca interna de stickers + stickers propios, **Custom Fields tipados** (texto, número, fecha, dropdown y checkbox en Standard+) y **ubicación geográfica** para la vista Mapa.
- Reverso de tarjeta en modal con URL propia (`/boards/:boardId/cards/:cardId`), barra de accesos rápidos bajo el título, menú de acciones (copiar, mover, espejo, plantilla, archivar, compartir, imprimir) y panel plegable de *Comentarios y actividad*.

### 6. Tipos de tarjetas, atajos y deshacer/rehacer
- **Link cards**: detección automática al pegar una URL en el título.
- **Mirror cards** (planes de pago): tarjeta sincronizada en varios tableros; archivar el origen conserva los espejos.
- **Tarjetas plantilla**: selección granular de checklists, miembros, adjuntos, etiquetas y stickers al instanciar.
- Menú rápido contextual con lápiz al pasar el cursor y edición rápida con **`E`**.
- Atajos completos configurables: `N` (nueva tarjeta), `T` (título), `L` (etiquetas / menú tablero), `D` (fecha), `V` (adjuntar), `C` (archivar), `S` (seguir), `-` (checklist), `Enter` (abrir), `/` (buscar), `?` (atajos), `B` (selector de tableros), **`Z`** (deshacer), **`Shift + Z`** (rehacer) y repetición de la última acción.

### 7. Búsqueda global y filtros
- Separación clara entre **filtrar en el tablero activo** (palabra clave, etiqueta, miembro, fecha, actividad reciente y *Solo mis tarjetas*) y **buscar en todos los tableros** desde `/search` con búsquedas guardadas.
- Vistas dedicadas para **Mis tarjetas** y **Mis ítems** de checklist asignados.

### 8. Vistas múltiples y de Workspace
- **Kanban** disponible en todos los planes.
- **Vistas Premium**: **Timeline**, **Calendar** (reprogramación drag & drop, creación/edición y visualización de ítems de checklist con fecha), **Table**, **Dashboard** (gráficas por lista, miembro, etiqueta y fecha límite) y **Map** (visualización interna de ubicaciones).
- **Vistas de Espacio de trabajo** multi-tablero, incluyendo calendario consolidado del workspace.

### 9. Motor de automatizaciones manuales
- Constructor interno por reglas: disparadores (movimiento, creación, fecha, cambio de atributo, **botones de tarjeta** y **botones de tablero**), condiciones y acciones encadenadas, además de reglas programadas diarias y semanales.
- Cuotas mensuales por plan (`250` en Free, `1.000` en Standard e ilimitadas en Premium/Enterprise) con pausa automática y notificación al alcanzar el límite.

### 10. Bandeja de entrada (Inbox) y Planificador (Planner)
- **Inbox personal** independiente de los tableros para capturar notas rápidas y moverlas o arrastrarlas a cualquier lista y tablero.
- **Planner** en vista diaria y semanal acoplado junto al tablero para crear bloques de *focus time*, vincular una o múltiples tarjetas sin modificar su `dueDate`, mostrar tarjetas con fecha límite asignadas o en tableros personales, marcarlas como completadas y filtrar por tablero. En plan Free funciona en modo solo lectura.

### 11. Panel de administrador (`/admin`)
- Gestión de usuarios (búsqueda, roles `user`/`admin`, activación y desactivación).
- Administración global de todos los espacios de trabajo y tableros Kanban.
- Cambio simulado de plan por workspace, estadísticas globales de uso y **registro de auditoría inmutable** de acciones administrativas.

### 12. Persistencia, perfil, notificaciones, historial, plantillas e importación/exportación
- **MySQL + `localStorage` acotado**: MySQL almacena todos los datos de negocio; `localStorage` guarda únicamente estado temporal de interfaz del usuario actual (tema, listas colapsadas/fijadas, vista, filtros, tableros recientes, borradores y caché offline) y se limpia por completo al cerrar sesión.
- **Configuración de perfil (`/settings`)**: datos personales, mi actividad, mis tarjetas, cambio y restablecimiento de contraseña, apariencia (tema, densidad cómoda/compacta, tamaño de texto y reducir movimiento), gestión individual de atajos, preferencias de notificaciones por canal/evento, sesiones activas con cierre remoto, exportación personal, eliminación de cuenta con confirmación y resumen del plan.
- **Notificaciones multicanal**: bandeja en app con filtro de no leídas, notificaciones nativas de escritorio, frecuencia de correo (*inmediata*, *resumen periódico* o *nunca*), seguimiento (*watch*) de tablero/lista/tarjeta y silenciado granular.
- **Historial y auditoría**: filtros por usuario, acción y fecha, enlaces compartibles a acciones concretas y deshacer acciones recientes.
- **Plantillas**: galería categorizada (*gestión de proyectos*, *marketing*, *ventas*, *desarrollo de software*, *educación* y *uso personal*), vista previa, conversión de tablero a plantilla ocultando comentarios/actividad y plantillas privadas/de workspace (Premium/Enterprise).
- **Importar y exportar**: exportación e importación validada en formatos **JSON** y **CSV**, además de vistas limpias de impresión (`@media print`) para tableros y tarjetas.

### 13. Colaboración en tiempo real, planes, rendimiento y modo sin conexión
- **Socket.IO en tiempo real**: sincronización instantánea entre sesiones, indicador de presencia de usuarios viendo el tablero y **detección de edición concurrente** sobre la misma tarjeta con aviso no destructivo sin pérdida de cambios.
- **Planes y cuotas simulados**: **Free** (`10` tableros/workspace, `10` colaboradores, `10 MB` por adjunto, `250` automatizaciones/mes), **Standard** (tableros ilimitados, `250 MB`, `1.000` automatizaciones/mes, Custom Fields y Mirror Cards), **Premium** (todas las vistas, colores de lista, Board Collections, plantillas privadas y automatizaciones ilimitadas) y **Enterprise** (controles organizacionales y administración ampliada). Al bajar de plan se conservan los datos en modo solo lectura.
- **Seguridad en servidor**: validación estricta con Zod, autorización anti-IDOR en cada endpoint, tableros públicos solo lectura con enlaces revocables y eliminación completa de cuenta.
- **Rendimiento y modo offline**: índices SQL compuestos, ventana progresiva en listas con más de 50 tarjetas (`content-visibility: auto`) y **caché local de solo lectura sin conexión** (máx. 5 tableros recientes, banner informativo y resincronización automática al recuperar conectividad).

---

## Arquitectura del monorepo

```text
todo-kanban/
├── back/                           # API REST, Socket.IO, reglas y MySQL
│   ├── resources/json/             # Catálogos internos (fondos, stickers, plantillas, novedades)
│   ├── src/
│   │   ├── config/                 # Carga y validación estricta de variables de entorno
│   │   ├── db/migrations/          # Pool MySQL, migraciones SQL e índices compuestos
│   │   ├── middleware/             # Autenticación JWT, roles, cuotas y manejo de errores
│   │   ├── realtime/               # Servidor Socket.IO (presencia, cambios y edición concurrente)
│   │   ├── routes/                 # Endpoints REST por dominio
│   │   ├── services/               # Lógica de negocio, permisos y motor de automatización
│   │   ├── types/                  # Contratos TypeScript centralizados
│   │   └── utils/                  # Seed de tablero de ejemplo, helpers CSV/JSON y sanitización
│   ├── tests/                      # 20 suites Vitest (116 pruebas)
│   ├── .env.example
│   └── package.json
│
└── front/                          # Aplicación web React + Vite + Redux Toolkit
    ├── preview/                    # Capturas de vista previa usadas en este README
    ├── src/
    │   ├── components/             # Módulos UI (General, Layout, Kanban, Cards, Views, Admin, Settings)
    │   ├── realtime/               # Cliente Socket.IO con resincronización inteligente
    │   ├── resources/              # Estilos SCSS modulares y diccionarios i18n (ES / EN)
    │   ├── store/                  # Store Redux Toolkit, thunks y slices
    │   ├── types/                  # Tipos e interfaces centralizadas
    │   ├── utils/                  # Cliente API, atajos, caché offline y almacenamiento acotado
    │   └── views/                  # Páginas principales (Auth, Home, Boards, Search, Templates, Settings, Admin)
    ├── tests/                      # 12 suites Vitest + Testing Library (74 pruebas)
    ├── .env.example
    └── package.json
```

---

## Desarrollo con orquestador multi-agente

El proyecto se ejecutó utilizando **Agent** (un Agente desarrollado por uno mismo) como orquestador central sobre los repositorios conectados:

- **Fase de Diseño e Identidad (`designer`)**: definición de paleta en tema claro/oscuro, tipografía, tokens visuales y logotipo vectorial propio.
- **Arquitectura y Planificación**: descomposición en **14 alcances full-stack** (`scope-01` a `scope-14`) más un alcance dedicado para la **landing pública SEO** en [todo-landing](https://github.com/TeoST09/todo-landing).
- **Implementación (`dev` & `dev-seo`)**: desarrollo iterativo en instancias limpias por alcance respetando convenciones estrictas de tipado, estilo y seguridad.
- **Controles automáticos (`Quality Gate`)**: ejecución obligatoria de `format`, `lint`, `typecheck`, `test` y `build` tras cada cambio.
- **Auditoría doble (`qa` & `infra`)**: validación independiente de calidad, UX, cobertura de pruebas, rendimiento SQL, FinOps y seguridad en servidor antes de confirmar y subir cada commit a GitHub.

---

## Requisitos e instalación en local

### Prerrequisitos
- **Node.js 20+** (probado con Node 22) y **npm**
- **MySQL 8+** escuchando por defecto en `127.0.0.1:3306`

### 1. Clonar el repositorio y crear la base de datos

```powershell
git clone https://github.com/TeoST09/todo.git
cd todo
```

En MySQL local, crea la base de datos configurada:

```sql
CREATE DATABASE IF NOT EXISTS todokanban CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. Configurar variables de entorno

Copia los archivos de ejemplo en ambas carpetas y completa las credenciales locales (como `DB_PASSWORD`, `JWT_SECRET` con mínimo 16 caracteres en `dev` o 32 en `prod`, y `SEED_ADMIN_PASSWORD` si deseas fijar la clave del administrador inicial):

- Backend: `back/.env.example` → `back/.env`
- Frontend: `front/.env.example` → `front/.env`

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

> **Nota sobre Google Sign-In y correo SMTP**: si dejas vacíos `GOOGLE_CLIENT_ID` y `SMTP_HOST`, el acceso tradicional por correo/contraseña y la bandeja interna de correos de desarrollo funcionan sin configuración adicional.

### 3. Instalar dependencias, migrar la base de datos e iniciar servidores

**Backend (`http://localhost:4000`)**:

```powershell
cd back
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

**Frontend (`http://localhost:5173`)** en otra terminal:

```powershell
cd front
npm install
npm run dev
```

---

## Scripts de verificación y calidad

Tanto `back/` como `front/` cuentan con validación automatizada:

```powershell
# En back/ y en front/
npm run format
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Repositorios conectados

| Proyecto | Propósito | Repositorio |
| :--- | :--- | :--- |
| **TodoKanban App** (`back` + `front`) | Aplicación SaaS Kanban full-stack en tiempo real | https://github.com/TeoST09/todo |
| **TodoKanban Landing** | Landing page pública SEO *mobile-first* en HTML/CSS/JS nativos | https://github.com/TeoST09/todo-landing |
