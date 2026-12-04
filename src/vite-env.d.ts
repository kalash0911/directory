/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Contact form endpoint (POST JSON). Empty → the form falls back to mailto. */
  readonly VITE_CONTACT_ENDPOINT?: string;
}
