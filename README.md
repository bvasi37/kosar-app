# Kosár: közös bevásárlólista

Next.js webapp (telefonra kitehető), Supabase adatbázissal.

## Beállítás (kb. 20 perc)

### 1. Supabase
- Hozz létre egy új projektet (EU régió).
- SQL Editor: illeszd be a `supabase/schema.sql` teljes tartalmát, majd **Run** (egyszer kell).
- Authentication / Sign In / Providers / Email: kapcsold ki a **Confirm email** opciót.
- Másold ki a **Project URL**-t és a **publishable** (vagy anon) kulcsot. A secret / service_role kulcs NEM kell.

### 2. Vercel
- Töltsd fel a mappát egy privát GitHub repóba, majd importáld Vercelen.
- Environment Variables:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_KEY`
- Deploy. Ha a változókat utólag adod meg, indíts új deployt.
- Változók nélkül az app nem enged be (helyi demóhoz: `NEXT_PUBLIC_DEMO=1`).

### 3. Első belépés
- Te: Új fiók, majd **Új háztartás**.
- Profil fül: másold ki a meghívókódot.
- Párod: Új fiók, majd **Csatlakozás** a kóddal.
- Utána Supabase-ben kapcsold ki: **Allow new users to sign up**.
- iPhone: Safari / Megosztás / **Főképernyőhöz adás**.

## n8n

Profil fül: **Új API kulcs** (csak egyszer látszik, tedd a jelszókezelőbe).

HTTP Request node:

| Mező | Érték |
|---|---|
| Method | POST |
| URL | `https://SAJAT-APP.vercel.app/api/v1/food-items` |
| Authentication | Header Auth: `Authorization` = `Bearer bl_...` |
| Body | JSON |

```json
{
  "mode": "replace",
  "items": [
    { "name": "Csirkemell", "qty": 800, "unit": "g", "category": "Hús és hal" },
    { "name": "Rizs", "qty": 1, "unit": "kg" }
  ]
}
```

Ha az előző node egy `items` tömböt ad, a Body kifejezés:

```
{{ JSON.stringify({ mode: 'replace', items: $json.items }) }}
```

- `replace` (alapértelmezett): a korábban API-n küldött, még ki nem pipált tételeket lecseréli. A kézzel felvettek megmaradnak, az újraküldés nem dupláz.
- `append`: hozzáad, azonos név és egység esetén összead.
- `category` elhagyható, ilyenkor az app a név alapján tippel. Értékei: Zöldség és gyümölcs, Pékáru, Tejtermék és tojás, Hús és hal, Fagyasztott, Tartós élelmiszer, Italok, Egyéb.
- Az API mindig a Heti bevásárlás listába ír.

## Működés
- **Heti**: csak kaja, kategóriákkal és "Gyakran vett" ajánlóval. Ide ír az n8n.
- **Lakás**, **Higiénia**: saját, egyszerű lista.
- **Egyéb**: bármennyi saját lista.
- A kipipált tételek áthúzva a listán maradnak, amíg nem törlöd őket ("Kipipáltak törlése").

## Korlátok
- Internet kell hozzá (nincs offline mód).
- A diktálás gomb nem minden iPhone-on működik; ilyenkor a billentyűzet mikrofonját használd.
- A Supabase ingyenes projekt kb. 1 hét inaktivitás után szünetel; a dashboardon visszakapcsolható.

## Helyi futtatás
`npm install`, `.env.example` másolása `.env.local` néven, majd `npm run dev`.

## Értesítések

- A `supabase/migrations/002_push.sql` hozza létre a táblákat (új telepítésnél a `schema.sql` már tartalmazza).
- A küldést a `supabase/functions/notify` Edge Function végzi. A kulcspárt első használatkor magának hozza létre, nincs beállítandó titok.
- iPhone-on az appot ki kell tenni a kezdőképernyőre, majd a Profil fülön bekapcsolni.
- Az n8n-ből érkező tételekről nem megy értesítés.
