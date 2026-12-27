# Studio

Gestionale odontoiatrico locale, in italiano: agenda, anagrafica pazienti e odontogramma FDI. Il calendario usa il fuso `Europe/Rome`, la settimana parte dal lunedì e gli orari sono a 24 ore.

## Installazione e avvio

Servono Node.js 22.16 o successivo (consigliata la versione LTS corrente), npm e un browser recente. Se il binario SQLite non è disponibile per la piattaforma, npm compila il driver nativo e richiede Python 3 e una toolchain C/C++ (sulle distribuzioni Debian/Ubuntu: `build-essential`). Internet serve per scaricare dipendenze o immagini, non per l'uso dell'applicazione.

```bash
npm ci
npm run build
npm start
```

In alternativa, `npm run setup` combina installazione e build. Apri **http://127.0.0.1:3000**. Al primo avvio, crea un PIN di 6 cifre o una password di almeno 12 caratteri. Lo studio esiste da subito, senza pazienti dimostrativi.

Per lo sviluppo: `npm run dev`, poi apri **http://127.0.0.1:5173**. Vite inoltra `/api` a Fastify. Per configurare porta, host, durata della sessione o cartella dei dati copia `.env.example` in `.env`. Avvia i comandi dalla radice del progetto. Il file predefinito è `data/studio.sqlite`; SQLite mantiene anche file WAL e SHM durante il funzionamento.

### Docker Compose (facoltativo)

```bash
docker compose up --build -d
```

Apri **http://127.0.0.1:3000**. Il database persiste nel volume `studio-data`. `docker compose down` arresta il servizio conservando i dati. Il collegamento HTTP è pubblicato solo sul loopback; non cambiare il binding per esporre direttamente l'applicazione a una rete non fidata.

### Installer Windows

Su **Windows 10 o 11 x64**, apri `Studio-Setup-1.6.5-x64.exe` e poi fai doppio clic sull'icona del sorriso **Studio** sul desktop. Lo stesso collegamento è disponibile nel menu Start. L'installer non richiede Node.js, npm o diritti di amministratore. Studio usa Microsoft Edge in modalità app o, se Edge non è disponibile, Google Chrome nella stessa modalità. La finestra ha un profilo separato e non mostra schede o barra degli indirizzi. Il collegamento **Arresta Studio** termina il server locale; chiudere la finestra non lo arresta.

L'installer crea il database predefinito in `%LOCALAPPDATA%\Studio\Dati\studio.sqlite` se non esiste. Durante la creazione scegli se cifrare il file. La cifratura (SQLCipher tramite SQLite3 Multiple Ciphers) è preselezionata e richiede una password di almeno 12 caratteri, da confermare e conservare separatamente. Se la disattivi, il file è in chiaro e l'accesso locale è immediato. Le installazioni silenziose mantengono la configurazione iniziale con PIN. Gli aggiornamenti preservano i database esistenti e le loro credenziali.

**Accesso giornaliero.** Sul database cifrato la sessione dura fino alla mezzanotte di Roma, anche se chiudi e riapri la finestra. Chi usa lo stesso profilo Windows può quindi rientrare senza password. Prima di allontanarti premi **Esci** o blocca Windows. In **Impostazioni → PIN di accesso rapido** puoi configurare quattro cifre per rientrare dopo Esci nella stessa giornata. Dopo mezzanotte, un ripristino o un riavvio del server serve la password di cifratura. Il PIN non sostituisce la chiave del file.

Su Windows Studio apre sempre il solo file `%LOCALAPPDATA%\Studio\Dati\studio.sqlite`. Se il file manca, l’avvio si interrompe senza creare un archivio vuoto. Gli altri file precedentemente collegati restano sul disco. Per trasferire dati usa la funzione di backup e ripristino. Il ripristino sostituisce i dati nel file unico.

Per abilitare i backup automatici, puoi creare `%LOCALAPPDATA%\Studio\studio.env` con una riga `STUDIO_BACKUP_KEY=...`; limita l'accesso a quel file e riavvia Studio. Lo stesso file può fissare `STUDIO_PORT` se vuoi usare una porta costante.

Per riprodurre l'installer: installa NSIS 3 e rendi disponibile `makensis`, poi esegui `npm ci` e `npm run build:windows`. Su Linux puoi indicare un compilatore alternativo con `MAKENSIS`. La build scarica i binari Windows con verifica dell'hash e produce l'EXE e il relativo SHA-256 in `release/`. L'installer non è firmato digitalmente.

