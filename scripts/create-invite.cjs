// Cria um link de convite de uso único (página grátis, sem Checkout).
// Uso: npm run convite -- "nome do streamer"   (o nome é só uma nota para saberes de quem é)
const crypto = require('node:crypto');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

loadEnvConfig(process.cwd());

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) { console.error('Faltam variaveis do Supabase em .env.local.'); process.exitCode = 1; return; }
  const db = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  // Sem letras/números que se confundem (0/O, 1/I/L).
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const code = Array.from(crypto.randomBytes(10), byte => alphabet[byte % alphabet.length]).join('');
  const note = process.argv.slice(2).join(' ').trim() || null;
  const { error } = await db.from('courtesy_invites').insert({ code, note });
  if (error) { console.error(`Nao foi possivel criar o convite: ${error.message}`); process.exitCode = 1; return; }
  const site = (process.env.NEXT_PUBLIC_APP_URL || 'https://farmerrr.pt').replace(/\/+$/, '');
  console.log(`${site}/convite/${code}${note ? `   (${note})` : ''}`);
}

main();
