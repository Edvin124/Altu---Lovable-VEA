import { createFileRoute } from '@tanstack/react-router';
import { PlaceScreen } from '@/placement/PlaceScreen';
import { roomSearch } from '@/placement/logic';
export const Route = createFileRoute('/place')({ validateSearch: roomSearch, head: () => ({ meta: [ { title: 'Hitta platsen · Conductor' }, { name: 'description', content: 'Placera din telefon i Conductor-orkestern.' }, { property: 'og:title', content: 'Hitta platsen · Conductor' }, { property: 'og:description', content: 'Hitta rätt avstånd till mitten av orkestern.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' } ] }), component: Page });
function Page() { const { code } = Route.useSearch(); return <PlaceScreen code={code ?? ''}/>; }
