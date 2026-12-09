import { VaultDetailView } from '@/components/VaultDetailView';

export default async function VaultDetailPage(props: {
  params: Promise<{ vaultId: string }>;
}) {
  const { vaultId } = await props.params;
  return <VaultDetailView vaultId={decodeURIComponent(vaultId)} />;
}
