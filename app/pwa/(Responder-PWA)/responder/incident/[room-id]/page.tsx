import { redirect } from 'next/navigation';
import IncidentTeamScreen from '@/components/responder-comps/incident-team-screen';

export default async function IncidentTeamPage({
  params,
}: {
  params: Promise<{ 'room-id': string }>;
}) {
  const { 'room-id': roomId } = await params;
  const match = /^emergency-(\d+)$/.exec(roomId);

  if (!match) redirect('/pwa/responder/dashboard');

  return <IncidentTeamScreen emergencyId={Number(match[1])} />;
}