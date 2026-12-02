import { createFileRoute } from '@tanstack/react-router';
import { BubbleScreen } from '@/placement/BubbleScreen';
import { roomSearch } from '@/placement/logic';
export const Route = createFileRoute('/bubble')({ validateSearch: roomSearch, head: () => ({ meta: [ { title: 'Bubbelvy · Conductor' }, { name: 'description', content: 'Se vilka högtalare som hittat sin plats i Conductor.' }, { property: 'og:title', content: 'Bubbelvy · Conductor' }, { property: 'og:description', content: 'Orkesterns placering i realtid.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' } ] }), component: Page });
function Page() { const { code } = Route.useSearch(); return <BubbleScreen code={code ?? ''}/>; }
