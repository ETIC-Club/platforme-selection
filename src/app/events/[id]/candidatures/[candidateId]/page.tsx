import { isUuid } from "@/lib/uuid";
import { notFound } from "next/navigation";
import { getCandidateDetail } from "@/lib/candidate-detail";
import { CandidateProfile } from "@/components/candidates/CandidateProfile";

interface PageProps {
  params: Promise<{
    id: string;
    candidateId: string;
  }>;
}

export default async function CandidatePage({ params }: PageProps) {
  const resolvedParams = await params;
  const candidateId = resolvedParams.candidateId;

  if (!isUuid(candidateId)) {
    notFound();
  }

  const candidate = await getCandidateDetail(candidateId);

  if (
    !candidate ||
    !isUuid(resolvedParams.id) ||
    candidate.eventId !== resolvedParams.id
  ) {
    notFound();
  }

  return (
    <CandidateProfile
      candidate={candidate}
      eventId={resolvedParams.id}
    />
  );
}
