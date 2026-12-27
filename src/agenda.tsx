import { lazy, Suspense, useRef, useState } from 'react';
import type FullCalendar from '@fullcalendar/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { statuses, zone } from '../shared/domain.js';
import { api, date, minutes, rome, stamp, time, type Appointment, type AppointmentType, type OpenAppointment, type OpenPatient, type Patient, type Settings } from './api';
import { Avatar, Badge, Button, Empty, ErrorBox, Loading, useToast } from './components/ui';

const Calendar = lazy(() => import('./components/calendar'));

export function AppointmentList({ items, open, dates = false }: { items: Appointment[]; open: OpenAppointment; dates?: boolean }) {
  if (!items.length) return <Empty title="Nessun appuntamento" text="Gli appuntamenti compariranno qui quando saranno registrati." />;
  return <div className="appointment-list">{items.map(item => <button className="appointment-row" key={item.id} onClick={() => open(item)}>
    <span className="appointment-time">{dates ? stamp(item.start) : time(item.start)}</span>
    <span><strong>{item.firstName} {item.lastName}{item.fictional ? ' · Fittizio' : ''}</strong><small>{item.type} · {minutes(item.start, item.end)} min</small></span><Badge status={item.status} />
  </button>)}</div>;
}
export function Dashboard({ open, patient }: { open: OpenAppointment; patient: OpenPatient }) {
  const query = useQuery({ queryKey: ['dashboard'], queryFn: () => api<{ today: number; week: number; active: number; pending: number; daily: Appointment[]; next: Appointment | null; recent: Patient[] }>('/dashboard') });
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorBox error={query.error} />;
  const data = query.data;
  return <>
    <div className="page-title"><div><p className="eyebrow">PANORAMICA STUDIO</p><h1>Dashboard</h1><p>Appuntamenti, pazienti e attività della giornata.</p></div><Link className="button secondary" to="/agenda"><CalendarDays size={17} /> Apri agenda</Link></div>
    <div className="kpis">{([
      ['Appuntamenti di oggi', data.today, 'Oggi'], ['Prossimi 7 giorni', data.week, 'Agenda'],
      ['Pazienti attivi', data.active, 'Anagrafica'], ['Da confermare', data.pending, 'Stato visite'],
    ] as const).map(([label, count, tag]) => <section className="card kpi" key={label}><span className="eyebrow">{tag}</span><strong>{count}</strong><span>{label}</span></section>)}</div>
    <div className="dashboard-grid">
      <section className="card"><div className="section-title"><h2>Appuntamenti di oggi</h2><Button variant="ghost" onClick={() => open()}><Plus size={16} /> Nuovo</Button></div><AppointmentList items={data.daily} open={open} /></section>
      <aside className="stack">
        <section className="card"><div className="section-title"><h2>Prossimo appuntamento</h2><Clock size={17} /></div>{data.next ? <AppointmentList items={[data.next]} open={open} dates /> : <Empty title="Nessuna visita in programma" />}</section>
        <section className="card"><div className="section-title"><h2>Ultimi pazienti</h2><Button variant="ghost" onClick={() => patient()}><Plus size={16} /> Nuovo</Button></div>{data.recent.length ? data.recent.map(item => <Link className="recent-row" key={item.id} to={`/pazienti/${item.id}`}><Avatar patient={item} /><span><strong>{item.firstName} {item.lastName}</strong><small>{item.fictional ? 'Fittizio · ' : ''}{date(item.created)}</small></span></Link>) : <Empty title="Nessun paziente registrato" />}</section>
      </aside>
    </div>
  </>;
}

