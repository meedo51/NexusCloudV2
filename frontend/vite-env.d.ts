/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'pdfjs-dist/build/pdf.worker.min.mjs?worker' {
  const workerConstructor: {
    new (): Worker;
  };
  export default workerConstructor;
}

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_NEXUSURL_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
