const KEY_CLIENTE_ID = 'obras_ui_cliente_id';
const KEY_PROJETO_ID = 'obras_ui_projeto_id';
const KEY_TAB = 'obras_ui_tab';

const safeGet = (key: string): string | null => {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeSet = (key: string, value: string | null): void => {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (value === null || value === '') {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage access errors in restricted browsers
  }
};

export const uiSession = {
  getActiveClienteId(): string | null {
    return safeGet(KEY_CLIENTE_ID);
  },
  setActiveClienteId(clienteId: string | null): void {
    safeSet(KEY_CLIENTE_ID, clienteId);
  },
  getActiveProjectId(): string | null {
    return safeGet(KEY_PROJETO_ID);
  },
  setActiveProjectId(projectId: string | null): void {
    safeSet(KEY_PROJETO_ID, projectId);
  },
  getActiveTab(): string | null {
    return safeGet(KEY_TAB);
  },
  setActiveTab(tab: string | null): void {
    safeSet(KEY_TAB, tab);
  },
};
