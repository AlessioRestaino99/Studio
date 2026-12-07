import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { statuses } from '../shared/domain.js';
import { api, ApiError, minutes, rome, type Appointment, type AppointmentType, type Patient, type Settings } from './api';
import { Button, Confirm, Drawer, ErrorBox, Field, useToast } from './components/ui';

const fields = [
  ['firstName', 'Nome', 'text'], ['lastName', 'Cognome', 'text'], ['birthDate', 'Data di nascita', 'date'],
  ['taxCode', 'Codice fiscale', 'text'], ['phone', 'Telefono', 'tel'], ['email', 'E-mail', 'email'],
  ['address', 'Indirizzo', 'text'], ['city', 'Città', 'text'], ['postalCode', 'CAP', 'text'], ['province', 'Provincia', 'text'],
] as const;
type PatientFormValue = Pick<Patient, typeof fields[number][0] | 'sex' | 'notes' | 'status'> & { allowDuplicate?: boolean };
export function PatientForm({ patient, onClose, onSaved }: { patient?: Patient; onClose: () => void; onSaved?: (value: Patient) => void }) {
  const { register, handleSubmit } = useForm<PatientFormValue>({ defaultValues: patient ?? { status: 'active' } });
  const [duplicate, setDuplicate] = useState<PatientFormValue>();
  const cache = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (value: PatientFormValue) => api<Patient>(patient ? `/patients/${patient.id}` : '/patients', patient ? 'PUT' : 'POST', value),
    onSuccess: value => { void cache.invalidateQueries(); toast('Anagrafica salvata'); onClose(); onSaved?.(value); },
    onError: (error, value) => { if (error instanceof ApiError && error.status === 409 && !value.allowDuplicate) setDuplicate(value); },
  });
  return <Drawer title={patient ? 'Modifica paziente' : 'Nuovo paziente'} description="Nome e cognome sono obbligatori." onClose={onClose}>
    <form className="stack" onSubmit={handleSubmit(value => save.mutate(value))}>
      <div className="form-grid">{fields.map(([name, label, type]) =>
        <Field key={name} label={label}><input type={type} required={name === 'firstName' || name === 'lastName'} maxLength={name === 'postalCode' ? 5 : name === 'province' ? 2 : name === 'taxCode' ? 16 : 120} {...register(name)} /></Field>)}
        <Field label="Sesso"><select {...register('sex')}><option value="">Non specificato</option><option value="F">Femminile</option><option value="M">Maschile</option><option value="X">Altro</option></select></Field>
      </div>
      <Field label="Note generali"><textarea rows={4} {...register('notes')} /></Field>
      {save.error && <ErrorBox error={save.error} />}
      <div className="actions"><Button onClick={onClose}>Annulla</Button><Button type="submit" variant="primary" disabled={save.isPending}>Salva paziente</Button></div>
    </form>
    {duplicate && <Confirm title="Possibile duplicato" description="Esiste un paziente con dati simili. Vuoi salvare comunque?" action="Salva comunque" onClose={() => setDuplicate(undefined)} onConfirm={() => { save.mutate({ ...duplicate, allowDuplicate: true }); setDuplicate(undefined); }} />}
  </Drawer>;
}
export function PatientSearch({ selected, onSelect, global = false }: { selected?: Pick<Patient, 'firstName' | 'lastName'>; onSelect: (patient: Patient) => void; global?: boolean }) {
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(0);
  const id = global ? 'global-patient-results' : 'appointment-patient-results';
  const query = useQuery({ queryKey: ['patients', 'search', value, global], queryFn: () => api<{ items: Patient[] }>(`/patients?q=${encodeURIComponent(value)}&size=8&status=${global ? 'all' : 'active'}`), enabled: open && (!global || value.trim().length > 0) });
  const items = query.data?.items ?? [];
  function choose(patient: Patient) { onSelect(patient); setValue(''); setOpen(false); }
  return <div className="autocomplete">
    <input role="combobox" aria-label={global ? 'Ricerca globale dei pazienti' : 'Cerca paziente'} aria-expanded={open && items.length > 0} aria-controls={id} aria-activedescendant={open && items[current] ? `${id}-${current}` : undefined}
      placeholder={selected ? `${selected.firstName} ${selected.lastName}` : 'Cerca paziente…'} value={value}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={event => { setValue(event.target.value); setCurrent(0); setOpen(true); }}
      onKeyDown={event => {
        if (event.key === 'Escape') { setOpen(false); event.stopPropagation(); }
        if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setCurrent(index => Math.min(items.length - 1, index + 1)); }
        if (event.key === 'ArrowUp') { event.preventDefault(); setCurrent(index => Math.max(0, index - 1)); }
        if (event.key === 'Enter' && open && items[current]) { event.preventDefault(); choose(items[current]); }
      }} />
    {open && (items.length > 0 || value.trim()) && <div id={id} role="listbox" className="suggestions">
      {items.map((patient, index) => <div key={patient.id} id={`${id}-${index}`} role="option" aria-selected={index === current} onMouseDown={event => event.preventDefault()} onClick={() => choose(patient)}>{patient.firstName} {patient.lastName}{patient.fictional ? ' · Fittizio' : ''}</div>)}
      {query.isFetching && <span className="muted">Ricerca in corso…</span>}
      {!query.isFetching && !items.length && <span className="muted">Nessun paziente trovato</span>}
    </div>}
  </div>;
}

