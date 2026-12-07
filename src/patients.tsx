import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownUp, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { age, api, date, stamp, type Chart, type OpenAppointment, type OpenPatient, type Patient } from './api';
import { AppointmentList } from './agenda';
import { Avatar, Badge, Button, Confirm, Empty, ErrorBox, Field, Loading, useToast } from './components/ui';
import { dentalConditions } from '../shared/domain.js';

const Odontogram = lazy(() => import('./odontogram').then(module => ({ default: module.Odontogram })));

const columns = [
  ['lastName', 'Paziente'], ['birthDate', 'Nascita / Età'], ['phone', 'Telefono'], ['email', 'E-mail'],
  ['lastVisit', 'Ultima visita'], ['nextVisit', 'Prossimo appuntamento'], ['status', 'Stato'],
] as const;
export function Patients({ open }: { open: OpenPatient }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [sort, setSort] = useState('lastName');
  const [order, setOrder] = useState('asc');
  const [page, setPage] = useState(1);
  const [archive, setArchive] = useState<Patient>();
  const cache = useQueryClient();
  const toast = useToast();
  const query = useQuery({
    queryKey: ['patients', search, status, sort, order, page],
    queryFn: () => api<{ items: Patient[]; total: number }>(`/patients?${new URLSearchParams({ q: search, status, sort, order, page: String(page) })}`),
  });
  const change = useMutation({
    mutationFn: (patient: Patient) => api(`/patients/${patient.id}/status`, 'PATCH', { status: patient.status === 'active' ? 'archived' : 'active' }),
    onSuccess: () => { void cache.invalidateQueries(); setPage(1); toast('Stato del paziente aggiornato'); },
    onError: error => toast(error.message, true),
  });
  const pages = Math.max(1, Math.ceil((query.data?.total || 0) / 15));
  return <>
    <div className="page-title"><div><p className="eyebrow">ANAGRAFICA</p><h1>Pazienti</h1><p>Cerca i pazienti e accedi alla loro scheda clinica.</p></div><Button variant="primary" onClick={() => open()}><Plus size={17} /> Nuovo paziente</Button></div>
    <section className="card">
      <div className="filters"><input aria-label="Cerca in anagrafica" placeholder="Nome, codice fiscale o recapito…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /><select aria-label="Stato paziente" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="active">Attivi</option><option value="archived">Archiviati</option><option value="all">Tutti</option></select></div>
      {query.isPending ? <Loading /> : query.error ? <ErrorBox error={query.error} /> : !query.data.items.length ? <Empty title="Nessun paziente trovato" text="Modifica i filtri o registra un nuovo paziente." /> :
        <div className="table-scroll"><table><thead><tr>{columns.map(([key, label]) => <th key={key} aria-sort={sort === key ? order === 'asc' ? 'ascending' : 'descending' : 'none'}><Button variant="ghost" onClick={() => { setOrder(sort === key && order === 'asc' ? 'desc' : 'asc'); setSort(key); setPage(1); }}>{label}<ArrowDownUp size={13} /></Button></th>)}<th>Azioni</th></tr></thead>
          <tbody>{query.data.items.map(patient => <tr key={patient.id}>
            <td><Link className="patient-link" to={`/pazienti/${patient.id}`}><Avatar patient={patient} /><span><strong>{patient.lastName} {patient.firstName}</strong>{patient.fictional ? <small>Fittizio</small> : null}</span></Link></td>
            <td>{date(patient.birthDate)}{patient.birthDate && <small>{age(patient.birthDate)} anni</small>}</td>
            <td>{patient.phone || '—'}</td><td>{patient.email || '—'}</td><td>{date(patient.lastVisit)}</td><td>{patient.nextVisit ? stamp(patient.nextVisit) : '—'}</td><td><Badge status={patient.status} /></td>
            <td><details className="row-menu"><summary>Azioni</summary><Button variant="ghost" onClick={() => open(patient)}>Modifica</Button><Button variant="ghost" onClick={() => setArchive(patient)}>{patient.status === 'active' ? 'Archivia' : 'Ripristina'}</Button></details></td>
          </tr>)}</tbody></table></div>}
      <div className="pagination"><span>{query.data?.total ?? 0} pazienti · Pagina {page} di {pages}</span><Button disabled={page <= 1} aria-label="Pagina precedente" onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></Button><Button disabled={page >= pages} aria-label="Pagina successiva" onClick={() => setPage(page + 1)}><ChevronRight size={16} /></Button></div>
    </section>
    {archive && <Confirm title={archive.status === 'active' ? 'Archivia paziente' : 'Ripristina paziente'} description={`${archive.firstName} ${archive.lastName} · lo storico clinico resta disponibile.`} action={archive.status === 'active' ? 'Archivia' : 'Ripristina'} onClose={() => setArchive(undefined)} onConfirm={() => { change.mutate(archive); setArchive(undefined); }} />}
  </>;
}