export function Agenda({ open, settings }: { open: OpenAppointment; settings: Settings }) {
  const calendar = useRef<FullCalendar>(null);
  const [range, setRange] = useState<{ start: string; end: string }>();
  const [title, setTitle] = useState('');
  const [view, setView] = useState('timeGridWeek');
  const [filters, setFilters] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [editingId, setEditingId] = useState<string>();
  const cache = useQueryClient();
  const toast = useToast();
  const workingHoursOnly = settings.workingHoursOnly ?? false;
  const hours = useMutation({
    mutationFn: (checked: boolean) => api<Pick<Settings, 'workingHoursOnly'>>('/settings/agenda', 'PATCH', { workingHoursOnly: checked }),
    onSuccess: value => cache.setQueryData<Settings>(['settings'], current => current && { ...current, ...value }),
    onError: error => toast(error.message, true),
  });
  const query = useQuery({
    queryKey: ['appointments', range], enabled: Boolean(range),
    queryFn: () => api<Appointment[]>(`/appointments?${new URLSearchParams({ from: range!.start, to: range!.end })}`),
  });
  const types = useQuery({ queryKey: ['types'], queryFn: () => api<AppointmentType[]>('/appointment-types') });
  const rows = (query.data ?? []).filter(item =>
    (!status || item.status === status) && (!type || item.typeId === type) &&
    `${item.firstName} ${item.lastName} ${item.type} ${item.notes}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const change = useMutation({
    mutationFn: ({ appointment, start, end }: { appointment: Appointment; start: Date; end: Date }) =>
      api(`/appointments/${appointment.id}`, 'PUT', { ...appointment, start: start.toISOString(), end: end.toISOString() }),
    onSuccess: async () => { await cache.invalidateQueries(); toast('Orario aggiornato'); },
  });
  function move(info: { event: { id: string; start: Date | null; end: Date | null }; revert: () => void }) {
    const appointment = query.data?.find(item => item.id === info.event.id);
    if (!appointment || !info.event.start || editingId) { info.revert(); return; }
    const start = info.event.start;
    const end = info.event.end ?? new Date(start.getTime() + Date.parse(appointment.end) - Date.parse(appointment.start));
    setEditingId(appointment.id);
    change.mutate({ appointment, start, end }, {
      onError: error => { info.revert(); toast(error.message, true); },
      onSettled: () => setEditingId(undefined),
    });
  }
  return <>
    <div className="page-title"><div><p className="eyebrow">ORGANIZZAZIONE</p><h1>Agenda</h1></div></div>
    <section className="card calendar-card apple-calendar">
      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <Button variant="ghost" aria-label="Periodo precedente" title="Periodo precedente" onClick={() => calendar.current?.getApi().prev()}><ChevronLeft size={17} /></Button>
          <Button onClick={() => calendar.current?.getApi().today()}>Oggi</Button>
          <Button variant="ghost" aria-label="Periodo successivo" title="Periodo successivo" onClick={() => calendar.current?.getApi().next()}><ChevronRight size={17} /></Button>
        </div>
        <div className="calendar-segments" role="group" aria-label="Visualizzazione calendario">
          {Object.entries({ timeGridDay: 'Giorno', timeGridWeek: 'Settimana', dayGridMonth: 'Mese', listWeek: 'Lista' }).map(([id, label]) =>
            <Button key={id} variant="ghost" aria-pressed={view === id} onClick={() => calendar.current?.getApi().changeView(id)}>{label}</Button>)}
        </div>
        <div className="calendar-tools">
          <label className="calendar-search"><Search size={16} /><input aria-label="Cerca appuntamenti" placeholder="Cerca" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <Button aria-expanded={filters} aria-label="Filtri appuntamenti" title="Filtri appuntamenti" onClick={() => setFilters(!filters)}><SlidersHorizontal size={16} />{(status || type) && <span className="calendar-filter-dot">Attivi</span>}</Button>
          <Button variant="primary" aria-label="Nuovo appuntamento in agenda" title="Nuovo appuntamento" onClick={() => open(undefined, undefined, calendar.current ? `${rome(calendar.current.getApi().getDate().toISOString()).toISODate()}T${settings.opening}` : undefined)}><Plus size={18} /></Button>
        </div>
      </div>
      <div className="calendar-period"><h2 aria-live="polite">{title || 'Calendario'}</h2>
        {view.startsWith('timeGrid') && <label className="check calendar-hours">
          <input type="checkbox" checked={workingHoursOnly} disabled={hours.isPending} onChange={event => hours.mutate(event.target.checked)} />
          Solo orari di lavoro <span className="muted">({settings.opening}–{settings.closing})</span>
        </label>}
        <span className="muted">Europe/Rome</span>
      </div>
      {filters && <div className="filters calendar-filters">
        <select aria-label="Filtra stato" value={status} onChange={event => setStatus(event.target.value)}><option value="">Tutti gli stati</option>{Object.entries(statuses).map(([key, [label]]) => <option value={key} key={key}>{label}</option>)}</select>
        <select aria-label="Filtra tipologia" value={type} onChange={event => setType(event.target.value)}><option value="">Tutte le tipologie</option>{types.data?.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select>
        {(status || type) && <Button variant="ghost" onClick={() => { setStatus(''); setType(''); }}>Azzera filtri</Button>}
      </div>}
      {query.error && <ErrorBox error={query.error} />}{query.isFetching && <span className="muted" role="status">Aggiornamento agenda…</span>}
      <Suspense fallback={<Loading />}><Calendar calendarRef={calendar} timeZone={zone} firstDay={1}
        initialView="timeGridWeek" headerToolbar={false}
        noEventsText="Nessun appuntamento" allDaySlot={false} nowIndicator handleWindowResize height="auto"
        slotMinTime={workingHoursOnly ? settings.opening : '00:00:00'} slotMaxTime={workingHoursOnly ? settings.closing : '24:00:00'} businessHours={{ daysOfWeek: settings.days.map(day => day % 7), startTime: settings.opening, endTime: settings.closing }}
        selectable selectMirror editable={!editingId} eventDurationEditable eventResizableFromStart
        slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }} eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        datesSet={info => {
          setRange({ start: info.start.toISOString(), end: info.end.toISOString() });
          setView(info.view.type);
          setTitle(info.view.title);
        }}
        dayHeaderContent={info => {
          const value = rome(info.date.toISOString()).setLocale('it');
          return <div className="calendar-day-label"><span>{value.toFormat('ccc')}</span>{info.view.type.startsWith('timeGrid') && <strong>{value.day}</strong>}</div>;
        }}
        dateClick={info => open(undefined, undefined, info.allDay ? `${info.dateStr}T${settings.opening}` : info.date.toISOString())}
        select={info => {
          info.view.calendar.unselect();
          if (!info.allDay) open(undefined, undefined, info.start.toISOString(), info.end.toISOString());
        }}
        eventClick={info => { const item = rows.find(row => row.id === info.event.id); if (item) open(item); }}
        eventDrop={move} eventResize={move}
        events={rows.map(item => ({ id: item.id, start: item.start, end: item.end, title: `${item.firstName} ${item.lastName}`, color: statuses[item.status as keyof typeof statuses][1], extendedProps: { status: item.status, type: item.type, fictional: item.fictional } }))}
        eventContent={info => {
          const label = statuses[info.event.extendedProps.status as keyof typeof statuses]?.[0];
          if (!label) return <span>{info.timeText}</span>;
          return <button className="calendar-event" type="button" data-status={info.event.extendedProps.status} style={{ '--event-color': info.event.backgroundColor } as React.CSSProperties} aria-label={`${info.event.title}, ${info.event.extendedProps.type}, ${label}`}><strong>{info.event.title}</strong><small>{info.timeText} · {info.event.extendedProps.type} · {label}{info.event.extendedProps.fictional ? ' · Fittizio' : ''}</small></button>;
        }}
      /></Suspense>
    </section>
  </>;
}