## Flussi principali

- **Pazienti:** crea una scheda con nome e cognome, ricerca per nome o recapito, modifica, archivia e ripristina. Le modifiche valide dell'anagrafica esistente vengono salvate automaticamente dopo una breve pausa; lo stato del salvataggio appare nel pannello. I commenti generali del paziente hanno un comando di registrazione dedicato.
- **Scheda paziente:** apri Anagrafica completa per i recapiti e le date delle visite. Sotto le arcate trovi gli interventi effettuati nella revisione visualizzata, ordinati per dente e data. Seleziona una riga per aprire il dettaglio del dente.
- **Odontogramma:** i disegni di corone e radici sono schematici e non rappresentano l’anatomia specifica del paziente. La disposizione predefinita è ad arco compatto. Per tornare alle file orizzontali scegli **Disposizione → In linea**. Seleziona un dente per aprire il dettaglio e scrivere subito un commento con salvataggio automatico. Chiudi con Esc o la X. Usa le frecce nel dettaglio per passare ai denti vicini. Le superfici si scelgono sul disegno o per nome. Conferma la condizione con il pulsante dedicato. Le nuove rilevazioni non confermate restano in memoria per singolo dente finché la scheda è aperta.
- **Agenda:** fai clic su uno slot libero o trascina per selezionare un intervallo. Trascina un appuntamento esistente per spostarlo o usa il bordo per cambiarne la durata. Dal dettaglio puoi annullare una visita liberando lo slot e conservandola nello storico, oppure eliminarla dall'agenda e dalla scheda. Le sovrapposizioni sono respinte dal server. Giorno e Settimana mostrano le 24 ore. Seleziona **Solo orari di lavoro** per limitare la griglia alla fascia configurata in Impostazioni. Studio ricorda la scelta.
- **Scheda paziente:** il tab **Appuntamenti** distingue lo storico delle visite completate dalle altre voci. **Commenti** contiene annotazioni testuali con data, ora e autore.
- **Odontogramma:** compare subito nella panoramica. Verde con spunta indica un intervento effettuato, arancione con orologio un trattamento pianificato e rosso con punto esclamativo una condizione osservata da evidenziare. Se sul dente coesistono più stati, restano visibili i rispettivi simboli. Dopo aver scelto un dente puoi scrivere direttamente un commento, anche senza una condizione. Il testo si salva dopo una breve pausa; condizioni aggiunte, rettifiche e commenti diventano revisioni consultabili. La selezione di una revisione storica abilita il confronto in sola lettura. **Esporta PDF** apre la stampa del browser; scegli **Salva come PDF**.

## Backup e ripristino

1. In **Impostazioni → Backup ed esportazione dati**, inserisci una password dedicata (almeno 12 caratteri) e scarica il file `.studio-backup`.
2. Conserva file e password separatamente. La password non viene salvata dall'applicazione. I backup sono snapshot SQLite cifrati con AES-256-GCM; la chiave viene derivata con scrypt e sale casuale.
3. Per ripristinare, crea prima un backup dei dati attuali, scegli il file, immetti la password e conferma. Il ripristino verifica integrità, versione e vincoli, sostituisce i dati in una transazione e revoca tutte le sessioni. I nuovi database desktop mantengono la protezione scelta alla creazione, anche quando importi un backup. Nei database con PIN puoi ripristinare solo backup del formato precedente e usare la credenziale ripristinata. Il caricamento dall'interfaccia supporta file fino a 74 MiB.

Per un backup automatico giornaliero, configura `STUDIO_BACKUP_KEY` (una password casuale di almeno 12 caratteri) nell'ambiente del servizio, oppure in `.env` con permessi di lettura limitati al suo account (`chmod 600 .env` su Linux/macOS); poi abilita il backup nelle Impostazioni. Per i file cifrati la pianificazione parte dopo lo sblocco. Durante l'esecuzione vengono conservate fino a 14 copie giornaliere in `STUDIO_DATA`. La pianificazione non conta i giorni in cui il server è spento. Sposta periodicamente una copia cifrata su un supporto distinto e collauda il ripristino. Non copiare a caldo il solo file `studio.sqlite`: usa l'esportazione coerente dell'app.