function Notes({ patient }: { patient: Patient }) {
  const [body, setBody] = useState('');
  const cache = useQueryClient();
  const toast = useToast();
  const key = ['notes', patient.id];
  const url = `/patients/${patient.id}/notes`;
  const notes = useQuery({ queryKey: key, queryFn: () => api<{ id: string; author: string; created: string; body: string }[]>(url) });
  const save = useMutation({ mutationFn: () => api(url, 'POST', { body }), onSuccess: () => { setBody(''); void cache.invalidateQueries({ queryKey: key }); toast('Commento registrato'); } });
  return <section className="card stack"><h2>Commenti del paziente</h2><p className="muted">Annotazioni sulla scheda paziente. Per un commento su un singolo dente, apri l’odontogramma.</p><form className="stack" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
    <Field label="Nuovo commento"><textarea rows={4} maxLength={10000} required value={body} onChange={event => setBody(event.target.value)} /></Field>
    <div><Button type="submit" variant="primary" disabled={!body.trim() || save.isPending}>Registra commento</Button></div>
  </form>{save.error && <ErrorBox error={save.error} />}{notes.error && <ErrorBox error={notes.error} />}{notes.isPending && <Loading />}
    {notes.data?.length ? notes.data.map(note => <article className="note" key={note.id}><strong>{note.author}</strong><small>{stamp(note.created)}</small><p>{note.body}</p></article>) : notes.data && <Empty title="Nessuna annotazione" />}
  </section>;
}
const tabs = ['Panoramica', 'Odontogramma', 'Appuntamenti', 'Commenti'];
export function PatientDetails({ open, appointment }: { open: OpenPatient; appointment: OpenAppointment }) {
  const { id } = useParams();
  const [tab, setTab] = useState('Panoramica');
  const query = useQuery({ queryKey: ['patient', id], queryFn: () => api<Patient & { appointments: Parameters<typeof AppointmentList>[0]['items'] }>(`/patients/${id}`) });
  const chart = useQuery({ queryKey: ['odontogram', id], queryFn: () => api<Chart>(`/patients/${id}/odontogram`), enabled: tab === 'Panoramica' });
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorBox error={query.error} />;
  const patient = query.data;
  const completed = patient.appointments.filter(item => item.status === 'completed').reverse();
  const remaining = patient.appointments.filter(item => item.status !== 'completed');
  const counts = Object.entries(dentalConditions).map(([id, [label]]) => [label, chart.data?.teeth.flatMap(tooth => tooth.conditions).filter(condition => condition.condition === id).length ?? 0] as const).filter(([, count]) => count);
  return <>
    <div className="card patient-hero">
      <Avatar patient={patient} /><div><p className="eyebrow">SCHEDA PAZIENTE {patient.fictional ? '· DATI FITTIZI' : ''}</p>
        <h1>{patient.firstName} {patient.lastName}</h1><p>{[patient.birthDate && `${age(patient.birthDate)} anni`, patient.phone, patient.email].filter(Boolean).join(' · ') || 'Recapiti non registrati'}</p><small title={patient.id}>Codice: {patient.id}</small></div>
      <div className="hero-actions"><Badge status={patient.status} /><Button onClick={() => open(patient)}>Modifica paziente</Button><Button variant="primary" disabled={patient.status === 'archived'} onClick={() => appointment(undefined, patient)}><Plus size={16} /> Nuovo appuntamento</Button></div>
      <div className="hero-visits"><span>Ultima visita <b>{date(patient.lastVisit)}</b></span><span>Prossimo appuntamento <b>{patient.nextVisit ? stamp(patient.nextVisit) : '—'}</b></span></div>
    </div>
    <nav className="tabs" aria-label="Sezioni scheda paziente">{tabs.map(name => <Button key={name} variant="ghost" aria-current={tab === name ? 'page' : undefined} onClick={() => setTab(name)}>{name}</Button>)}</nav>
    {tab === 'Panoramica' && <div className="dashboard-grid">
      <section className="card stack"><h2>Informazioni anagrafiche</h2><dl className="details-grid">{[
        ['Data di nascita', date(patient.birthDate)], ['Sesso', patient.sex], ['Codice fiscale', patient.taxCode],
        ['Telefono', patient.phone], ['E-mail', patient.email], ['Indirizzo', [patient.address, patient.postalCode, patient.city, patient.province].filter(Boolean).join(', ')],
        ['Note generali', patient.notes], ['Registrazione', date(patient.created)],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl></section>
      <div className="stack"><section className="card"><h2>Riepilogo dentale</h2>{chart.error && <ErrorBox error={chart.error} />}{chart.isPending && <Loading />}{chart.data && <><p className="muted">Ultimo aggiornamento: {chart.data.version ? stamp(chart.data.version.created) : '—'}</p>{counts.length ? <ul>{counts.map(([label, count]) => <li key={label}>{label}: {count}</li>)}</ul> : <p>Nessuna condizione registrata.</p>}</>}<Button onClick={() => setTab('Odontogramma')}>Apri odontogramma</Button></section>
        <section className="card"><h2>Ultime visite effettuate</h2><AppointmentList items={completed.slice(0, 4)} open={appointment} dates /><Button variant="ghost" onClick={() => setTab('Appuntamenti')}>Apri storico appuntamenti</Button></section></div>
    </div>}
    {tab === 'Odontogramma' && <Suspense fallback={<Loading />}><Odontogram key={patient.id} patient={patient} /></Suspense>}
    {tab === 'Appuntamenti' && <div className="stack">
      <section className="card"><div className="section-title"><h2>Storico appuntamenti effettuati</h2><span className="muted">{completed.length} completati</span></div><AppointmentList items={completed} open={appointment} dates /></section>
      <section className="card"><div className="section-title"><h2>Altri appuntamenti</h2><span className="muted">Prenotazioni, annullamenti e visite in corso</span></div><AppointmentList items={remaining} open={appointment} dates /></section>
    </div>}
    {tab === 'Commenti' && <Notes patient={patient} />}
  </>;
}
