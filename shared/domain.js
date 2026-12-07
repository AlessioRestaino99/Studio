export const zone = 'Europe/Rome';
export const statuses = {
  booked: ['Prenotato', '#2563eb'], pending: ['Da confermare', '#a16207'],
  confirmed: ['Confermato', '#15803d'], waiting: ['In sala d’attesa', '#0369a1'],
  treating: ['In trattamento', '#7e22ce'], completed: ['Completato', '#14532d'],
  cancelled: ['Annullato', '#64748b'], absent: ['Non presentato', '#b91c1c'],
};
export const dentalConditions = {
  healthy: ['Sano', '#16a34a', '✓'], decay: ['Carie', '#dc2626', 'C'],
  filling: ['Otturazione', '#2563eb', 'O'], missing: ['Dente mancante', '#64748b', '–'],
  extracted: ['Dente estratto', '#64748b', '∅'], extraction: ['Estrazione pianificata', '#dc2626', '×'],
  rootCanal: ['Devitalizzato', '#be185d', 'D'], crown: ['Corona', '#7c3aed', 'Co'],
  implant: ['Impianto', '#475569', 'Im'], bridge: ['Ponte', '#0f766e', '↔'],
  fracture: ['Frattura', '#b45309', 'F'], impacted: ['Dente incluso', '#64748b', '△'],
  unerupted: ['Dente non erotto', '#64748b', '↑'], root: ['Residuo radicolare', '#b45309', 'R'],
  sealant: ['Sigillatura', '#0891b2', 'S'],
};
export const phases = { observed: 'Osservato', planned: 'Pianificato', performed: 'Effettuato' };
export function incompatibleConditions(items) {
  const current = items.filter(item => item.phase !== 'planned');
  const absent = current.filter(item => ['missing', 'extracted', 'impacted', 'unerupted'].includes(item.condition));
  return absent.length > 1 ||
    (absent.length > 0 && current.some(item => ['healthy', 'decay', 'filling', 'sealant'].includes(item.condition))) ||
    (current.some(item => item.condition === 'healthy') && current.some(item => ['decay', 'fracture', 'root'].includes(item.condition)));
}
export const validFdi = fdi => Number.isInteger(fdi) && Math.floor(fdi / 10) >= 1 && Math.floor(fdi / 10) <= 8 && fdi % 10 >= 1 && fdi % 10 <= (fdi < 50 ? 8 : 5);
export const upper = fdi => [1, 2, 5, 6].includes(Math.floor(fdi / 10));
export const posterior = fdi => fdi % 10 >= 4;
export const toothSurfaces = fdi => ['M', 'D', posterior(fdi) ? 'O' : 'I', 'V', upper(fdi) ? 'P' : 'L'];
export const toothName = fdi => {
  const names = ['Incisivo centrale', 'Incisivo laterale', 'Canino', fdi < 50 ? 'Primo premolare' : 'Primo molare', fdi < 50 ? 'Secondo premolare' : 'Secondo molare', 'Primo molare', 'Secondo molare', 'Terzo molare'];
  return names[fdi % 10 - 1];
};
