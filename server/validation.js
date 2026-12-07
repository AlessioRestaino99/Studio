import { z } from 'zod';
import { DateTime } from 'luxon';
import { dentalConditions, phases, statuses, toothSurfaces, validFdi, zone } from '../shared/domain.js';

const optional = (max = 150) => z.string().trim().max(max).default('');
const required = (max = 120) => z.string().trim().min(1).max(max);
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const date = z.iso.date();
export const accessSecret = z.string().max(256).refine(
  value => /^\d{6}$/.test(value) || value.length >= 12,
  'Inserisci un PIN di 6 cifre o una password di almeno 12 caratteri.',
);
export const credentials = z.object({ password: accessSecret });
export const id = z.uuid();
export const patientInput = z.object({
  firstName: required(), lastName: required(),
  birthDate: z.union([date.refine(value => value <= DateTime.now().setZone(zone).toISODate()), z.literal('')]).default(''),
  sex: z.enum(['', 'F', 'M', 'X']).default(''), taxCode: optional(16).transform(s => s.toUpperCase())
    .refine(s => !s || /^[A-Z0-9]{16}$|^\d{11}$/.test(s)),
  phone: optional(40), email: z.union([z.email(), z.literal('')]).default(''), address: optional(),
  city: optional(), postalCode: optional(5).refine(s => !s || /^\d{5}$/.test(s)),
  province: optional(2).transform(s => s.toUpperCase()), notes: optional(10000),
  status: z.enum(['active', 'archived']).default('active'), allowDuplicate: z.boolean().default(false),
  baseUpdated: z.iso.datetime().optional(),
});
export const appointmentInput = z.object({
  patientId: id, typeId: id, start: z.iso.datetime({ offset: true }), end: z.iso.datetime({ offset: true }),
  status: z.enum(Object.keys(statuses)), notes: optional(10000),
}).transform(value => ({ ...value, start: new Date(value.start).toISOString(), end: new Date(value.end).toISOString() }))
  .refine(value => value.start < value.end, 'La fine deve seguire l’inizio');
export const noteInput = z.object({ body: required(10000) });
export const typeInput = z.object({ name: required(100), archived: z.boolean().default(false) });
export const settingsInput = z.object({
  name: required(), operator: required(),
  logo: z.string().max(250000).regex(/^(?:data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+)?$/),
  days: z.array(z.number().int().min(1).max(7)).min(1).max(7).transform(days => [...new Set(days)].sort()),
  opening: clock, closing: clock, duration: z.number().int().min(5).max(480),
  theme: z.enum(['light', 'dark']), autoBackup: z.boolean(),
}).refine(value => value.opening < value.closing, 'L’apertura deve precedere la chiusura');
export const chartInput = z.object({
  baseVersion: z.number().int().min(0),
  teeth: z.array(z.object({
    fdi: z.number().refine(validFdi),
    comment: optional(4000),
    conditions: z.array(z.object({
      condition: z.enum(Object.keys(dentalConditions)), phase: z.enum(Object.keys(phases)),
      notes: optional(4000), observed: date, surfaces: z.array(z.enum(['M','D','O','I','V','L','P'])).max(5),
    })).max(40),
  }).superRefine(({ fdi, conditions }, context) => {
    const allowed = toothSurfaces(fdi);
    for (const [index, item] of conditions.entries()) {
      if (item.surfaces.some(s => !allowed.includes(s)) || new Set(item.surfaces).size !== item.surfaces.length) {
        context.addIssue({ code: 'custom', path: ['conditions', index, 'surfaces'], message: 'Superficie dentale non valida' });
      }
      if (['decay', 'filling', 'sealant'].includes(item.condition) && !item.surfaces.length) {
        context.addIssue({ code: 'custom', path: ['conditions', index, 'surfaces'], message: 'Seleziona almeno una superficie' });
      }
      if (item.condition === 'extraction' && item.phase !== 'planned') {
        context.addIssue({ code: 'custom', path: ['conditions', index, 'phase'], message: 'L’estrazione deve essere pianificata' });
      }
    }
    const current = conditions.filter(item => item.phase !== 'planned');
    const absent = current.filter(item => ['missing', 'extracted', 'impacted', 'unerupted'].includes(item.condition));
    if (absent.length > 1 || (absent.length && current.some(item => ['healthy', 'decay', 'filling', 'sealant'].includes(item.condition))) ||
        (current.some(item => item.condition === 'healthy') && current.some(item => ['decay', 'fracture', 'root'].includes(item.condition)))) {
      context.addIssue({ code: 'custom', path: ['conditions'], message: 'Condizioni incompatibili sullo stesso dente' });
    }
  })).max(52).refine(teeth => new Set(teeth.map(tooth => tooth.fdi)).size === teeth.length),
});
