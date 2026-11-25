import {defineConfig} from 'vite';

// Test-only configuration. Never connects to the live Supabase project.
const authenticated=process.env.SHORTCUT_AUTH_TEST==='true';
export default defineConfig({
 root:process.cwd(),envDir:'tests/browser/no-environment',
 define:{
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(authenticated?'https://shortcut-auth.example':''),
  'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify(authenticated?'test-public-key':'')
 }
});
