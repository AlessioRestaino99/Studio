import * as Dialog from '@radix-ui/react-dialog';
import { Anatomy } from './components/anatomy';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from 'react-router-dom';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Clock, X, FileDown, MessageSquare, Minus, Plus, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { dentalConditions, incompatibleConditions, phases, toothName, toothSurfaces, upper } from '../shared/domain.js';
import { ApiError, api, date, rome, stamp, type Chart, type Condition, type Patient, type Tooth } from './api';
import { Button, Confirm, ErrorBox, Field, Loading } from './components/ui';

const surfaceNames: Record<string, string> = { M: 'Mesiale', D: 'Distale', O: 'Occlusale', I: 'Incisale', V: 'Vestibolare', P: 'Palatale', L: 'Linguale' };
const permanent = [[18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28], [48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38]];
const primary = [[55,54,53,52,51,61,62,63,64,65], [85,84,83,82,81,71,72,73,74,75]];
const regions = ['M8 9L21 23L21 42L8 54Q2 33 8 9Z', 'M52 9Q58 33 52 54L39 42L39 23Z', 'M21 23H39V42H21Z', 'M8 9Q30 0 52 9L39 23H21Z', 'M8 54L21 42H39L52 54Q30 64 8 54Z'];
// Equal horizontal spacing keeps the molars accessible on a shallower arch.
function archPosition(column: number, length: number, top: boolean) {
  const t = (2 * column + 1 - length) / (length - 1);
  const halfWidth = length === 16 ? 43 : 31;
  const rise = length === 16 ? 11 : 8;
  const depth = rise * (0.75 * t ** 2 + 0.25 * t ** 4);
  const slope = rise / halfWidth * (1.5 * t + t ** 3);
  return {
    left: (50 + halfWidth * t) + '%',
    '--depth': depth + 'cqw',
    '--tilt': Math.atan(slope) * (top ? 1 : -1) + 'rad',
  } as CSSProperties;
}
const conditionLabel = (key: string) => dentalConditions[key as keyof typeof dentalConditions]?.[0] ?? key;
const phaseLabel = (key: string) => phases[key as keyof typeof phases] ?? key;

function SurfaceSvg({ fdi, conditions, selected = [], toggle }: { fdi: number; conditions: Condition[]; selected?: string[]; toggle?: (surface: string) => void }) {
  const names = toothSurfaces(fdi);
  if ([1, 4, 5, 8].includes(Math.floor(fdi / 10))) [names[0], names[1]] = [names[1], names[0]];
  if (!upper(fdi)) [names[3], names[4]] = [names[4], names[3]];
  return <svg viewBox="0 0 60 63" className="tooth-surfaces" aria-label="Superfici coronali">
    {regions.map((path, index) => {
      const surface = names[index];
      const marks = conditions.filter(item => item.surfaces.includes(surface));
      const [x, y] = [[12, 34], [48, 34], [30, 34], [30, 15], [30, 53]][index];
      const active = selected.includes(surface);
      return <g key={surface} tabIndex={toggle ? 0 : undefined} role={toggle ? 'button' : undefined} aria-label={`Superficie ${surface}${marks.length ? `, ${marks.map(item => conditionLabel(item.condition)).join(', ')}` : ''}`} aria-pressed={toggle ? active : undefined}
        onClick={toggle ? () => toggle(surface) : undefined} onKeyDown={toggle ? event => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); toggle(surface); } } : undefined}>
        <title>{surfaceNames[surface]}</title>
        <path d={path} fill={active ? '#0f766e' : marks.length ? dentalConditions[marks.at(-1)!.condition as keyof typeof dentalConditions][1] : 'var(--tooth-crown)'} fillOpacity={marks.length ? .8 : 1}
          stroke={active ? '#0d9488' : '#8293a5'} strokeWidth={active ? 3 : 1.4} strokeDasharray={marks.some(mark => mark.phase === 'planned') ? '3 2' : undefined} />
        <text x={x} y={y} textAnchor="middle" fill={active || marks.length ? '#fff' : 'currentColor'} fontSize="8">{!toggle && marks.length ? marks.map(item => dentalConditions[item.condition as keyof typeof dentalConditions][2]).join('·').slice(0, 5) : surface}</text>
      </g>;
    })}
  </svg>;
}
const conditionSignature = (conditions: Condition[]) => JSON.stringify(conditions.map(item => ({ ...item, surfaces: [...item.surfaces].sort() })).map(item => JSON.stringify(item)).sort());
function modifiedTeeth(a: Tooth[], b: Tooth[]) {
  return [...new Set([...a, ...b].map(tooth => tooth.fdi))].sort((x, y) => x - y)
    .filter(fdi => {
      const previous = a.find(tooth => tooth.fdi === fdi);
      const next = b.find(tooth => tooth.fdi === fdi);
      return (previous?.comment ?? '') !== (next?.comment ?? '') ||
        conditionSignature(previous?.conditions ?? []) !== conditionSignature(next?.conditions ?? []);
    });
}
const blankCondition = (): Condition => ({ condition: 'decay', phase: 'observed', notes: '', observed: rome().toFormat('yyyy-MM-dd'), surfaces: [] });
type Draft = { base: number; teeth: Tooth[] };

