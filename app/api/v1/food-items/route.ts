import { createClient } from '@supabase/supabase-js';
import { guessCategory, CATEGORIES } from '@/lib/items';

const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_KEY;
  if (!url || !anon) return fail(503, 'A Supabase nincs beállítva');
  const apiKey = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!apiKey) return fail(401, 'Hiányzó API kulcs');

  let body: any;
  try { body = await req.json(); } catch { return fail(400, 'Hibás JSON'); }
  const { mode = 'replace', items } = body ?? {};
  if (mode !== 'replace' && mode !== 'append') return fail(400, 'mode: replace vagy append');
  if (!Array.isArray(items) || items.length < 1 || items.length > 300) return fail(400, 'items: 1-300 elemű tömb');

  const clean = [];
  for (const [i, x] of items.entries()) {
    const name = typeof x?.name === 'string' ? x.name.trim() : '';
    const qty = x?.qty == null ? 1 : Number(x.qty);
    if (!name || name.length > 120) return fail(400, `items[${i}].name kötelező, legfeljebb 120 karakter`);
    if (!Number.isFinite(qty) || qty <= 0) return fail(400, `items[${i}].qty pozitív szám legyen`);
    const category = Object.hasOwn(CATEGORIES, x.category) ? x.category : guessCategory(name);
    clean.push({ name, qty, unit: typeof x.unit === 'string' ? x.unit.slice(0, 20) : 'db', category });
  }

  const db = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('ingest_food_items', { p_key: apiKey, p_mode: mode, p_items: clean });
  if (error) {
    if (error.message.includes('invalid_key')) return fail(401, 'Érvénytelen API kulcs');
    console.error(error);
    return fail(500, 'Mentési hiba');
  }
  return Response.json(data);
}
