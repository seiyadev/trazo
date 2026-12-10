import { createList, createNumber, createPlural } from "@/i18n/plural";
import { APP_NAME, TRASH_RETENTION_DAYS } from "@/lib/constants";

const plural = createPlural("es-MX");
const list = createList("es-MX");
const num = createNumber("es-MX");

/**
 * Catálogo de referencia: su forma define el tipo `Messages` que en-US debe cumplir.
 * Español de México (tablero, respaldo, biblioteca, agregar).
 */
export const esMX = {
  common: {
    cancel: "Cancelar",
    save: "Guardar",
    close: "Cerrar",
    reload: "Recargar",
    later: "Más tarde",
    undo: "Deshacer",
    retry: "Reintentar",
    boards: "Tableros",
    backToBoards: "Volver a los tableros",
    pageTitle: (page: string) => `${page} · ${APP_NAME}`,
  },

  board: {
    untitled: "Sin título",
    copyOf: (title: string) => `${title} (copia)`,
    count: (count: number) => plural(count, { one: "# tablero", other: "# tableros" }),
    edited: (relative: string) => `Editado ${relative}`,
    trashed: (relative: string) => `En la papelera ${relative}`,
    heavy: "Muchos trazos",
    heavyDetail: (count: number) => `${num(count)} trazos a mano: Excalidraw puede ir lento.`,
    favorite: (title: string) => `Favorito: “${title}”`,
    actions: (title: string) => `Acciones de “${title}”`,
    rename: (title: string) => `Renombrar “${title}”`,
  },

  dashboard: {
    views: {
      all: "Todos",
      allBoards: "Todos los tableros",
      recent: "Recientes",
      favorites: "Favoritos",
      trash: "Papelera",
      noFolder: "Sin carpeta",
    },
    sort: {
      label: (current: string) => `Ordenar: ${current}`,
      updated: "Última edición",
      name: "Nombre",
      created: "Fecha de creación",
    },
    openMenu: "Abrir menú",
    menu: "Menú",
    menuDescription: "Vistas, carpetas y etiquetas.",
    navigation: "Navegación",
    sidebar: "Barra lateral",
    skipToBoards: "Saltar a los tableros",
    boardList: "Lista de tableros",
    loading: "Cargando tableros…",
    search: {
      label: "Buscar tableros",
      placeholder: "Buscar en títulos y contenido",
      clear: "Borrar búsqueda",
      results: (count: number) =>
        count === 0 ? "Ningún tablero coincide" : plural(count, { one: "# tablero coincide", other: "# tableros coinciden" }),
    },
    importFiles: "Importar",
    importing: "Importando…",
    newBoard: "Nuevo tablero",
    emptyTrash: "Vaciar papelera",
    drop: {
      title: "Suelta para importar",
      formats: ".excalidraw, PNG/SVG con escena, .excalidrawlib o respaldo .zip",
    },
  },

  empty: {
    trash: "La papelera está vacía",
    trashDetail: `Los tableros borrados se quedan aquí ${TRASH_RETENTION_DAYS} días.`,
    noMatches: "Ningún tablero coincide",
    clearFilters: "Limpiar filtros",
    first: "Crea tu primer tablero",
    firstDetail: "Se guarda solo, en este navegador. También puedes importar archivos .excalidraw.",
    favorites: "Sin favoritos",
    favoritesDetail: "Marca un tablero con la estrella para tenerlo a la mano.",
    recent: "Aún no has abierto ningún tablero",
    folder: "Esta carpeta está vacía",
    newHere: "Nuevo tablero aquí",
  },

  sidebar: {
    folders: "Carpetas",
    tags: "Etiquetas",
    newFolder: "Nueva carpeta",
    newTag: "Nueva etiqueta",
    foldersHint: "Agrupa tus tableros por proyecto.",
    tagsHint: "Marca tableros por tema.",
    folderOptions: (name: string) => `Opciones de la carpeta “${name}”`,
    tagOptions: (name: string) => `Opciones de la etiqueta “${name}”`,
    filterByTag: (name: string) => `Filtrar por ${name}`,
    rename: "Renombrar…",
    edit: "Editar…",
    moveUp: "Subir",
    moveDown: "Bajar",
    deleteFolder: "Eliminar carpeta…",
    deleteTag: "Eliminar etiqueta…",
    settings: "Ajustes",
  },

  boardMenu: {
    open: "Abrir",
    rename: "Renombrar…",
    addFavorite: "Agregar a favoritos",
    removeFavorite: "Quitar de favoritos",
    duplicate: "Duplicar",
    duplicated: (title: string) => `Se creó “${title}”`,
    duplicateFailed: "No se pudo duplicar",
    moveToFolder: "Mover a carpeta",
    newFolder: "Nueva carpeta…",
    tags: "Etiquetas",
    newTag: "Nueva etiqueta…",
    export: "Exportar",
    exportFile: "Archivo .excalidraw",
    exportPng: "Imagen PNG",
    exportSvg: "Imagen SVG",
    exportFailed: "No se pudo exportar",
    trash: "Mover a la papelera",
    trashed: (title: string) => `“${title}” está en la papelera`,
    restoreFromTrash: "Restaurar desde la papelera",
    restore: "Restaurar",
    purge: "Eliminar para siempre…",
  },

  dialogs: {
    deleteFolder: (name: string) => `¿Eliminar la carpeta “${name}”?`,
    deleteFolderDetail: "Sus tableros no se borran: pasan a “Sin carpeta”.",
    deleteFolderConfirm: "Eliminar carpeta",
    deleteTag: (name: string) => `¿Eliminar la etiqueta “${name}”?`,
    deleteTagDetail: "Se quitará de todos los tableros que la usan.",
    deleteTagConfirm: "Eliminar etiqueta",
    purgeOne: (title: string) => `¿Eliminar “${title}” para siempre?`,
    purgeMany: "¿Eliminar para siempre?",
    purgeDetail: "No se puede deshacer. Si lo necesitas después, solo podrás recuperarlo desde un respaldo.",
    purgeConfirm: "Eliminar para siempre",
    emptyTrash: "¿Vaciar la papelera?",
    emptyTrashDetail: (count: number) =>
      `Se eliminarán ${plural(count, { one: "# tablero", other: "# tableros" })} para siempre. No se puede deshacer.`,
    emptyTrashConfirm: "Vaciar papelera",
    trashEmptied: (count: number) => `Papelera vaciada: ${plural(count, { one: "# tablero", other: "# tableros" })}`,
    restoreBackup: "¿Restaurar el respaldo?",
    restoreBackupDetail: (names: readonly string[]) =>
      `Se combinará ${list(names)} con tus tableros. Los que ya tienes y son más recientes no se tocan.`,
    restoreBackupConfirm: "Restaurar",
    actionFailed: "No se pudo completar la acción",
    folder: {
      new: "Nueva carpeta",
      rename: "Renombrar carpeta",
      detail: "Agrupa tableros por proyecto o cliente.",
      assign: (title: string) => `Se moverá “${title}” a la carpeta nueva.`,
      name: "Nombre de la carpeta",
      placeholder: "Por ejemplo: Clientes",
      create: "Crear carpeta",
    },
    tag: {
      new: "Nueva etiqueta",
      edit: "Editar etiqueta",
      detail: "Las etiquetas se comparten entre todos tus tableros.",
      assign: (title: string) => `Se agregará a “${title}”.`,
      name: "Nombre de la etiqueta",
      placeholder: "Por ejemplo: Ideas",
      color: "Color",
      custom: "Personalizado",
      customHex: "Color personalizado (hex)",
      hexHint: "Seis dígitos hexadecimales, como #7c3aed.",
      invalidHex: "Ese color no es válido. Usa el formato #rrggbb.",
      preview: "Muestra",
      create: "Crear etiqueta",
    },
    nameRequired: "Escribe un nombre.",
  },

  renameBoard: {
    title: "Renombrar tablero",
    detail: "El nombre también se usa al exportar.",
    name: "Nombre del tablero",
  },

  labels: {
    colors: {
      green: "Verde",
      yellow: "Amarillo",
      orange: "Naranja",
      red: "Rojo",
      purple: "Morado",
      blue: "Azul",
      sky: "Celeste",
      lime: "Lima",
      pink: "Rosa",
      black: "Gris",
    },
    custom: (hex: string) => `Personalizado ${hex}`,
    tag: (name: string) => `Etiqueta ${name}`,
  },

  import: {
    one: (title: string) => `Se importó “${title}”`,
    many: (count: number) => `${plural(count, { one: "# tablero importado", other: "# tableros importados" })}`,
    library: (count: number) =>
      plural(count, { one: "# elemento agregado a la biblioteca", other: "# elementos agregados a la biblioteca" }),
    failedOne: (name: string) => `No se pudo importar ${name}`,
    failedMany: (count: number) => `No se pudieron importar ${num(count)} archivos`,
  },

  backup: {
    downloaded: "Respaldo descargado",
    downloadedDetail: (count: number, file: string) =>
      `${plural(count, { one: "# tablero", other: "# tableros" })} en ${file}.`,
    downloadFailed: "No se pudo crear el respaldo",
    restored: "Respaldo restaurado",
    restoreFailed: "No se pudo restaurar",
    summary: (added: number, updated: number, skipped: number) => {
      const parts = [
        added ? plural(added, { one: "# nuevo", other: "# nuevos" }) : null,
        updated ? plural(updated, { one: "# actualizado", other: "# actualizados" }) : null,
        skipped
          ? `${plural(skipped, { one: "# sin cambios", other: "# sin cambios" })} (aquí había una versión igual o más reciente)`
          : null,
      ].filter((part): part is string => part !== null);
      return parts.length ? list(parts) : "No había tableros en el respaldo.";
    },
    reminder: "Hace tiempo que no haces un respaldo. Tus tableros solo viven en este navegador.",
    reminderAction: "Hacer respaldo",
    downloading: "Descargando…",
  },

  editor: {
    loading: "Abriendo tablero…",
    missing: "Este tablero no existe o está en la papelera.",
    loadFailed: "No se pudo cargar el contenido de este tablero.",
    status: {
      saved: "Guardado",
      saving: "Guardando…",
      error: "Error al guardar",
      readonly: "Solo lectura",
    },
    saveFailed: "No se pudieron guardar los últimos cambios",
    saveFailedDetail: "Siguen en esta pestaña. Reintenta; si el error sigue, descarga un respaldo desde el tablero.",
    saveRecovered: "Cambios guardados",
    leaveTitle: "¿Salir sin guardar?",
    leaveDetail: "Los últimos cambios no se pudieron guardar y se perderán si sales.",
    leaveConfirm: "Salir de todos modos",
    renameMenu: "Renombrar…",
    penOn: "Activar modo lápiz",
    penOff: "Desactivar modo lápiz",
    penSettings: "Ajustes del lápiz…",
    welcome: "Elige una herramienta y empieza a dibujar.",
    readonlyNotice: "Este tablero está abierto en otra pestaña. Aquí solo puedes verlo.",
    takeOver: "Editar aquí",
    heavy: (count: number) =>
      `Este tablero tiene ${num(count)} trazos a mano. Excalidraw se vuelve lento a partir de unos ${num(1000)}: considera dividirlo en varios tableros.`,
  },

  pen: {
    title: "Ajustes del lápiz",
    detail: "Se guardan solo en este dispositivo.",
    oneFingerPan: "Mover el lienzo con un dedo",
    oneFingerPanDetail: "En modo lápiz los dedos nunca dibujan. Dos dedos siempre hacen zoom.",
    hoverPreview: "Vista previa del trazo",
    hoverPreviewDetail: "Al acercar el lápiz sin tocar, muestra el grosor del trazo. iPad con hover y S Pen.",
  },

  account: {
    signedOutDetail: `Inicia sesión para sincronizar tus tableros entre dispositivos. Sin cuenta, ${APP_NAME} funciona igual en este navegador.`,
    signInGithub: "Entrar con GitHub",
    signInPasskey: "Entrar con passkey",
    checking: "Consultando tu cuenta…",
    unreachable: "Sin conexión con el servidor. Tus tableros siguen funcionando en este dispositivo.",
    signedInAs: (name: string) => `Sesión iniciada como ${name}`,
    passkeys: "Passkeys",
    passkeysDetail: "Entra con Face ID, Touch ID o el PIN del dispositivo, sin pasar por GitHub.",
    noPasskeys: "Aún no tienes passkeys.",
    passkeyName: (date: string) => `Passkey creada el ${date}`,
    addPasskey: "Agregar passkey",
    passkeyAdded: "Passkey agregada",
    deletePasskey: (name: string) => `Eliminar ${name}`,
    passkeyDeleted: "Passkey eliminada",
    otherSessions: (count: number) =>
      count === 0
        ? "No hay sesiones abiertas en otros dispositivos."
        : plural(count, { one: "Hay # sesión abierta en otro dispositivo.", other: "Hay # sesiones abiertas en otros dispositivos." }),
    signOutOthers: "Cerrar sesión en los demás",
    signedOutOthers: "Se cerraron las demás sesiones",
    signOut: "Cerrar sesión",
    signedOut: "Sesión cerrada. Tus tableros siguen en este dispositivo.",
    signInFailed: "No se pudo iniciar sesión",
    row: { signedOut: "Sin cuenta", unreachable: "Sin conexión", checking: "Cuenta" },
  },

  settings: {
    title: "Ajustes",
    detail: (host: string) =>
      `Tus tableros se guardan en este navegador (${host}). Con tu cuenta, también se sincronizan entre tus dispositivos.`,
    account: "Cuenta",
    theme: "Tema",
    themes: { auto: "Sistema", dark: "Oscuro", light: "Claro" },
    language: "Idioma",
    languageAuto: "Automático",
    pen: "Lápiz",
    storage: "Almacenamiento",
    storageChecking: "Consultando el almacenamiento…",
    persisted: "Persistente: el navegador no borrará tus datos para liberar espacio.",
    notPersisted: "No persistente: el navegador podría borrar los datos si le falta espacio.",
    persistenceUnknown: "Este navegador no informa del estado de persistencia.",
    usage: (used: string, quota: string | null) => (quota ? `En uso: ${used} de ${quota} disponibles` : `En uso: ${used}`),
    askPersistence: "Pedir almacenamiento persistente",
    persistenceGranted: "Almacenamiento persistente activado",
    persistenceDenied: "El navegador no lo concedió",
    persistenceDeniedDetail: `Instala ${APP_NAME} como app (Dock o pantalla de inicio) y vuelve a intentarlo.`,
    backup: "Respaldo",
    backupDetail:
      "Un .zip con todos tus tableros (.excalidraw), carpetas, etiquetas y biblioteca. Sirve también para pasar tus tableros a otro dispositivo.",
    lastBackup: (relative: string, date: string) => `Último respaldo: ${relative} (${date}).`,
    noBackup: "Aún no has hecho ningún respaldo.",
    downloadBackup: "Descargar respaldo",
    restoreBackup: "Restaurar respaldo…",
    about: "Acerca de",
    aboutBefore: (version: string) => `${APP_NAME} ${version}. Funciona con `,
    aboutAfter: (version: string) =>
      ` ${version} (licencia MIT, © Excalidraw). ${APP_NAME} no está afiliado a Excalidraw.`,
    updateReady: `Hay una versión nueva de ${APP_NAME}.`,
    update: "Actualizar",
  },

  update: {
    title: `Nueva versión de ${APP_NAME}`,
    detail: "Tus tableros están guardados. Recarga cuando quieras.",
    reloadApp: "Recargar la app",
    offlineReady: "Listo para usar sin conexión",
    otherTab: `${APP_NAME} se actualizó en otra pestaña`,
    otherTabDetail: "Recarga esta pestaña para seguir guardando.",
    blocked: `Cierra las otras pestañas de ${APP_NAME}`,
    blockedDetail: "Hacen falta para terminar la actualización.",
  },

  notFound: {
    title: "No encontrado",
    detail: "Esta página no existe.",
  },

  errors: {
    title: "Algo salió mal",
    unknown: "Ocurrió un error inesperado. Recarga la página; tus tableros siguen guardados.",
    storageUnavailable:
      `Este navegador no permite guardar datos aquí (navegación privada o modo bloqueo). Abre ${APP_NAME} en una ventana normal.`,
    quotaExceeded: "Ya no queda espacio para guardar. Descarga un respaldo y libera espacio en el dispositivo.",
    databaseClosed: `La base de datos de ${APP_NAME} se cerró (quizá se actualizó en otra pestaña). Recarga la página.`,
    "backup/invalid-zip": "El archivo no es un .zip válido.",
    "backup/not-trazo": `Este .zip no es un respaldo de ${APP_NAME} (falta trazo.json).`,
    "backup/unsupported": "Formato de respaldo no compatible.",
    "file/invalid-excalidraw": "No es un archivo .excalidraw válido.",
    "file/unreadable": "No se pudo leer el archivo.",
    "file/unknown-format": "Formato no reconocido.",
    "board/no-content": "El tablero no tiene contenido.",
    "board/empty": "El tablero está vacío.",
    "network/offline": "Sin conexión. Tus tableros siguen guardados en este dispositivo.",
    "server/unavailable": `No se pudo contactar al servidor de ${APP_NAME}. Inténtalo en un momento.`,
    "server/rejected": `El servidor no aceptó la petición. Si sigue pasando, recarga ${APP_NAME}.`,
    "auth/required": "Tu sesión terminó. Vuelve a iniciar sesión.",
    "auth/forbidden": "No tienes permiso para hacer esto.",
    "auth/not-allowed": `Esta cuenta de GitHub no tiene acceso a ${APP_NAME}.`,
    "auth/failed": "No se pudo completar el inicio de sesión.",
    "auth/cancelled": "Se canceló la operación.",
  },

  toast: {
    region: "Notificaciones ({hotkey})",
    notification: "Notificación",
  },
};
