# Privacy e trattamento dei dati in Studio

Questo documento descrive come **Studio**, gestionale odontoiatrico locale, tratta i dati. Include un modello di informativa per i pazienti da personalizzare prima dell'uso clinico.

## Come funziona Studio

- **Dati trattati:** anagrafica e recapiti; appuntamenti e relativo stato; odontogramma, condizioni dentali, commenti e revisioni; annotazioni sulla scheda paziente. L'app registra inoltre accessi e modifiche rilevanti e per i database tradizionali conserva il PIN o la password dell'operatore sotto forma di hash, insieme alle informazioni necessarie per gestire le sessioni.
- **Conservazione locale:** per impostazione predefinita il server è raggiungibile solo dallo stesso computer. I dati sono conservati nel database SQLite selezionato. Su Windows il percorso predefinito è `%LOCALAPPDATA%\Studio\Dati\studio.sqlite`; il selettore conserva i percorsi dei file recenti sul computer. Nell'installazione da sorgente il percorso predefinito è `data/studio.sqlite`. Il browser usa un cookie di sessione; i dati sanitari non vengono memorizzati in `localStorage`.
- **Trasmissione:** l'applicazione non usa servizi cloud, non invia telemetria e non trasmette i dati dei pazienti a servizi esterni. Il repository GitHub pubblico contiene codice e installer, non il database clinico. Le eventuali esportazioni o condivisioni effettuate dallo studio sono operazioni distinte.
- **Backup ed esportazioni:** i backup generati dall'app sono cifrati con AES-256-GCM. La cifratura del database è facoltativa alla creazione su Windows. Senza cifratura il file resta leggibile e nei nuovi database locali non è richiesta alcuna password. I PDF prodotti tramite la stampa del browser non ricevono automaticamente una protezione. L'accesso a dispositivo, esportazioni, copie e chiavi va gestito dallo studio.
- **Conservazione e cancellazione:** archiviare un paziente non equivale a cancellarne i dati. Le rettifiche dell'odontogramma mantengono le revisioni precedenti; anche la rimozione di un appuntamento dall'interfaccia non comporta la cancellazione fisica immediata. Studio non offre una procedura automatica di cancellazione definitiva per singolo paziente. Lo studio deve quindi definire come gestire conservazione, cancellazione e rotazione dei backup, e come applicare nuovamente eventuali rettifiche dopo un ripristino.
- **Responsabilità:** nell'uso ordinario lo studio che determina finalità e modalità del trattamento è il titolare. L'app non crea un account presso il progetto Studio e non rende i manutentori destinatari dei dati per il solo fatto che il software sia installato. Eventuali fornitori di assistenza o backup che accedono a dati personali vanno valutati separatamente.

## Modello di informativa per i pazienti (art. 13 GDPR)

> Compilare i campi tra parentesi quadre e verificare che il testo rispecchi i trattamenti effettivi dello studio. Questa è una base per l'informativa relativa all'uso del gestionale, non una descrizione di tutte le attività dello studio.

**Titolare e contatti.** Il titolare è **[ragione sociale o nome del professionista, indirizzo]**, contattabile a **[e-mail o PEC, telefono]**. Il responsabile della protezione dei dati, se designato, è contattabile a **[contatto del DPO/RPD]**.

**Dati, finalità e basi giuridiche.** Usiamo dati identificativi e di contatto, informazioni sugli appuntamenti e dati sulla salute, incluse le registrazioni odontoiatriche, per organizzare le visite, prestare assistenza odontoiatrica e documentare il percorso di cura. **[Indicare per ogni finalità la base applicabile dell'art. 6 GDPR e la norma pertinente per eventuali obblighi legali.]** Per i dati sulla salute necessari alla cura, se ne ricorrono i presupposti, si applica l'art. 9, par. 2, lett. h), in combinato disposto con il par. 3 GDPR, con trattamento da parte o sotto la responsabilità di soggetti tenuti al segreto professionale.

**Conferimento dei dati.** **[Indicare quali dati sono necessari per la prenotazione o la cura, quali sono facoltativi e che cosa comporta il mancato conferimento.]**

**Destinatari e trasferimenti.** Possono accedere ai dati le persone autorizzate dallo studio secondo il proprio incarico. **[Indicare gli altri destinatari o le categorie effettive, inclusi eventuali fornitori che trattano dati per conto dello studio.]** Il gestionale funziona in locale. **[Dichiarare se altri strumenti o fornitori comportano trasferimenti fuori dallo Spazio economico europeo; se applicabile, indicare garanzie e modalità per ottenerne copia.]**

**Conservazione.** I dati sono conservati per **[periodi o criteri distinti per anagrafica, agenda, documentazione clinica e copie di backup, secondo gli obblighi applicabili]**.

**Diritti.** Puoi chiedere accesso, rettifica, cancellazione, limitazione del trattamento, portabilità e opposizione, quando ne ricorrono i presupposti. Le richieste si possono inviare a **[contatto]**. Se finalità specifiche si basano sul consenso, puoi revocarlo senza pregiudicare i trattamenti precedenti. Puoi presentare un reclamo al [Garante per la protezione dei dati personali](https://www.garanteprivacy.it/) o a un'altra autorità competente.

**Decisioni automatizzate.** Studio non adotta decisioni automatizzate sui pazienti. **[Integrare se lo studio usa altri strumenti che fanno profilazione o adottano decisioni automatizzate.]**
