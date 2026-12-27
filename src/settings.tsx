import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, HardDrive, Save } from 'lucide-react';
import { api, download, rome, type AppointmentType, type Settings } from './api';
import { Button, Confirm, ErrorBox, Field, Loading, useToast } from './components/ui';

function QuickPin() {
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const cache = useQueryClient();
  const enabled = cache.getQueryData<{ pinAvailable?: boolean }>(['auth'])?.pinAvailable;
  const toast = useToast();
  const save = useMutation({
    mutationFn: (remove: boolean) => {
      if (!remove && pin !== confirm) throw new Error('I PIN non coincidono.');
      return api('/auth/pin', 'POST', { password, pin: remove ? null : pin });
    },
    onSuccess: (_, remove) => {
      setPassword(''); setPin(''); setConfirm('');
      void cache.invalidateQueries({ queryKey: ['auth'] });
      toast(remove ? 'PIN rimosso' : 'PIN salvato');
    },
  });
  return <form className="card stack" onSubmit={event => { event.preventDefault(); save.mutate(false); }}>
    <h2>PIN di accesso rapido</h2>
    <p className="muted">Dopo il primo accesso con password, puoi usare il PIN se premi Esci. Chiudere la finestra mantiene l’accesso fino a mezzanotte. Arrestare Studio richiede di nuovo la password.</p>
    <Field label="Password del database"><input type="password" autoComplete="current-password" required minLength={12} maxLength={256} value={password} onChange={event => setPassword(event.target.value)} /></Field>
    <Field label="Nuovo PIN di 4 cifre"><input type="password" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} autoComplete="new-password" value={pin} onChange={event => setPin(event.target.value)} /></Field>
    <Field label="Conferma PIN"><input type="password" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} /></Field>
    {save.error && <ErrorBox error={save.error} />}
    <Button type="submit" disabled={save.isPending}>{enabled ? 'Aggiorna PIN' : 'Attiva PIN'}</Button>
    {enabled && <Button type="button" disabled={save.isPending || password.length < 12} onClick={() => save.mutate(true)}>Rimuovi PIN</Button>}
  </form>;
}

function AccessSettings() {
  const [current, setCurrent] = useState('');
  const [replacement, setReplacement] = useState('');
  const [confirm, setConfirm] = useState('');
  const toast = useToast();
  const change = useMutation({
    mutationFn: () => {
      if (replacement !== confirm) throw new Error('I due valori non coincidono.');
      return api('/auth/change', 'POST', { current, replacement });
    },
    onSuccess: () => { setCurrent(''); setReplacement(''); setConfirm(''); toast('Credenziale aggiornata'); },
  });
  return <form className="card stack" onSubmit={event => { event.preventDefault(); change.mutate(); }}>
    <h2>Accesso al database</h2>
    <p className="muted">Usa un PIN di 6 cifre o una password di almeno 12 caratteri. Verranno chiuse le altre sessioni.</p>
    <Field label="PIN o password attuale"><input type="password" autoComplete="current-password" required maxLength={256} value={current} onChange={event => setCurrent(event.target.value)} /></Field>
    <Field label="Nuovo PIN o password"><input type="password" autoComplete="new-password" required maxLength={256} value={replacement} onChange={event => setReplacement(event.target.value)} /></Field>
    <Field label="Conferma nuovo PIN o password"><input type="password" autoComplete="new-password" required maxLength={256} value={confirm} onChange={event => setConfirm(event.target.value)} /></Field>
    {change.error && <ErrorBox error={change.error} />}
    <Button type="submit" disabled={change.isPending}>Cambia credenziale</Button>
  </form>;
}

