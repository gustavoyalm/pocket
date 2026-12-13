import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import test from 'node:test';
test('gravação atômica, repetição, parcelas, estorno, pagamento e histórico', async () => {
  const db = new PGlite();
  let name = 'init';
  try {
    await db.exec(
      "create role authenticated; create role anon;create role service_role; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$; create schema extensions; create schema vault; create table vault.decrypted_secrets(id uuid, name text,decrypted_secret text);",
    );
    for (name of fs.readdirSync('supabase/migrations').sort()) {
      let sql = fs.readFileSync('supabase/migrations/' + name, 'utf8');
      // Skip Supabase-specific Vault, cron and network setup in the embedded database.
      if (name.includes('pluggy_sync')) sql = sql.split('select vault.create_secret')[0];
      await db.exec(sql);
    }

    name = 'test';
    await db.exec(fs.readFileSync('tests/purchase.sql', 'utf8'));
  } catch (e) {
    throw new Error([name, e.message, e.where].join(' '));
  } finally {
    await db.close();
  }
});
