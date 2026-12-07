import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, CalendarDays, Check, X } from 'lucide-react';
import { cloneElement, createContext, useContext, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { statuses } from '../../shared/domain.js';
import type { Patient } from '../api';
import { Button } from './button';

export { Button } from './button';
export function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const generated = useId();
  const id = children.props.id ?? generated;
  return <div className="field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>;
}
export function Drawer({ title, description, children, onClose, modal = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; modal?: boolean }) {
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className={modal ? 'drawer modal' : 'drawer'}>
        <div className="drawer-heading"><Dialog.Title>{title}</Dialog.Title><Dialog.Close asChild><Button variant="ghost" aria-label="Chiudi"><X size={19} /></Button></Dialog.Close></div>
        <Dialog.Description className={description ? 'muted' : 'sr-only'}>{description || title}</Dialog.Description>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
export function Confirm({ title, description, action, onClose, onConfirm }: { title: string; description: string; action: string; onClose: () => void; onConfirm: () => void }) {
  return <Drawer title={title} description={description} modal onClose={onClose}><div className="actions"><Button onClick={onClose}>Indietro</Button><Button variant="danger" onClick={onConfirm}>{action}</Button></div></Drawer>;
}
export function Badge({ status }: { status: string }) {
  const entry = statuses[status as keyof typeof statuses];
  return <span className="badge" style={{ '--badge': entry?.[1] || '#64748b' } as React.CSSProperties}>{entry?.[0] || (status === 'active' ? 'Attivo' : 'Archiviato')}</span>;
}
export function Avatar({ patient }: { patient: Pick<Patient, 'firstName' | 'lastName'> }) {
  return <span className="avatar" aria-hidden="true">{patient.firstName[0]}{patient.lastName[0]}</span>;
}
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><CalendarDays size={24} /></span><strong>{title}</strong>{text && <p>{text}</p>}{action}</div>;
}
export function Loading() { return <div className="card skeleton" role="status" aria-label="Caricamento"><i /><i /><i /></div>; }
export function ErrorBox({ error }: { error: unknown }) {
  return <p className="error" role="alert"><AlertCircle size={16} />{error instanceof Error ? error.message : 'Operazione non riuscita'}</p>;
}
const toastContext = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(toastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; error: boolean }>();
  const timer = useRef<number>(undefined);
  function show(text: string, error = false) {
    window.clearTimeout(timer.current);
    setToast({ text, error });
    timer.current = window.setTimeout(() => setToast(undefined), 4500);
  }
  return <toastContext.Provider value={show}>{children}{toast && <div className="toast" role={toast.error ? 'alert' : 'status'}>{toast.error ? <AlertCircle size={18} /> : <Check size={18} />}{toast.text}<Button variant="ghost" aria-label="Chiudi notifica" onClick={() => setToast(undefined)}><X size={16} /></Button></div>}</toastContext.Provider>;
}
