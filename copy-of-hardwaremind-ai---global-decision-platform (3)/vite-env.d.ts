/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_EDITORIAL_DEPTH_PREVIEW: boolean;
    readonly VITE_EDITORIAL_PUBLIC_ARTICLE_IDS?: string;
    readonly VITE_PREVIEW_SUPABASE_URL?: string;
    readonly VITE_PREVIEW_SUPABASE_ANON_KEY?: string;
}
