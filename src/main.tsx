import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, LayoutDashboard, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Plus, Settings as SettingsIcon, ShieldCheck, Sun, Users, UserRoundPlus } from 'lucide-react';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './style.css';
import studioMark from './assets/studio-mark.png';
import studioLockup from './assets/studio-lockup.png';
import studioWordmark from './assets/studio-wordmark.png';
import { api, rome, type Appointment, type OpenAppointment, type OpenPatient, type Patient, type Settings } from './api';
import { Agenda, Dashboard } from './agenda';
import { AppointmentForm, PatientForm, PatientSearch } from './forms';
import { PatientDetails, Patients } from './patients';
import { Button, ErrorBox, Field, Loading, ToastProvider, useToast } from './components/ui';
const SettingsPage = lazy(() => import('./settings').then(module => ({ default: module.SettingsPage })));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15000 } } });
const links = [
  ['/dashboard', 'Dashboard', LayoutDashboard], ['/agenda', 'Agenda', CalendarDays],
  ['/pazienti', 'Pazienti', Users], ['/impostazioni', 'Impostazioni', SettingsIcon],
] as const;
function Login({ setup, encrypted, pinAvailable, authenticated }: { setup: boolean; encrypted?: boolean; pinAvailable?: boolean; unlockedUntil?: number; authenticated: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const login = useMutation({
    mutationFn: async () => {
      if (setup && password !== confirm) throw new Error('I due valori non coincidono.');
      return api(`/auth/${setup ? 'setup' : 'login'}`, 'POST', { password });
    }, onSuccess: authenticated,
  });
  return <main className="login-screen"><div className="login-card card stack">
    <div className="brand login-brand"><img src={studioLockup} alt="Studio" /><small>GESTIONALE ODONTOIATRICO</small></div>
    <div><h1>{encrypted ? 'Sblocca il database' : setup ? 'Configura Studio' : 'Accedi a Studio'}</h1><p className="muted">{pinAvailable ? 'Usa il PIN di 4 cifre o la password del database.' : encrypted ? 'Inserisci la password del database. L’accesso resta attivo fino a mezzanotte, salvo uscita o arresto di Studio.' : setup ? 'Usa un PIN di 6 cifre o una password di almeno 12 caratteri.' : 'Inserisci il PIN o la password di questo database.'}</p></div>
    <form className="stack" onSubmit={event => { event.preventDefault(); login.mutate(); }}>
      <Field label={pinAvailable ? "PIN o password" : encrypted ? "Password" : "PIN o password"}><input autoFocus type="password" required maxLength={256} autoComplete={setup ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} /></Field>
      {setup && <Field label="Conferma PIN o password"><input type="password" required maxLength={256} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} /></Field>}
      {login.error && <ErrorBox error={login.error} />}<Button type="submit" variant="primary" disabled={login.isPending}>{setup ? 'Configura e accedi' : 'Accedi'}</Button>
    </form>
    <small className="inline muted"><ShieldCheck size={16} /> Accesso locale · Nessun servizio cloud</small>
  </div></main>;
}
function Workspace({ settings, signedOut }: { settings: Settings; signedOut: () => void }) {
  const [compact, setCompact] = useState(false);
  const [patientDialog, setPatientDialog] = useState<{ patient?: Patient; onSaved?: (value: Patient) => void }>();
  const [appointmentDialog, setAppointmentDialog] = useState<{ appointment?: Appointment; patient?: Patient; start?: string; end?: string }>();
  const [online, setOnline] = useState(true);
  const location = useLocation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const toast = useToast();
  const openPatient: OpenPatient = (patient, onSaved) => setPatientDialog({ patient, onSaved });
  const openAppointment: OpenAppointment = (appointment, patient, start, end) => setAppointmentDialog({ appointment, patient, start, end });
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    return () => { delete document.documentElement.dataset.theme; };
  }, [settings.theme]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const theme = useMutation({
    mutationFn: () => api<Settings>('/settings', 'PUT', { ...settings, theme: settings.theme === 'light' ? 'dark' : 'light' }),
    onSuccess: data => cache.setQueryData(['settings'], data), onError: error => toast(error.message, true),
  });
  const logout = useMutation({ mutationFn: () => api('/auth/logout', 'POST'), onSuccess: signedOut, onError: error => toast(error.message, true) });
  const breadcrumb = links.find(([url]) => location.pathname.startsWith(url))?.[1] || 'Dashboard';
  return <div className={`workspace ${compact ? 'compact' : ''}`}>
    <aside className="sidebar">
      <Link to="/dashboard" className="brand" aria-label={`${settings.name} · Dashboard`}>
        <span className={`logo${settings.logo ? ' custom-logo' : ''}`}><img src={settings.logo || studioMark} alt="" /></span>
        <span>{settings.name === 'Studio' ? <img className="brand-wordmark" src={studioWordmark} alt="" /> : settings.name}<small>GESTIONALE ODONTOIATRICO</small></span>
      </Link>
      <Button className="collapse" variant="ghost" aria-label={compact ? 'Espandi menu' : 'Comprimi menu'} title={compact ? 'Espandi menu' : 'Comprimi menu'} onClick={() => setCompact(!compact)}>{compact ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</Button>
      <nav aria-label="Navigazione principale">{links.map(([url, label, Icon]) => <NavLink key={url} to={url} title={label}><Icon size={19} /><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom">
        <span className="local-state" title="Applicazione locale"><span className="status-dot" /> <span>{online ? 'In locale' : 'In locale · offline'}</span></span>
        <Button variant="ghost" title="Cambia tema" aria-label="Cambia tema" onClick={() => theme.mutate()} disabled={theme.isPending}>{settings.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}<span>{settings.theme === 'light' ? 'Tema scuro' : 'Tema chiaro'}</span></Button>
        <div className="operator"><span className="avatar">{settings.operator.slice(0, 2).toUpperCase()}</span><strong>{settings.operator}</strong></div>
        {settings.accessMode !== 'open' && <Button variant="ghost" aria-label="Esci" title="Esci" disabled={logout.isPending} onClick={() => logout.mutate()}><LogOut size={18} /><span>Esci</span></Button>}
      </div>
    </aside>
    <div className="workspace-body">
      <header className="app-header"><div className="breadcrumbs"><span>Studio</span><ChevronRight size={14} /><strong>{breadcrumb}</strong>{location.pathname.startsWith('/pazienti/') && <><ChevronRight size={14} /><span>Scheda</span></>}</div>
        <PatientSearch global onSelect={patient => navigate(`/pazienti/${patient.id}`)} />
        <div className="header-actions"><time>{rome().toFormat('dd/MM/yyyy')}</time><Button title="Nuovo paziente" aria-label="Nuovo paziente" onClick={() => openPatient()}><UserRoundPlus size={17} /><span>Nuovo paziente</span></Button><Button title="Nuovo appuntamento" aria-label="Nuovo appuntamento" variant="primary" onClick={() => openAppointment()}><Plus size={17} /><span>Nuovo appuntamento</span></Button></div>
      </header>
      <main className="main-content"><Routes>
        <Route path="/dashboard" element={<Dashboard open={openAppointment} patient={openPatient} />} />
        <Route path="/agenda" element={<Agenda open={openAppointment} settings={settings} />} />
        <Route path="/pazienti" element={<Patients open={openPatient} />} />
        <Route path="/pazienti/:id" element={<PatientDetails key={location.pathname} open={openPatient} appointment={openAppointment} />} />
        <Route path="/impostazioni" element={<Suspense fallback={<Loading />}><SettingsPage settings={settings} restored={signedOut} /></Suspense>} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes></main>
    </div>
    {patientDialog && <PatientForm {...patientDialog} onClose={() => setPatientDialog(undefined)} />}
    {appointmentDialog && <AppointmentForm {...appointmentDialog} settings={settings} onClose={() => setAppointmentDialog(undefined)} />}
  </div>;
}
function App() {
  const cache = useQueryClient();
  const auth = useQuery({ queryKey: ['auth'], queryFn: () => api<{ setup: boolean; encrypted?: boolean; pinAvailable?: boolean; unlockedUntil?: number; authenticated: boolean }>('/auth') });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings'), enabled: Boolean(auth.data?.authenticated) });
  function signedOut() {
    cache.setQueryData(['auth'], { setup: false, authenticated: false });
    cache.removeQueries({ predicate: query => query.queryKey[0] !== 'auth' });
    void cache.invalidateQueries({ queryKey: ['auth'] });
  }
  useEffect(() => {
    window.addEventListener('studio-expired', signedOut);
    return () => window.removeEventListener('studio-expired', signedOut);
  }, [cache]);
  const until = auth.data?.unlockedUntil;
  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const expire = () => {
      if (Date.now() >= until) signedOut();
    };
    const timer = window.setTimeout(expire, until - Date.now() + 50);
    window.addEventListener('focus', expire);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', expire); };
  }, [until, cache]);
  if (auth.error) return <ErrorBox error={auth.error} />;
  if (!auth.data) return <Loading />;
  if (!auth.data.authenticated) return <Login pinAvailable={auth.data.pinAvailable} encrypted={auth.data.encrypted} setup={auth.data.setup} authenticated={() => void auth.refetch()} />;
  if (settings.error) return <ErrorBox error={settings.error} />;
  if (!settings.data) return <Loading />;
  return <Workspace settings={settings.data} signedOut={signedOut} />;
}
const router = createBrowserRouter([{ path: '*', element: <App /> }]);
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>);