export function AppointmentForm({ appointment, patient, start, end, settings, onClose }: {
  appointment?: Appointment; patient?: Patient; start?: string; end?: string; settings: Settings; onClose: () => void;
}) {
  const beginning = rome(appointment?.start || start).set(!appointment && !start ? { hour: Number(settings.opening.slice(0, 2)), minute: Number(settings.opening.slice(3)), second: 0, millisecond: 0 } : {});
  const ending = appointment?.end || end ? rome(appointment?.end || end) : beginning.plus({ minutes: settings.duration });
  const [selected, setSelected] = useState<Pick<Patient, 'id' | 'firstName' | 'lastName'> | undefined>(patient ?? (appointment && { id: appointment.patientId, firstName: appointment.firstName, lastName: appointment.lastName }));
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { register, handleSubmit, watch, setValue } = useForm({ defaultValues: {
    day: beginning.toFormat('yyyy-MM-dd'), start: beginning.toFormat('HH:mm'), endDay: ending.toFormat('yyyy-MM-dd'),
    end: ending.toFormat('HH:mm'), typeId: appointment?.typeId ?? '', status: appointment?.status ?? 'booked', notes: appointment?.notes ?? '',
  } });
  const values = watch();
  const from = rome(`${values.day}T${values.start}`);
  const to = rome(`${values.endDay}T${values.end}`);
  const duration = to.diff(from, 'minutes').minutes;
  const types = useQuery({ queryKey: ['types'], queryFn: () => api<AppointmentType[]>('/appointment-types') });
  const cache = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: async (method: 'save' | 'cancel' | 'delete') => {
      if (method === 'delete') return api(`/appointments/${appointment?.id}`, 'DELETE');
      if (method === 'cancel' && appointment) return api(`/appointments/${appointment.id}`, 'PUT', { ...appointment, status: 'cancelled' });
      if (!selected) throw new Error('Seleziona un paziente.');
      if (!from.isValid || !to.isValid || from.toFormat('HH:mm') !== values.start || to.toFormat('HH:mm') !== values.end) throw new Error('L’orario selezionato non esiste nel fuso Europe/Rome.');
      if (duration <= 0) throw new Error('La fine deve seguire l’inizio.');
      return api(appointment ? `/appointments/${appointment.id}` : '/appointments', appointment ? 'PUT' : 'POST', {
        patientId: selected.id, typeId: values.typeId, start: from.toUTC().toISO(), end: to.toUTC().toISO(),
        status: values.status, notes: values.notes,
      });
    },
    onSuccess: (_, method) => { void cache.invalidateQueries(); toast(method === 'delete' ? 'Appuntamento eliminato' : method === 'cancel' ? 'Appuntamento annullato' : 'Appuntamento salvato'); onClose(); },
  });
  function updateDuration(value: number, startDate = from) {
    if (!startDate.isValid || !Number.isFinite(value) || value <= 0) return;
    const target = startDate.plus({ minutes: value });
    setValue('endDay', target.toFormat('yyyy-MM-dd')); setValue('end', target.toFormat('HH:mm'));
  }
  return <Drawer title={appointment ? 'Appuntamento' : 'Nuovo appuntamento'} description="Organizza le visite nell’agenda dello studio." onClose={onClose}>
    <form onSubmit={handleSubmit(() => mutation.mutate('save'))} className="stack">
      <div className="field"><span>Paziente {selected && <strong>· {selected.firstName} {selected.lastName}</strong>}</span><PatientSearch selected={selected} onSelect={setSelected} /></div>
      <div className="inline"><Button onClick={() => setCreating(true)}><Plus size={16} /> Nuovo paziente</Button>{selected && <Link to={`/pazienti/${selected.id}`} onClick={onClose}>Apri scheda</Link>}</div>
      <div className="form-grid">
        <Field label="Data di inizio"><input type="date" required {...register('day', { onChange: event => updateDuration(duration, rome(`${event.target.value}T${values.start}`)) })} /></Field>
        <Field label="Ora di inizio"><input type="time" required {...register('start', { onChange: event => updateDuration(duration, rome(`${values.day}T${event.target.value}`)) })} /></Field>
        <Field label="Data di fine"><input type="date" required {...register('endDay')} /></Field>
        <Field label="Ora di fine"><input type="time" required {...register('end')} /></Field>
        <Field label="Durata (minuti)"><input key={`${values.endDay}-${values.end}`} type="number" min={1} max={10080} defaultValue={Number.isFinite(duration) ? duration : ''} onBlur={event => updateDuration(event.target.valueAsNumber)} /></Field>
        <Field label="Tipologia"><select required {...register('typeId')}><option value="">Seleziona</option>{types.data?.filter(type => !type.archived || type.id === appointment?.typeId).map(type => <option key={type.id} value={type.id}>{type.name}</option>)}</select></Field>
      </div>
      <Field label="Stato"><select {...register('status')}>{Object.entries(statuses).map(([id, [label]]) => <option value={id} key={id}>{label}</option>)}</select></Field>
      <Field label="Note"><textarea rows={4} {...register('notes')} /></Field>
      {mutation.error && <ErrorBox error={mutation.error} />}
      <div className="actions">{appointment && <><Button variant="danger" onClick={() => setDeleting(true)} disabled={mutation.isPending}>Elimina</Button>{appointment.status !== 'cancelled' && <Button onClick={() => setCancelling(true)} disabled={mutation.isPending}>Annulla visita</Button>}</>}<Button type="submit" variant="primary" disabled={mutation.isPending}>Salva appuntamento</Button></div>
    </form>
    {creating && <PatientForm onClose={() => setCreating(false)} onSaved={setSelected} />}
    {deleting && <Confirm title="Eliminare l’appuntamento?" description="L’appuntamento sarà rimosso dall’agenda e dallo storico visibile del paziente." action="Elimina appuntamento" onClose={() => setDeleting(false)} onConfirm={() => { setDeleting(false); mutation.mutate('delete'); }} />}
    {cancelling && <Confirm title="Annullare l’appuntamento?" description="La fascia si libera e l’appuntamento rimane nella scheda paziente come annullato." action="Annulla appuntamento" onClose={() => setCancelling(false)} onConfirm={() => { setCancelling(false); mutation.mutate('cancel'); }} />}
  </Drawer>;
}