function TypeRow({ type, save }: { type?: AppointmentType; save: (name: string, type?: AppointmentType, archive?: boolean) => Promise<void> }) {
  const [name, setName] = useState(type?.name ?? '');
  const [pending, setPending] = useState(false);
  async function submit(archive = Boolean(type?.archived)) {
    setPending(true);
    try { await save(name, type, archive); if (!type) setName(''); }
    finally { setPending(false); }
  }
  return <form className="settings-row" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <input aria-label={type ? `Nome tipologia ${type.name}` : 'Nuova tipologia'} placeholder="Nome della tipologia" value={name} onChange={event => setName(event.target.value)} required maxLength={100} />
    {type && <Button disabled={pending || !name.trim()} onClick={() => void submit(!type.archived)}>{type.archived ? 'Riattiva' : 'Archivia'}</Button>}
    <Button type="submit" disabled={pending || !name.trim() || name === type?.name}>{type ? 'Rinomina' : 'Aggiungi'}</Button>
  </form>;
}
export function SettingsPage({ settings, restored }: { settings: Settings; restored: () => void }) {
  const { register, handleSubmit, watch, setValue } = useForm({ defaultValues: settings });
  const [password, setPassword] = useState('');
  const [file, setFile] = useState<File>();
  const [confirm, setConfirm] = useState(false);
  const cache = useQueryClient();
  const toast = useToast();
  const values = watch();
  const types = useQuery({ queryKey: ['types'], queryFn: () => api<AppointmentType[]>('/appointment-types') });
  const save = useMutation({ mutationFn: (data: Settings) => api<Settings>('/settings', 'PUT', data), onSuccess: data => { cache.setQueryData(['settings'], data); toast('Impostazioni salvate'); } });
  const backup = useMutation({
    mutationFn: async (operation: 'export' | 'restore') => {
      if (operation === 'export') {
        const blob = await api<Blob>('/backup', 'POST', { password });
        download(blob, `studio-${rome().toFormat('yyyy-MM-dd')}.studio-backup`);
      } else {
        if (!file) throw new Error('Seleziona un file di backup.');
        if (file.size > 74 * 1024 * 1024) throw new Error('Il file supera il limite di ripristino di 74 MiB.');
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = reject; reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file);
        });
        await api('/backup/restore', 'POST', { password, confirmation: 'RIPRISTINA', data });
      }
    },
    onSuccess: (_, operation) => { setPassword(''); if (operation === 'restore') { toast('Backup ripristinato.'); restored(); } else toast('Backup cifrato esportato'); },
  });
  async function saveType(name: string, type?: AppointmentType, archived = false) {
    try {
      await api(type ? `/appointment-types/${type.id}` : '/appointment-types', type ? 'PUT' : 'POST', { name, archived });
      void cache.invalidateQueries(); toast('Tipologia aggiornata');
    } catch (error) { toast((error as Error).message, true); }
  }
  return <>
    <div className="page-title"><div><p className="eyebrow">PREFERENZE STUDIO</p><h1>Impostazioni</h1><p>Personalizza lo studio e gestisci i dati locali.</p></div></div>
    <div className="dashboard-grid">
      <form className="card stack" onSubmit={handleSubmit(data => save.mutate(data))}>
        <h2>Studio e orari di apertura</h2>
        <div className="form-grid">
          <Field label="Nome dello studio"><input required maxLength={120} {...register('name')} /></Field>
          <Field label="Nome dell’operatore"><input required maxLength={120} {...register('operator')} /></Field>
          <Field label="Apertura"><input type="time" required {...register('opening')} /></Field>
          <Field label="Chiusura"><input type="time" required {...register('closing')} /></Field>
          <Field label="Durata predefinita (minuti)"><input type="number" min={5} max={480} required {...register('duration', { valueAsNumber: true })} /></Field>
          <Field label="Tema"><select {...register('theme')}><option value="light">Chiaro</option><option value="dark">Scuro</option></select></Field>
        </div>
        <fieldset><legend>Giorni lavorativi</legend><div className="inline">{['Lun','Mar','Mer','Gio','Ven','Sab','Dom'].map((day, index) => <label className="check" key={day}><input type="checkbox" checked={values.days.includes(index + 1)} onChange={event => setValue('days', event.target.checked ? [...values.days, index + 1] : values.days.filter(item => item !== index + 1))} />{day}</label>)}</div></fieldset>
        <Field label="Logo (PNG, JPEG o WebP; massimo 180 kB)"><input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (file.size > 180000 || !['image/png','image/jpeg','image/webp'].includes(file.type)) { toast('Seleziona un’immagine valida entro 180 kB.', true); return; }
          const reader = new FileReader(); reader.onload = () => setValue('logo', String(reader.result)); reader.readAsDataURL(file);
        }} /></Field>
        {values.logo && <div className="inline"><img className="settings-logo" src={values.logo} alt="Logo dello studio" /><Button onClick={() => setValue('logo', '')}>Rimuovi logo</Button></div>}
        <label className="check"><input type="checkbox" disabled={!settings.automaticAvailable} {...register('autoBackup')} /> Backup automatico giornaliero</label>
        {!settings.automaticAvailable && <small className="muted">Per abilitare i backup automatici, configura STUDIO_BACKUP_KEY sul server.</small>}
        {save.error && <ErrorBox error={save.error} />}<div><Button variant="primary" type="submit" disabled={save.isPending}><Save size={16} /> Salva impostazioni</Button></div>
      </form>
      <div className="stack">
        {settings.accessMode === 'legacy' ? <AccessSettings /> : settings.accessMode === 'encrypted' ? <QuickPin /> : <section className="card"><h2>Protezione del database</h2><p>Accesso locale senza password. Il file è in chiaro.</p></section>}
        <section className="card stack"><h2><HardDrive size={19} /> Backup ed esportazione dati</h2><p className="muted">Esporta una copia cifrata del database completo. Il ripristino sostituisce i dati e termina le sessioni attive.</p>
          <Field label="Password del backup (almeno 12 caratteri)"><input type="password" autoComplete="new-password" value={password} maxLength={256} onChange={event => setPassword(event.target.value)} /></Field>
          <Button disabled={password.length < 12 || backup.isPending} onClick={() => backup.mutate('export')}><Download size={16} /> Esporta dati cifrati</Button>
          <Field label="File da ripristinare"><input type="file" accept=".studio-backup" onChange={event => setFile(event.target.files?.[0])} /></Field>
          <Button disabled={!file || password.length < 12 || backup.isPending} variant="danger" onClick={() => setConfirm(true)}>Ripristina backup</Button>
          {backup.error && <ErrorBox error={backup.error} />}
        </section>
        <section className="card"><h2>Informazioni</h2><p>Studio · Gestionale odontoiatrico locale · Versione 1.6.5</p><p className="muted">Fuso orario: Europe/Rome. Database attivo: {settings.databaseName}.</p></section>
      </div>
    </div>
    <section className="card stack settings-types"><h2>Tipologie di appuntamento</h2>{types.isPending && <Loading />}{types.error && <ErrorBox error={types.error} />}<TypeRow save={saveType} />{types.data?.map(type => <TypeRow key={`${type.id}:${type.name}:${type.archived}`} type={type} save={saveType} />)}</section>
    {confirm && <Confirm title="Sostituire il database?" description={settings.accessMode === 'open' ? 'I dati attuali verranno sostituiti. I dati importati saranno leggibili senza password sul disco.' : 'Tutti i dati attuali verranno sostituiti. Conserva prima una copia cifrata dei dati attuali.'} action="Ripristina database" onClose={() => setConfirm(false)} onConfirm={() => { setConfirm(false); backup.mutate('restore'); }} />}
  </>;
}