## Dati dimostrativi

I dati demo sono separati e marcati come fittizi. A server normale fermo, avvia `STUDIO_DATA=./data/demo npm start`, configura la password demo, quindi ferma il server. Da un terminale senza la variabile `STUDIO_DATA=./data/demo`, lancia `npm run seed`; riavvia sul database demo con il comando precedente. Lo script inserisce 20 pazienti, 40 appuntamenti, note e rilevazioni e si rifiuta di intervenire sul database principale o su un database con anagrafiche reali. Su PowerShell imposta e rimuovi `STUDIO_DATA` con `$env:STUDIO_DATA = './data/demo'` e `Remove-Item Env:STUDIO_DATA`.

## Architettura e test

| Percorso | Responsabilità |
|---|---|
| `src/` | React/TypeScript, Tailwind, componenti shadcn/ui adattati e Radix, React Hook Form, TanStack Query, FullCalendar e SVG clinico |
| `shared/domain.js` | Stati, superfici e regole FDI condivise |
| `server/app.js` | API REST Fastify: `auth`, `dashboard`, `patients` (note e odontogramma), `appointments`, `appointment-types`, `settings`, `backup` |
| `server/validation.js` | Schemi Zod per input e condizioni cliniche |
| `server/db.js`, `server/migrations/` | Drizzle ORM, SQLite, migrazioni numerate, chiavi e indici |
| `server/backup.js` | Snapshot, cifratura e ripristino |
| `test/` | Test HTTP su database temporanei con riavvio |
| `e2e/` | Test dei flussi nel browser con Chromium e database temporaneo |

`npm test` verifica autenticazione, ricerca e modifica pazienti, note, appuntamenti e collisioni, superfici e revisioni, persistenza dopo riavvio, backup e ripristino. `npm run build` esegue il controllo TypeScript e produce l'interfaccia in `dist/`.

Per ripetere il collaudo nel browser, esegui `npx playwright install chromium` una volta, poi `npm run build` e `npm run test:browser`. Il test apre un server temporaneo su una porta libera e non usa il database clinico.

## Uso clinico e sicurezza

Consulta [Privacy e trattamento dei dati in Studio](PRIVACY.md) per il funzionamento locale, i criteri di conservazione e un modello di informativa da personalizzare per i pazienti.

Per i database con accesso tradizionale, PIN e password sono protetti con Argon2id; i tentativi errati sono limitati anche dopo un riavvio. La credenziale si cambia dalle Impostazioni. Il PIN di 6 cifre protegge l'accesso nell'interfaccia, ma non cifra il file SQLite ed è meno resistente di una password se qualcuno ottiene il file. I backup cifrati richiedono una password separata di almeno 12 caratteri. Le sessioni usano cookie HttpOnly, SameSite Strict e timeout per inattività (30 minuti di default). L'audit registra gli accessi e le principali modifiche cliniche, ma non è un registro immutabile per soggetti con accesso al file SQLite. Il nome operatore è configurabile e non certifica l'identità di chi usa un account condiviso.

La cifratura è opzionale sui nuovi database desktop. La password del file cifrato non è recuperabile. Il limite di tentativi di sblocco è in memoria. Usa Arresta Studio per chiudere il database dopo il lavoro. Usa cifratura integrale del disco (per esempio LUKS, FileVault o BitLocker), un account OS dedicato e permessi restrittivi sulla cartella dei dati. Blocca la postazione quando è incustodita. Non condividere la cartella dei dati, non usare profili browser condivisi e conserva i PDF esportati come documenti sanitari. Per un eventuale uso su rete protetta, servono HTTPS e revisione della configurazione; `STUDIO_HTTPS=1` abilita il flag Secure del cookie e presuppone che il traffico raggiunga il browser tramite HTTPS. Se usi un proxy HTTPS con un dominio, imposta `STUDIO_ALLOWED_HOST` all'esatto valore dell'header `Host` inoltrato (includi la porta, se presente).

Prima di usare dati sanitari reali, valida flussi e simbologia con gli operatori, verifica necessità di accessi nominali, retention, controlli GDPR e procedure di gestione incidenti, ed esegui un collaudo di sicurezza e ripristino nel contesto dello studio. L'app non invia dati a servizi esterni e non usa telemetria o `localStorage` per dati clinici.
