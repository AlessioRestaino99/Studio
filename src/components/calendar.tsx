import FullCalendar from '@fullcalendar/react';
import timeGrid from '@fullcalendar/timegrid';
import dayGrid from '@fullcalendar/daygrid';
import list from '@fullcalendar/list';
import interaction from '@fullcalendar/interaction';
import luxon from '@fullcalendar/luxon3';
import it from '@fullcalendar/core/locales/it';
import type { ComponentProps, Ref } from 'react';

export default function Calendar({ calendarRef, ...props }: ComponentProps<typeof FullCalendar> & { calendarRef: Ref<FullCalendar> }) {
  return <FullCalendar {...props} ref={calendarRef} plugins={[timeGrid, dayGrid, list, interaction, luxon]} locale={it} />;
}