function PerformedTreatments({ teeth, revision, onOpen }: {
  teeth: Tooth[]; revision: string; onOpen: (fdi: number) => void;
}) {
  const entries = teeth.flatMap(tooth => tooth.conditions
    .filter(item => item.phase === 'performed')
    .map(item => ({ fdi: tooth.fdi, item })))
    .sort((a, b) => a.fdi - b.fdi || b.item.observed.localeCompare(a.item.observed));
  const total = new Set(entries.map(entry => entry.fdi)).size;
  return <section className="card treatments" aria-labelledby="performed-title">
    <div className="treatment-heading">
      <h2 id="performed-title">Interventi eseguiti per dente <span>{entries.length}</span></h2>
      <small>{revision && 'Revisione ' + revision + ' · '}{total === 1 ? '1 dente trattato' : total + ' denti trattati'}</small>
    </div>
    {!entries.length ? <p className="muted">Nessun intervento registrato come effettuato.</p> :
      <div className="table-scroll"><table aria-labelledby="performed-title">
        <thead><tr><th>Dente</th><th>Intervento</th><th>Data</th><th>Superfici</th><th>Note cliniche</th><th aria-label="Dettaglio" /></tr></thead>
        <tbody>{entries.map(({ fdi, item }, index) => (
          <tr key={index} onClick={() => onOpen(fdi)}>
            <td><button type="button" aria-label={`Apri dente ${fdi} · ${conditionLabel(item.condition)}`}><b>{fdi}</b>{toothName(fdi)}</button></td>
            <td><Check size={15} />{conditionLabel(item.condition)}</td>
            <td>{date(item.observed)}</td>
            <td>{item.surfaces.map(id => surfaceNames[id] ?? id).join(', ') || '—'}</td>
            <td>{item.notes || '—'}</td>
            <td><ChevronRight size={16} /></td>
          </tr>
        ))}</tbody>
      </table></div>}
  </section>;
}

