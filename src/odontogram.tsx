import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from 'react-router-dom';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Clock, X, FileDown, MessageSquare, Minus, Plus, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { dentalConditions, incompatibleConditions, phases, toothName, toothSurfaces, upper } from '../shared/domain.js';
import { ApiError, api, rome, stamp, type Chart, type Condition, type Patient, type Tooth } from './api';
import { Button, Confirm, ErrorBox, Field, Loading } from './components/ui';

const surfaceNames: Record<string, string> = { M: 'Mesiale', D: 'Distale', O: 'Occlusale', I: 'Incisale', V: 'Vestibolare', P: 'Palatale', L: 'Linguale' };
const permanent = [[18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28], [48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38]];
const primary = [[55,54,53,52,51,61,62,63,64,65], [85,84,83,82,81,71,72,73,74,75]];
const crowns = {
  incisor: 'M12 47 Q12 34 21 28 Q30 23 39 28 Q48 34 48 47 L45 60 Q30 64 15 60Z',
  canine: 'M12 45 Q14 30 25 27 Q34 23 44 31 Q49 42 46 49 L32 64 Q29 67 25 62Z',
  premolar: 'M9 43 Q10 29 22 27 Q29 26 33 29 Q44 22 50 36 Q53 46 47 53 Q43 64 33 57 Q22 64 16 54Z',
  molar: 'M6 38 Q8 25 21 27 Q29 22 36 27 Q48 23 53 33 Q58 44 50 50 Q48 61 38 59 Q29 64 21 59 Q11 61 9 50 Q4 47 6 38Z',
};
const roots = {
  incisor: 'M17 34 Q19 21 25 9 Q30 -1 34 7 Q39 21 43 34Z',
  canine: 'M16 34 Q22 17 26 5 Q30 -3 34 5 Q38 16 44 34Z',
  premolar: 'M12 34 Q15 18 20 7 Q24 1 27 9 L30 19 L34 9 Q39 1 42 10 L47 34Z',
  molar: 'M9 36 Q9 18 14 8 Q19 2 22 11 L26 22 L31 8 Q35 2 38 10 L40 19 L45 8 Q50 1 52 12 L51 36Z',
};
const regions = ['M8 9L21 23L21 42L8 54Q2 33 8 9Z', 'M52 9Q58 33 52 54L39 42L39 23Z', 'M21 23H39V42H21Z', 'M8 9Q30 0 52 9L39 23H21Z', 'M8 54L21 42H39L52 54Q30 64 8 54Z'];
const conditionLabel = (key: string) => dentalConditions[key as keyof typeof dentalConditions]?.[0] ?? key;
const phaseLabel = (key: string) => phases[key as keyof typeof phases] ?? key;

