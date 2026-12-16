# Performance Hub · versione web (allenatore + atleti)

App web installabile sul telefono, con accesso via email e dati sincronizzati su Supabase.

- **Allenatore:** pannello con tutti gli atleti (gara, km della settimana fatti/previsti, ultima uscita, segnalazioni: readiness rossa o gialla, malattia, problemi gastrointestinali, RPE molto alto, sedute saltate). Prepara e modifica il piano di ogni atleta (da zero, da Excel/CSV, dal piano di esempio o copiandolo da un altro atleta). Ha anche il suo allenamento personale.
- **Atleta:** vede il piano assegnato (non può modificarlo), registra uscite, readiness, palestra e scarpe. Senza allenatore può usare l'app in autonomia.

## 1. Crea il database (Supabase, gratuito)

1. Vai su supabase.com, crea un account e un nuovo progetto (regione: Europa, es. Frankfurt). Annota la password del database.
2. Nel progetto apri **SQL Editor → New query**, incolla tutto il contenuto di `supabase/schema.sql` e premi **Run**. Deve comparire "Success".
3. Apri **Project Settings → API** (o il pulsante **Connect**) e copia:
   - **Project URL** (es. `https://abcdefghijklm.supabase.co`)
   - la chiave **anon / publishable** (NON la `service_role` / secret).
4. Incollale in `config.js`.
5. In **Authentication → URL Configuration** imposta **Site URL** con l'indirizzo dove pubblicherai l'app (passo 2), es. `https://brunoend111.github.io/PerformanceHub/`, e aggiungilo anche in **Redirect URLs**. Serve per i link di conferma e di reimpostazione password.

> Le email di conferma del piano gratuito hanno un limite orario basso. Per 50 atleti va bene se si iscrivono un po' alla volta; in alternativa in **Authentication → Providers → Email** puoi disattivare "Confirm email", oppure collegare un servizio SMTP.

## 2. Pubblica l'app (GitHub Pages, gratuito)

1. Crea un account su github.com e un repository pubblico, es. `PerformanceHub`.
2. Carica **tutti i file di questa cartella** (anche `.nojekyll`, `icons/`, `supabase.js`, `config.js`).
3. Nel repository: **Settings → Pages → Branch: main / (root) → Save**. Dopo un minuto l'app è su `https://brunoend111.github.io/PerformanceHub/`.

In alternativa: Netlify (trascina la cartella su app.netlify.com/drop).

## 3. Primo accesso

1. Apri l'app, **Crea account**, scegli **Allenatore**, conferma l'email e accedi.
2. Nel pannello trovi il **codice invito** e il **link di invito**: mandalo agli atleti (anche come QR).
3. Quando un atleta crea l'account dal link, compare nel pannello: **Crea il piano**.

## Installare sul telefono

- **iPhone (Safari):** Condividi → Aggiungi alla schermata Home.
- **Android (Chrome):** menu ⋮ → Installa app / Aggiungi a schermata Home.

## Aggiornare l'app

L'app nasce dalla versione su Claude (`../index.html`). Dopo una modifica lì, esegui `python3 build.py` in questa cartella e ricarica su GitHub `index.html` (e gli eventuali altri file cambiati).

## Strava

1. Su strava.com/settings/api crea un'app API: **Authorization Callback Domain** = `brunoend111.github.io`. Annota **Client ID** e **Client Secret**.
2. In Supabase, SQL Editor: esegui `supabase/strava.sql`.
3. In Supabase, **Edge Functions → Deploy a new function → Via Editor**: nome `strava`, incolla `supabase/functions/strava/index.ts`, Deploy. Nelle impostazioni della funzione disattiva **Verify JWT** (la funzione verifica l'utente da sola).
4. In **Edge Functions → Secrets** aggiungi `STRAVA_CLIENT_ID` e `STRAVA_CLIENT_SECRET`.
5. Nell'app: pulsante con il tuo nome → **Collega Strava**.

Le app Strava nuove accettano un solo atleta (il proprietario). Per collegare anche gli atleti chiedi a Strava di aumentare la capacità dalla pagina dell'app API.

## Note
- La sicurezza è nelle regole del database (`schema.sql`): ognuno vede solo i propri dati; l'allenatore vede e modifica solo quelli dei suoi atleti; un atleta collegato non può cambiare piano e obiettivo.
