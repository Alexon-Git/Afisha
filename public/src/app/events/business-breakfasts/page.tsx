import type { Search } from '../../../domain/catalog';
import { LandingView, landingMeta } from '../../../components/LandingPage';

export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<Search> };
export const generateMetadata = ({ searchParams }: Props) => landingMeta('business-breakfasts', searchParams);
export default function Page({ searchParams }: Props) { return <LandingView path="business-breakfasts" searchParams={searchParams} />; }