export function Odontogram({ patient }: { patient: Patient }) {
  const cache = useQueryClient();
  const endpoint = `/patients/${patient.id}/odontogram`;
  const key = ['odontogram', patient.id];
  const latest = useQuery({ queryKey: key, queryFn: () => api<Chart>(endpoint) });
  const [revision, setRevision] = useState('');
  const previous = useQuery({ queryKey: [...key, revision], queryFn: () => api<Chart>(`${endpoint}?version=${revision}`), enabled: Boolean(revision) });
  const [draft, setDraft] = useState<Draft>();
  const [discard, setDiscard] = useState(false);
  const inFlight = useRef(false);
  const [undo, setUndo] = useState<Tooth[][]>([]);
  const [redo, setRedo] = useState<Tooth[][]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [multiple, setMultiple] = useState(false);
  const [editing, setEditing] = useState(true);
  const [dentition, setDentition] = useState('permanent');
  const [view, setView] = useState('anatomy');
  const [curved, setCurved] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [legend, setLegend] = useState(false);
  const [compare, setCompare] = useState(false);
  const [condition, setCondition] = useState<Condition>(blankCondition);
  const forms = useRef(new Map<number, Condition>());
  const [replace, setReplace] = useState<number>();
  const [localError, setLocalError] = useState<string>();
  const current = revision ? previous.data : latest.data;
  const chart = revision ? current?.teeth ?? [] : draft?.teeth ?? current?.teeth ?? [];
  const focus = selected.at(-1);
  const focusedTooth = chart.find(tooth => tooth.fdi === focus);
  const focusedConditions = focusedTooth?.conditions ?? [];
  const editable = editing && !revision;
  const changes = revision && compare ? modifiedTeeth(chart, latest.data?.teeth ?? []) : [];
  const blocker = useBlocker(Boolean(draft));
  useEffect(() => {
    if (!draft) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);
  const save = useMutation({
    mutationFn: (snapshot: Draft) => api<Chart>(endpoint, 'PUT', { baseVersion: snapshot.base, teeth: snapshot.teeth }),
    onSuccess: (data, saved) => {
      cache.setQueryData(key, data);
      setDraft(local => local && local !== saved ? { ...local, base: data.version?.number ?? saved.base } : undefined);
    },
    onSettled: () => { inFlight.current = false; },
  });
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  const failed = Boolean(save.error && (conflict || save.variables === draft));
  const mutate = save.mutate;
  const flush = useCallback(() => {
    if (!draft || inFlight.current || conflict) return;
    inFlight.current = true;
    mutate(draft);
  }, [draft, conflict, mutate]);
  useEffect(() => {
    if (!draft || save.isPending || failed) return;
    if (blocker.state === 'blocked') { flush(); return; }
    const timer = window.setTimeout(flush, 800);
    return () => window.clearTimeout(timer);
  }, [draft, failed, flush, blocker.state, save.isPending]);
  useEffect(() => {
    if (blocker.state === 'blocked' && !draft) blocker.proceed();
  }, [blocker, draft]);
  function discardDraft() {
    if (blocker.state === 'blocked') { blocker.proceed(); return; }
    setDraft(undefined);
    setUndo([]); setRedo([]); setReplace(undefined);
    setDiscard(false);
    save.reset();
    void cache.invalidateQueries({ queryKey: key });
  }
  function setChart(next: Tooth[]) { setDraft({ base: draft?.base ?? current?.version?.number ?? 0, teeth: next }); }
  function changeChart(next: Tooth[]) { setUndo(items => [...items, chart]); setRedo([]); setChart(next); }
  function reverse(forward: boolean) {
    const stack = forward ? redo : undo;
    const target = stack.at(-1);
    if (!target) return;
    if (forward) { setRedo(stack.slice(0, -1)); setUndo([...undo, chart]); }
    else { setUndo(stack.slice(0, -1)); setRedo([...redo, chart]); }
    // L'annullamento riguarda le rilevazioni; il testo del dente usa l'annullamento nativo dell'editor.
    const currentComments = new Map(chart.map(tooth => [tooth.fdi, tooth.comment]));
    const next = target.map(tooth => ({ ...tooth, comment: currentComments.get(tooth.fdi) ?? '' }));
    for (const tooth of chart) {
      if (tooth.comment && !next.some(item => item.fdi === tooth.fdi)) next.push({ ...tooth, conditions: [] });
    }
    setChart(next); if (replace !== undefined) setCondition(blankCondition()); setReplace(undefined);
  }
  function changeSelection(next: number[]) {
    if (editable && focus && selected.length === 1 && replace === undefined) forms.current.set(focus, condition);
    setSelected(next);
    setCondition(next.length === 1 ? forms.current.get(next[0]) ?? blankCondition() : blankCondition());
    setReplace(undefined);
    setLocalError(undefined);
  }
  function select(fdi: number) {
    if (!multiple) {
      if (detailOpen) flush();
      setDetailOpen(true);
    }
    changeSelection(multiple ? selected.includes(fdi) ? selected.filter(n => n !== fdi) : [...selected, fdi] : [fdi]);
  }
  function closeDetail() {
    if (!failed) flush();
    setDetailOpen(false);
    changeSelection([]);
  }
  function addCondition() {
    if (!selected.length) return;
    if (!condition.observed) { setLocalError('Inserisci la data della rilevazione.'); return; }
    if (['decay','filling','sealant'].includes(condition.condition) && !condition.surfaces.length) { setLocalError('Seleziona almeno una superficie.'); return; }
    const targets = replace === undefined ? selected : [focus!];
    if (targets.some(fdi => condition.surfaces.some(surface => !toothSurfaces(fdi).includes(surface)))) {
      setLocalError('Una superficie selezionata non è disponibile per tutti i denti.'); return;
    }
    const next = chart.filter(tooth => !targets.includes(tooth.fdi));
    for (const fdi of targets) {
      const items = [...(chart.find(tooth => tooth.fdi === fdi)?.conditions ?? [])];
      if (replace === undefined) items.push(condition); else items[replace] = condition;
      if (incompatibleConditions(items)) { setLocalError(`La condizione non è compatibile con le rilevazioni presenti sul dente ${fdi}.`); return; }
      if (items.length > 40) { setLocalError(`Il dente ${fdi} ha già il numero massimo di condizioni.`); return; }
      next.push({ fdi, conditions: items, comment: chart.find(tooth => tooth.fdi === fdi)?.comment ?? '' });
    }
    for (const fdi of targets) forms.current.delete(fdi);
    changeChart(next); setReplace(undefined); setCondition(blankCondition()); setLocalError(undefined);
  }
  function remove(index: number) {
    changeChart(chart.map(tooth => tooth.fdi === focus ? { ...tooth, conditions: tooth.conditions.filter((_, n) => n !== index) } : tooth));
    if (replace !== undefined) setCondition(blankCondition());
    setReplace(undefined); setLocalError(undefined);
  }
  function updateComment(fdi: number, comment: string) {
    setChart([...chart.filter(tooth => tooth.fdi !== fdi), { fdi, conditions: focusedConditions, comment }]);
  }
  if (latest.isPending) return <Loading />;
  if (latest.error) return <ErrorBox error={latest.error} />;
  const rows = dentition === 'mixed' ? [permanent[0], primary[0], primary[1], permanent[1]] : dentition === 'deciduous' ? primary : permanent;
  const order = rows.flat();
  const position = focus ? order.indexOf(focus) : -1;
  const count = (phase: string) => chart.filter(tooth => order.includes(tooth.fdi) && tooth.conditions.some(item => item.phase === phase && item.condition !== 'healthy')).length;
  function toggleSurface(surface: string) {
    setLocalError(undefined);
    setCondition(item => ({ ...item, surfaces: item.surfaces.includes(surface) ? item.surfaces.filter(value => value !== surface) : [...item.surfaces, surface] }));
  }
  return <>
  <section className="card odontogram">
    <div className="section-title chart-heading"><div><h2>Odontogramma</h2><small>{current?.version ? `Revisione ${current.version.number} · ${stamp(current.version.created)}` : 'Nessuna valutazione registrata'}</small></div>
      <div className="inline"><span className="chart-save-state" role="status">{failed ? 'Modifiche non salvate' : draft ? 'Salvataggio automatico…' : current?.version ? 'Odontogramma aggiornato' : 'Salvataggio automatico attivo'}</span><Button onClick={() => window.print()} title="Apri la stampa e scegli Salva come PDF"><FileDown size={16} /> Esporta PDF</Button></div>
    </div>
    <div className="filters chart-toolbar">
      <Field label="Dentizione"><select value={dentition} onChange={event => { setDentition(event.target.value); changeSelection([]); }}><option value="permanent">Permanente</option><option value="deciduous">Decidua</option><option value="mixed">Mista</option></select></Field>
      <Field label="Disposizione"><select value={curved ? 'arch' : 'flat'} onChange={event => setCurved(event.target.value === 'arch')}><option value="arch">Ad arco</option><option value="flat">In linea</option></select></Field>
      <Field label="Vista"><select value={view} onChange={event => setView(event.target.value)}><option value="both">Anatomia e superfici</option><option value="anatomy">Anatomica</option><option value="surfaces">Superfici</option></select></Field>
      <Field label="Revisione"><select value={revision} onChange={event => { setRevision(event.target.value); changeSelection([]); }}><option value="">Attuale</option>{latest.data?.history.map(item => <option value={item.number} key={item.id}>#{item.number} · {stamp(item.created)} · {item.author}</option>)}</select></Field>
      <Field label="Modalità"><select value={editing ? 'edit' : 'read'} onChange={event => setEditing(event.target.value === 'edit')} disabled={Boolean(revision)}><option value="edit">Modifica</option><option value="read">Sola lettura</option></select></Field>
      <label className="check"><input type="checkbox" checked={multiple} onChange={event => { setMultiple(event.target.checked); if (!event.target.checked) changeSelection(selected.slice(-1)); }} /> Selezione multipla</label>
      <Button title="Annulla modifica della rilevazione" aria-label="Annulla modifica della rilevazione" disabled={!editable || !undo.length} onClick={() => reverse(false)}><Undo2 size={16} /></Button>
      <Button title="Ripristina modifica della rilevazione" aria-label="Ripristina modifica della rilevazione" disabled={!editable || !redo.length} onClick={() => reverse(true)}><Redo2 size={16} /></Button>
      <Button aria-label="Riduci zoom" title="Riduci zoom" onClick={() => setZoom(value => Math.max(75, value - 25))}><Minus size={16} /></Button>
      <Button title="Azzera zoom" aria-label="Azzera zoom" onClick={() => setZoom(100)}><RotateCcw size={14} /> {zoom}%</Button>
      <Button aria-label="Aumenta zoom" title="Aumenta zoom" onClick={() => setZoom(value => Math.min(175, value + 25))}><Plus size={16} /></Button>
      <Button aria-expanded={legend} onClick={() => setLegend(!legend)}>Legenda</Button>
      {revision && <label className="check"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} /> Confronta con l’attuale</label>}
    </div>
    {(legend || revision && compare) && <div className="chart-legend">
      {legend && <><span>○ Non valutato</span>{Object.entries(dentalConditions).map(([id, [label, color, icon]]) => <span key={id}><b style={{ color }}>{icon}</b> {label}</span>)}<p>Contorno tratteggiato per superfici pianificate. O = occlusale, I = incisale, V = vestibolare, M = mesiale, D = distale, L = linguale, P = palatale.</p></>}
      {revision && compare && <div><strong>Denti modificati:</strong> {changes.length ? changes.join(', ') : 'nessuna differenza'}
        {changes.map(fdi => {
          const before = chart.find(tooth => tooth.fdi === fdi);
          const after = latest.data?.teeth.find(tooth => tooth.fdi === fdi);
          const describe = (tooth?: Tooth) => tooth?.conditions.map(item => `${conditionLabel(item.condition)} (${phaseLabel(item.phase)} ${item.surfaces.join('/')})`).join(', ') || 'Non valutato';
          return <div key={fdi}><b>{fdi}</b> · Revisione: {describe(before)} → Attuale: {describe(after)}
            {(before?.comment ?? '') !== (after?.comment ?? '') && <p>Commento: {before?.comment || '—'} → {after?.comment || '—'}</p>}</div>;
        })}</div>}
    </div>}
    <div className="chart-phase-legend" aria-label="Numero di denti per stato">
      <span className="done"><Check size={14} /> Trattati · {count('performed')}</span>
      <span className="planned"><Clock size={14} /> Da eseguire · {count('planned')}</span>
      <span className="observed"><AlertCircle size={14} /> Osservati · {count('observed')}</span>
      {multiple && focus && <button className="tooth-jump" type="button" onClick={() => setDetailOpen(true)}>Apri dettaglio · {selected.length} selezionati</button>}
    </div>
    {failed && <div className="stack"><ErrorBox error={save.error} /><div className="inline">
      {conflict ? <Button onClick={() => setDiscard(true)}>Ricarica ultima revisione</Button> : <Button onClick={flush}>Riprova salvataggio</Button>}
      {blocker.state === 'blocked' && <><Button onClick={() => blocker.reset()}>Resta nella scheda</Button><Button variant="danger" onClick={() => setDiscard(true)}>Esci senza salvare</Button></>}
    </div></div>}{revision && previous.error && <ErrorBox error={previous.error} />}{revision && previous.isPending && <Loading />}
    <div className="chart-layout">
      <div className="chart-scroll">
        <div className={curved ? "chart-canvas curved" : "chart-canvas"} data-view={view} style={{ width: `${zoom}%`, '--arch-width': `${zoom * 7.1}px` } as CSSProperties}>
          <div className="chart-orientation"><span>Destra del paziente</span><strong>FDI · {patient.firstName} {patient.lastName}</strong><span>Sinistra del paziente</span></div>
          {rows.map(row => <div key={row[0]} data-size={row.length} className={upper(row[0]) ? "arc" : "arc lower"}>
            <p><b>Q{Math.floor(row[0] / 10)}</b>{upper(row[0]) ? 'Arcata superiore' : 'Arcata inferiore'} {dentition === 'mixed' ? row[0] < 50 ? '· permanente' : '· decidua' : ''}<b>Q{Math.floor(row[row.length - 1] / 10)}</b></p>
            <div className="teeth-row" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
              {row.map((fdi, column) => {
                const tooth = chart.find(tooth => tooth.fdi === fdi);
                const items = tooth?.conditions ?? [];
                const updated = current?.toothDates[fdi];
                const done = items.some(item => item.phase === 'performed');
                const planned = items.some(item => item.phase === 'planned');
                const observed = items.some(item => item.phase === 'observed' && item.condition !== 'healthy');
                const tone = observed ? 'observed' : planned ? 'planned' : done ? 'done' : undefined;
                const hint = `${fdi} · ${toothName(fdi)} · ${items.map(item => `${conditionLabel(item.condition)} (${phaseLabel(item.phase)})`).join(', ') || 'Non valutato'}${tooth?.comment ? ' · Con commento' : ''}${updated ? ` · Ultima modifica ${stamp(updated)}` : ''}`;
                const bridge = items.find(item => item.condition === 'bridge' && chart.find(tooth => tooth.fdi === row[column + 1])?.conditions.some(next => next.condition === 'bridge' && next.phase === item.phase));
                return <div key={fdi} style={curved ? archPosition(column, row.length, upper(fdi)) : undefined} className={`tooth-cell ${column === row.length / 2 ? 'quadrant' : ''} ${bridge ? 'bridge' : ''} ${changes.includes(fdi) ? 'changed' : ''}`}>
                  <button type="button" className="tooth-button" data-selected={selected.includes(fdi)} data-tone={tone} aria-label={hint} aria-pressed={selected.includes(fdi)} title={hint} onClick={() => select(fdi)}>
                    <strong>{fdi}</strong>{view !== 'surfaces' && <Anatomy fdi={fdi} conditions={items} />}{view !== 'anatomy' && <SurfaceSvg fdi={fdi} conditions={items} />}
                    <span className="tooth-marks">
                      {done && <Check size={13} className="done" aria-hidden="true" />}
                      {planned && <Clock size={13} className="planned" aria-hidden="true" />}
                      {observed && <AlertCircle size={13} className="observed" aria-hidden="true" />}
                      {tooth?.comment && <MessageSquare size={12} aria-hidden="true" />}
                    </span>
                  </button>
                </div>;
              })}
            </div>
          </div>)}
        </div>
      </div>
      {!focus && <p className="chart-tip">Seleziona un dente per vedere le rilevazioni{editable && ' o aggiungere una condizione'}.</p>}
      {focus && detailOpen && <Dialog.Root open onOpenChange={open => { if (!open) closeDetail(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay tooth-overlay" />
          <Dialog.Content className="tooth-panel tooth-dialog" onOpenAutoFocus={event => {
            if (noteRef.current) { event.preventDefault(); noteRef.current.focus(); }
          }}>
        <div className="tooth-heading">
          <strong>{focus}</strong>
          <div><Dialog.Title asChild><h3>Dente {focus} · {toothName(focus)}</h3></Dialog.Title><Dialog.Description asChild><small>{upper(focus) ? 'Superiore' : 'Inferiore'} · {[1,4,5,8].includes(Math.floor(focus / 10)) ? 'Destra' : 'Sinistra'} del paziente · {patient.firstName} {patient.lastName}</small></Dialog.Description></div>
          {selected.length > 1 && <b>Selezionati: {selected.join(', ')}</b>}
          <div className="inline">
            {!multiple && <>
              <Button aria-label="Dente precedente" title="Dente precedente" disabled={position <= 0} onClick={() => select(order[position - 1])}><ChevronLeft size={17} /></Button>
              <Button aria-label="Dente successivo" title="Dente successivo" disabled={position === order.length - 1} onClick={() => select(order[position + 1])}><ChevronRight size={17} /></Button>
            </>}
            <Button variant="ghost" aria-label="Chiudi dettaglio" title="Chiudi dettaglio" onClick={closeDetail}><X size={18} /></Button>
          </div>
        </div>
        <div className="tooth-comment">
          {editable ? <Field label={`Commento sul dente ${focus}`}><textarea key={focus} ref={noteRef} autoFocus rows={3} placeholder="Scrivi qui una nota…" maxLength={4000} value={focusedTooth?.comment ?? ''} onChange={event => updateComment(focus, event.target.value)} /></Field> :
            <><h4>Commento sul dente {focus}</h4><p>{focusedTooth?.comment || 'Nessun commento'}</p></>}
        </div>

        {editable && <div className="note-feedback" role="status">
          {failed ? <><ErrorBox error={save.error} />{!conflict && <Button onClick={flush}>Riprova salvataggio</Button>}</> :
            draft || save.isPending ? 'Salvataggio in corso…' : <><Check size={15} /> {focusedTooth?.comment ? 'Nota salvata' : 'Salvataggio automatico attivo'}</>}
        </div>}
        <div className="tooth-workspace">
          <div className="tooth-map">
            <h4>Superfici del {focus}</h4>
        <div className="tooth-preview"><Anatomy fdi={focus} conditions={focusedConditions} /><SurfaceSvg fdi={focus} conditions={focusedConditions} selected={editable ? condition.surfaces : []} toggle={editable ? toggleSurface : undefined} /></div>

            {editable && <div className="surface-keys">{toothSurfaces(focus).map(id =>
              <button type="button" key={id} aria-pressed={condition.surfaces.includes(id)} onClick={() => toggleSurface(id)}><b>{id}</b>{surfaceNames[id]}</button>
            )}</div>}
          </div>
        {editable && <div className="condition-editor"><h4>{replace !== undefined ? "Rettifica sul " + focus : selected.length > 1 ? "Nuova condizione su " + selected.length + " denti" : "Nuova condizione"}</h4>
          <Field label="Condizione"><select value={condition.condition} onChange={event => setCondition(item => ({ ...item, condition: event.target.value, phase: event.target.value === 'extraction' ? 'planned' : item.phase }))}>{Object.entries(dentalConditions).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}</select></Field>
          <Field label="Stato clinico"><select value={condition.phase} disabled={condition.condition === 'extraction'} onChange={event => setCondition(item => ({ ...item, phase: event.target.value }))}>{Object.entries(phases).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
          <Field label="Data della rilevazione"><input type="date" value={condition.observed} onChange={event => setCondition(item => ({ ...item, observed: event.target.value }))} /></Field>
          <Field label="Note cliniche"><textarea rows={2} maxLength={4000} value={condition.notes} onChange={event => setCondition(item => ({ ...item, notes: event.target.value }))} /></Field>
          {localError && <p role="alert" className="error">{localError}</p>}
          <small className="muted">Conferma la condizione per registrarla insieme alle sue note cliniche.</small>
          <Button variant="primary" onClick={addCondition}>{replace === undefined ? 'Aggiungi condizione' : 'Applica rettifica'}</Button>
          {replace !== undefined && <Button onClick={() => { setReplace(undefined); setCondition(blankCondition()); setLocalError(undefined); }}>Annulla rettifica</Button>}
        </div>}

          <div className="tooth-record">
            <h4>Rilevazioni · {focusedConditions.length}</h4>
        <div>{focusedConditions.length ? focusedConditions.map((item, index) => <div key={index} className="condition-row">
          <strong>{conditionLabel(item.condition)}</strong><small>{phaseLabel(item.phase)} · {rome(item.observed).toFormat('dd/MM/yyyy')}{item.surfaces.length ? ` · ${item.surfaces.join(', ')}` : ''}</small>{item.notes && <p>{item.notes}</p>}
          {editable && <div className="inline"><Button variant="ghost" onClick={() => { setReplace(index); setCondition(item); setLocalError(undefined); }}>Modifica</Button><Button variant="ghost" onClick={() => remove(index)}>Rimuovi</Button></div>}
        </div>) : <p className="muted">Non valutato</p>}</div>

        <details><summary>Storico delle revisioni</summary>{latest.data?.history.length ? latest.data.history.map(item => <Button key={item.id} variant="ghost" onClick={() => { closeDetail(); setRevision(String(item.number)); }}>#{item.number} · {stamp(item.created)} · {item.author}</Button>) : <p className="muted">Nessuna revisione salvata.</p>}</details>

          </div>
        </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>}
    </div>
    {discard && <Confirm title="Scartare le modifiche locali?" description="Le modifiche non registrate andranno perse. Le revisioni salvate resteranno disponibili." action="Scarta modifiche" onClose={() => setDiscard(false)} onConfirm={discardDraft} />}
  </section>
  {current && (!revision || !previous.isError) ? <PerformedTreatments teeth={chart} revision={revision} onOpen={fdi => {
    if (!order.includes(fdi)) setDentition(fdi >= 50 ? 'deciduous' : 'permanent');
    setMultiple(false);
    changeSelection([fdi]);
    setDetailOpen(true);
  }} /> : null}
  </>;
}
