// Shared by playwright.config.ts and the specs; ports avoid the usual 3000/8000 dev servers.
export const API_PORT = Number(process.env.E2E_API_PORT || 8765);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT || 3100);
export const API_URL = `http://127.0.0.1:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const INVITE_CODE = process.env.E2E_INVITE_CODE || 'E2E-FAMILY-CODE';
