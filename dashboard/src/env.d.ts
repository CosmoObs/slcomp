/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_S3_ENDPOINT?: string;
  readonly VITE_S3_SCHEME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
