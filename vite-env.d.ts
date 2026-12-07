/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Express authentication service, e.g. http://localhost:3000/api/v1 */
  readonly VITE_API_BASE_URL?: string;
  /** FastAPI review platform, e.g. http://localhost:8000/api/v1 */
  readonly VITE_PLATFORM_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