function Anatomy({ fdi, conditions }: { fdi: number; conditions: Condition[] }) {
  const index = fdi % 10;
  const kind = index <= 2 ? 'incisor' : index === 3 ? 'canine' : index <= 5 && fdi < 50 ? 'premolar' : 'molar';
  const has = (key: string) => conditions.some(item => item.condition === key && item.phase !== 'planned');
  const absent = ['missing','extracted','impacted','unerupted'].some(has);
  return <svg viewBox="0 0 60 69" className="tooth-anatomy" aria-hidden="true">
    <g transform={upper(fdi) ? '' : 'translate(0 69) scale(1 -1)'} strokeWidth="1.5" strokeLinejoin="round">
      {has('implant') ? <g stroke="#475569" fill="none"><path d="M25 29L27 5H33L35 29Z" /><path d="M24 25L36 22M25 19L35 16M26 13L34 10" /></g> :
        <path d={roots[kind]} fill={has('root') ? '#fbbf24' : 'var(--tooth-root)'} stroke="#94a3b8" strokeDasharray={absent ? '3 3' : undefined} />}
      <path data-crown d={crowns[kind]} fill={has('crown') ? '#c4b5fd' : absent ? 'none' : 'var(--tooth-crown)'} stroke={has('crown') ? '#7c3aed' : '#8293a5'} strokeDasharray={absent ? '3 3' : undefined} />
      {!absent && <path d="M15 42Q30 34 46 42" stroke="#94a3b8" opacity=".45" fill="none" />}
      {has('rootCanal') && <path d={kind === 'molar' ? 'M15 11L24 36H42L48 10M33 35L34 10' : 'M29 9L30 44'} stroke="#be185d" fill="none" strokeWidth="2" />}
      {has('fracture') && <path d="M26 31L33 38L25 44L35 53L30 60" fill="none" stroke="#b45309" strokeWidth="2" />}
      {conditions.some(item => item.condition === 'extraction') && <path d="M11 20L49 57M49 20L11 57" stroke="#dc2626" strokeWidth="3" strokeDasharray="5 2" />}
    </g>
  </svg>;
}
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
  const [multiple, setMultiple] = useState(false);
  const [editing, setEditing] = useState(true);
  const [dentition, setDentition] = useState('permanent');
  const [view, setView] = useState('anatomy');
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
    if (!multiple && focus === fdi) {
      document.getElementById('tooth-detail')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    changeSelection(multiple ? selected.includes(fdi) ? selected.filter(n => n !== fdi) : [...selected, fdi] : [fdi]);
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
  return <section className="card odontogram">
    <div className="section-title chart-heading"><div><h2>Odontogramma</h2><small>{current?.version ? `Revisione ${current.version.number} · ${stamp(current.version.created)}` : 'Nessuna valutazione registrata'}</small></div>
      <div className="inline"><span className="chart-save-state" role="status">{failed ? 'Modifiche non salvate' : draft ? 'Salvataggio automatico…' : current?.version ? 'Odontogramma aggiornato' : 'Salvataggio automatico attivo'}</span><Button onClick={() => window.print()} title="Apri la stampa e scegli Salva come PDF"><FileDown size={16} /> Esporta PDF</Button></div>
    </div>
    <div className="filters chart-toolbar">
      <Field label="Dentizione"><select value={dentition} onChange={event => { setDentition(event.target.value); changeSelection([]); }}><option value="permanent">Permanente</option><option value="deciduous">Decidua</option><option value="mixed">Mista</option></select></Field>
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
      {focus && <button className="tooth-jump" type="button" onClick={() => document.getElementById('tooth-detail')?.scrollIntoView({ block: 'nearest' })}>Vai al dettaglio · {focus} ↓</button>}
    </div>
    {failed && <div className="stack"><ErrorBox error={save.error} /><div className="inline">
      {conflict ? <Button onClick={() => setDiscard(true)}>Ricarica ultima revisione</Button> : <Button onClick={flush}>Riprova salvataggio</Button>}
      {blocker.state === 'blocked' && <><Button onClick={() => blocker.reset()}>Resta nella scheda</Button><Button variant="danger" onClick={() => setDiscard(true)}>Esci senza salvare</Button></>}
    </div></div>}{revision && previous.error && <ErrorBox error={previous.error} />}{revision && previous.isPending && <Loading />}
    <div className="chart-layout">
      <div className="chart-scroll">
        <div className="chart-canvas" style={{ width: `${zoom}%` }}>
          <div className="chart-orientation"><span>Destra del paziente</span><strong>FDI · {patient.firstName} {patient.lastName}</strong><span>Sinistra del paziente</span></div>
          {rows.map(row => <div key={row[0]} className={upper(row[0]) ? "arc" : "arc lower"}>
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
                return <div key={fdi} className={`tooth-cell ${column === row.length / 2 ? 'quadrant' : ''} ${bridge ? 'bridge' : ''} ${changes.includes(fdi) ? 'changed' : ''}`}>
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
      {focus && <aside id="tooth-detail" className="tooth-panel" aria-label="Dettaglio dente">
        <div className="tooth-heading">
          <strong>{focus}</strong>
          <div><h3>{toothName(focus)}</h3><small>{upper(focus) ? 'Superiore' : 'Inferiore'} · {[1,4,5,8].includes(Math.floor(focus / 10)) ? 'Destra' : 'Sinistra'} del paziente</small></div>
          {selected.length > 1 && <b>Selezionati: {selected.join(', ')}</b>}
          <div className="inline">
            {!multiple && <>
              <Button aria-label="Dente precedente" title="Dente precedente" disabled={position <= 0} onClick={() => select(order[position - 1])}><ChevronLeft size={17} /></Button>
              <Button aria-label="Dente successivo" title="Dente successivo" disabled={position === order.length - 1} onClick={() => select(order[position + 1])}><ChevronRight size={17} /></Button>
            </>}
            <Button variant="ghost" aria-label="Chiudi dettaglio" title="Chiudi dettaglio" onClick={() => changeSelection([])}><X size={18} /></Button>
          </div>
        </div>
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
          <small className="muted">Conferma la condizione per salvarla. Il commento sul dente si salva automaticamente.</small>
          <Button variant="primary" onClick={addCondition}>{replace === undefined ? 'Aggiungi condizione' : 'Applica rettifica'}</Button>
          {replace !== undefined && <Button onClick={() => { setReplace(undefined); setCondition(blankCondition()); setLocalError(undefined); }}>Annulla rettifica</Button>}
        </div>}

          <div className="tooth-record">
            <h4>Rilevazioni · {focusedConditions.length}</h4>
        <div>{focusedConditions.length ? focusedConditions.map((item, index) => <div key={index} className="condition-row">
          <strong>{conditionLabel(item.condition)}</strong><small>{phaseLabel(item.phase)} · {rome(item.observed).toFormat('dd/MM/yyyy')}{item.surfaces.length ? ` · ${item.surfaces.join(', ')}` : ''}</small>{item.notes && <p>{item.notes}</p>}
          {editable && <div className="inline"><Button variant="ghost" onClick={() => { setReplace(index); setCondition(item); setLocalError(undefined); }}>Modifica</Button><Button variant="ghost" onClick={() => remove(index)}>Rimuovi</Button></div>}
        </div>) : <p className="muted">Non valutato</p>}</div>

        <div className="stack tooth-comment">
          {editable ? <Field label={`Commento sul dente ${focus}`}><textarea rows={2} maxLength={4000} value={focusedTooth?.comment ?? ''} onChange={event => updateComment(focus, event.target.value)} /></Field> :
            <><h4>Commento sul dente {focus}</h4><p>{focusedTooth?.comment || 'Nessun commento'}</p></>}
        </div>

        <details><summary>Storico delle revisioni</summary>{latest.data?.history.length ? latest.data.history.map(item => <Button key={item.id} variant="ghost" onClick={() => setRevision(String(item.number))}>#{item.number} · {stamp(item.created)} · {item.author}</Button>) : <p className="muted">Nessuna revisione salvata.</p>}</details>

          </div>
        </div>
      </aside>}
    </div>
    {discard && <Confirm title="Scartare le modifiche locali?" description="Le modifiche non registrate andranno perse. Le revisioni salvate resteranno disponibili." action="Scarta modifiche" onClose={() => setDiscard(false)} onConfirm={discardDraft} />}
  </section>;
}
