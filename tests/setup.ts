import "fake-indexeddb/auto";

import { useLocaleStore } from "@/i18n";

// Los títulos por defecto ("Sin título", "(copia)") salen del idioma activo: las pruebas fijan es-MX.
useLocaleStore.setState({ preference: "es-MX", locale: "es-MX" });
